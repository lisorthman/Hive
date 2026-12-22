const { issueSession, clearCookies } = require('../utils/session');
const User = require('../models/User');
const {
    generateEmailVerificationToken,
    sendVerificationEmail
} = require('../utils/emailVerification');
const { validatePassword } = require('../utils/passwordValidation');
const { validateString } = require('../utils/validation');
const { sendSafeError } = require('../middleware/errorHandler');
const {
    isCompromisedPassword
} = require('../utils/compromisedPassword');
const fs = require('fs');
const {
    flagAuthEvent
} = require('../utils/authSecurityEvent');
const { flagSecurityEvent } = require('../middleware/securityMonitor');

// An uploaded NGO document is only kept if it ends up linked to a new NGO account.
// Failed or non-NGO registrations must not leave orphan files in private storage.
const discardUploadUnlessSaved = (req, res) => {
    if (!req.file) return;
    res.on('finish', () => {
        if (!req.file.saved) fs.unlink(req.file.path, () => {});
    });
};
const bcrypt = require('bcryptjs');

const {
    isAccountLocked,
    recordFailedLogin,
    resetFailedLoginAttempts
} = require('../utils/accountLockout');

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
    'dummy-authentication-value',
    10
);

// @desc    Register user
// @route   POST /api/auth/register
// @access  Public
exports.register = async (req, res) => {
    discardUploadUnlessSaved(req, res);
    try {
        const { name, password, role } = req.body || {};
        if (typeof req.body?.email !== 'string') {
            return res.status(400).json({
                success: false,
                error: 'Please provide a valid email address'
            });
        }
        const email = req.body.email.trim().toLowerCase();
        const nameCheck = validateString(name, 'Name', {
    required: true,
    min: 1,
    max: 100
});

if (!nameCheck.ok) {
    return res.status(400).json({
        success: false,
        error: nameCheck.error
    });
}

if (!email || email.length > 254) {
    return res.status(400).json({
        success: false,
        error: 'Please provide a valid email address'
    });
}

        // R5 (§8.3.1): an attempt to self-register as admin is a privilege-escalation attempt.
        // The role is still downgraded to volunteer below; this only records the attempt.
        if (role === 'admin') {
            flagSecurityEvent(res, {
                eventType: 'access_denied',
                outcome: 'denied',
                reason: 'admin_self_registration_blocked',
                severity: 'high',
                email,
                details: { requestedRole: 'admin', assignedRole: 'volunteer' }
            });
        }

        if (!email) {
            return res.status(400).json({
                success: false,
                error: 'Please provide a valid email address'
            });
        }

        const passwordCheck = validatePassword(password);
        if (!passwordCheck.valid) {
            return res.status(400).json({
                success: false,
                error: passwordCheck.error
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(400).json({
                success: false,
                error: 'An account with this email already exists. Please log in or use a different email.'
            });
        }
try {
    const compromised = await isCompromisedPassword(password);

    if (compromised) {
        return res.status(400).json({
            success: false,
            error: 'This password has appeared in a data breach. Please choose another password.'
        });
    }
} catch {
    return res.status(503).json({
        success: false,
        error: 'Password security verification is temporarily unavailable. Please try again later.'
    });
}
        const assignedRole = role === 'ngo' ? 'ngo' : 'volunteer';

        let verificationDocument = '';
        if (assignedRole === 'ngo') {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error: 'Please upload a verification document (PDF)'
                });
            }
            // Store only the random file name. The file lives in private storage.
            verificationDocument = req.file.filename;
        }

        const userPayload = {
            name: nameCheck.value,
            email,
            password,
            role: assignedRole,
            verificationDocument: assignedRole === 'ngo' ? verificationDocument : undefined
        };

        if (assignedRole === 'volunteer') {
            userPayload.emailVerified = false;
            const { token, expire } = generateEmailVerificationToken();
            userPayload.emailVerificationToken = token;
            userPayload.emailVerificationExpire = expire;
        }

        const user = await User.create(userPayload);
        if (assignedRole === 'ngo' && req.file) req.file.saved = true;

        if (assignedRole === 'volunteer') {
            const verificationLink = sendVerificationEmail({
                email: user.email,
                name: user.name,
                token: user.emailVerificationToken
            });

            return res.status(201).json({
                success: true,
                requiresVerification: true,
                message: 'Account created. Please verify your email before logging in.',
                email: user.email,
                ...(process.env.NODE_ENV !== 'production' && { devVerificationLink: verificationLink })
            });
        }

        await sendTokenResponse(user, 201, res);
    } catch (err) {
        console.error('Registration error:', err);
        if (err.code === 11000) {
            return res.status(400).json({
                success: false,
                error: 'An account with this email already exists. Please log in or use a different email.'
            });
        }
        res.status(400).json({
            success: false,
            error: err.message
        });
    }
};

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
exports.login = async (req, res) => {
    try {
        const { email: rawEmail, password } = req.body || {};

        if (
            typeof rawEmail !== 'string' ||
            typeof password !== 'string' ||
            !rawEmail.trim() ||
            !password ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            flagAuthEvent(
                res, 'login_failure', 'failure',
                'invalid_input', null, rawEmail
            );

            return res.status(400).json({
                success: false,
                error: 'Please provide valid login credentials'
            });
        }

        const email = rawEmail.trim().toLowerCase();

        const user = await User.findOne({ email }).select(
            '+password +failedLoginAttempts +loginLockedUntil'
        );

        const isMatch = user
            ? await user.matchPassword(password)
            : await bcrypt.compare(password, DUMMY_PASSWORD_HASH);

        if (!user) {
            flagAuthEvent(
                res, 'login_failure', 'failure',
                'unknown_account', null, email
            );

            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        if (isAccountLocked(user)) {
            flagAuthEvent(
                res, 'account_locked', 'denied',
                'active_lockout', user, email
            );

            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        if (!isMatch) {
            const updated = await recordFailedLogin(user._id);

            if (!updated || isAccountLocked(updated)) {
                flagAuthEvent(
                    res, 'account_locked', 'denied',
                    'failed_attempt_threshold', user, email
                );
            } else {
                flagAuthEvent(
                    res, 'login_failure', 'failure',
                    'wrong_password', user, email
                );
            }

            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        if (user.accountStatus === 'suspended') {
            flagAuthEvent(
                res, 'login_denied', 'denied',
                'account_suspended', user, email
            );

            return res.status(403).json({
                success: false,
                error: 'Your account has been suspended. Contact an administrator.'
            });
        }

        if (user.role === 'volunteer' && !user.emailVerified) {
            if (!user.emailVerificationToken) {
                user.emailVerified = true;

                await user.save({
                    validateBeforeSave: false
                });
            } else {
                flagAuthEvent(
                    res, 'login_denied', 'denied',
                    'email_not_verified', user, email
                );

                return res.status(403).json({
                    success: false,
                    error: 'Please verify your email before logging in. Check your inbox or resend the verification link.',
                    requiresVerification: true,
                    email: user.email
                });
            }
        }

        if (user.role === 'ngo') {
            if (user.verificationStatus === 'pending') {
                flagAuthEvent(
                    res, 'login_denied', 'denied',
                    'ngo_pending_verification', user, email
                );

                return res.status(403).json({
                    success: false,
                    error: 'Your account is pending verification. Please wait for admin approval.'
                });
            }

            if (user.verificationStatus === 'rejected') {
                flagAuthEvent(
                    res, 'login_denied', 'denied',
                    'ngo_rejected', user, email
                );

                return res.status(403).json({
                    success: false,
                    error: 'Your account application has been rejected. Please contact support.'
                });
            }
        }

        const resetSuccessful = await resetFailedLoginAttempts(
            user._id,
            user.password
        );

        if (!resetSuccessful) {
            flagAuthEvent(
                res, 'login_denied', 'denied',
                'authentication_state_changed', user, email
            );

            return res.status(401).json({
                success: false,
                error: 'Invalid credentials'
            });
        }

        flagAuthEvent(
            res, 'login_success', 'success',
            'authentication_successful', user, email
        );

        await sendTokenResponse(user, 200, res);

    } catch {
        flagAuthEvent(
            res, 'login_failure', 'failure',
            'login_error'
        );

        console.error('Login processing failed');

        return res.status(500).json({
            success: false,
            error: 'Unable to process login. Please try again later.'
        });
    }
};

// @desc    Verify volunteer email
// @route   GET /api/auth/verify-email/:token
// @access  Public
exports.verifyEmail = async (req, res) => {
    try {
        const user = await User.findOne({
            emailVerificationToken: req.params.token,
            emailVerificationExpire: { $gt: Date.now() }
        });

        if (!user) {
            return res.status(400).json({
                success: false,
                error: 'Invalid or expired verification token'
            });
        }

        user.emailVerified = true;
        user.emailVerificationToken = undefined;
        user.emailVerificationExpire = undefined;
        await user.save();

        res.status(200).json({
            success: true,
            message: 'Email verified successfully. You can now log in.'
        });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
};

// @desc    Resend verification email
// @route   POST /api/auth/resend-verification
// @access  Public
exports.resendVerification = async (req, res) => {
    try {
        const email = (req.body.email || '').trim().toLowerCase();
        if (!email) {
            return res.status(400).json({ success: false, error: 'Email is required' });
        }

        const user = await User.findOne({ email, role: 'volunteer' });
        if (!user) {
            return res.status(200).json({
                success: true,
                message: 'If an account exists, a verification email has been sent.'
            });
        }

        if (user.emailVerified) {
            return res.status(400).json({
                success: false,
                error: 'This email is already verified'
            });
        }

        const { token, expire } = generateEmailVerificationToken();
        user.emailVerificationToken = token;
        user.emailVerificationExpire = expire;
        await user.save();

        const verificationLink = sendVerificationEmail({
            email: user.email,
            name: user.name,
            token
        });

        res.status(200).json({
            success: true,
            message: 'Verification email sent.',
            ...(process.env.NODE_ENV !== 'production' && { devVerificationLink: verificationLink })
        });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
};

// @desc    Get current user profile
// @route   GET /api/auth/me
// @access  Private
exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select(
            '-password -emailVerificationToken -emailVerificationExpire -verificationDocument'
        );
        res.status(200).json({ success: true, data: user });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
};

// @desc    Update volunteer profile (interests, skills, availability)
// @route   PUT /api/auth/profile
// @access  Private
exports.updateProfile = async (req, res) => {
    try {
        const allowed = ['name', 'bio', 'interests', 'skills', 'availability', 'allowStoryTagging', 'emergencyProfile'];
        const updates = {};
        for (const key of allowed) {
            if (req.body[key] !== undefined) updates[key] = req.body[key];
        }

        if (updates.name !== undefined) {
            const nameCheck = validateString(updates.name, 'Name', { required: true, min: 1, max: 100 });
            if (!nameCheck.ok) return res.status(400).json({ success: false, error: nameCheck.error });
            updates.name = nameCheck.value;
        }
        if (updates.bio !== undefined) {
            const bioCheck = validateString(updates.bio, 'Bio', { required: false, min: 0, max: 500 });
            if (!bioCheck.ok) return res.status(400).json({ success: false, error: bioCheck.error });
            updates.bio = bioCheck.value;
        }
        if (updates.availability !== undefined) {
            const availCheck = validateString(updates.availability, 'Availability', { required: false, min: 0, max: 300 });
            if (!availCheck.ok) return res.status(400).json({ success: false, error: availCheck.error });
            updates.availability = availCheck.value;
        }
        if (updates.allowStoryTagging !== undefined && typeof updates.allowStoryTagging !== 'boolean') {
            return res.status(400).json({ success: false, error: 'allowStoryTagging must be a boolean' });
        }
        if (updates.interests !== undefined) {
            if (!Array.isArray(updates.interests) || updates.interests.some((i) => typeof i !== 'string')) {
                return res.status(400).json({ success: false, error: 'interests must be an array of strings' });
            }
            updates.interests = updates.interests.map((s) => s.trim()).filter(Boolean).slice(0, 30);
        }
        if (updates.skills !== undefined) {
            if (!Array.isArray(updates.skills) || updates.skills.some((i) => typeof i !== 'string')) {
                return res.status(400).json({ success: false, error: 'skills must be an array of strings' });
            }
            updates.skills = updates.skills.map((s) => s.trim()).filter(Boolean).slice(0, 30);
        }
        if (updates.emergencyProfile !== undefined) {
            if (typeof updates.emergencyProfile !== 'object' || updates.emergencyProfile === null || Array.isArray(updates.emergencyProfile)) {
                return res.status(400).json({ success: false, error: 'emergencyProfile must be an object' });
            }
            const ep = updates.emergencyProfile;
            const sanitizedEp = {};
            if (ep.availableForEmergencies !== undefined) {
                if (typeof ep.availableForEmergencies !== 'boolean') {
                    return res.status(400).json({ success: false, error: 'availableForEmergencies must be a boolean' });
                }
                sanitizedEp.availableForEmergencies = ep.availableForEmergencies;
            }
            if (ep.availabilityWindow !== undefined) {
                if (!['anytime', 'weekdays', 'weekends'].includes(ep.availabilityWindow)) {
                    return res.status(400).json({ success: false, error: 'Invalid availabilityWindow' });
                }
                sanitizedEp.availabilityWindow = ep.availabilityWindow;
            }
            if (ep.maxRadiusKm !== undefined) {
                const rad = Number(ep.maxRadiusKm);
                if (!Number.isFinite(rad) || rad < 1 || rad > 200) {
                    return res.status(400).json({ success: false, error: 'maxRadiusKm must be between 1 and 200' });
                }
                sanitizedEp.maxRadiusKm = rad;
            }
            if (ep.remoteSupportOk !== undefined) {
                if (typeof ep.remoteSupportOk !== 'boolean') {
                    return res.status(400).json({ success: false, error: 'remoteSupportOk must be a boolean' });
                }
                sanitizedEp.remoteSupportOk = ep.remoteSupportOk;
            }
            updates.emergencyProfile = sanitizedEp;
        }

        const user = await User.findByIdAndUpdate(req.user.id, updates, {
            new: true,
            runValidators: true
        }).select('-password -emailVerificationToken -emailVerificationExpire -verificationDocument');

        res.status(200).json({ success: true, data: user });
    } catch (err) {
        return sendSafeError(res, err, 400);
    }
};

exports.logout = async (req, res, next) => {
    try {
        const version = req.sessionVersion;
        const filter = version === 0
            ? { $or: [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }] }
            : { sessionVersion: version };
        await User.updateOne({ _id: req.user._id, ...filter }, { $inc: { sessionVersion: 1 } });
        clearCookies(res);
        res.status(200).json({ success: true });
    } catch (err) {
        next(err);
    }
};

const sendTokenResponse = async (user, statusCode, res) => {
    await issueSession(user, res);
    res.status(statusCode).json({
        success: true,
        user: {
            id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            emailVerified: user.emailVerified,
            interests: user.interests,
            skills: user.skills,
            availability: user.availability,
            bio: user.bio,
            allowStoryTagging: user.allowStoryTagging,
            emergencyProfile: user.emergencyProfile
        }
    });
};

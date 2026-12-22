const User = require('../models/User');

const {
    readSession,
    touchAdminSession
} = require('../utils/session');

const {
    flagSecurityEvent
} = require('./securityMonitor');

exports.protect = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');

    const unauthorized = (reason) => {
        flagSecurityEvent(res, {
            eventType: 'auth_required',
            outcome: 'denied',
            reason
        });

        return res.status(401).json({
            success: false,
            error: 'Please sign in again'
        });
    };

    try {
        let failureReason = 'invalid_token';

const session = readSession(req, (reason) => {
    failureReason = reason;
});

if (!session) {
    return unauthorized(failureReason);
}

        // CSRF protection
        if (
            !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
            req.get('X-CSRF-Token') !== session.csrf
        ) {
            flagSecurityEvent(res, {
                eventType: 'access_denied',
                outcome: 'denied',
                reason: 'invalid_csrf_token'
            });

            return res.status(403).json({
                success: false,
                error: 'Invalid CSRF token'
            });
        }

        const user = await User.findById(session.id);

        if (!user) {
            return unauthorized('unknown_user');
        }

        // Check whether the session has been revoked
        if ((user.sessionVersion ?? 0) !== session.version) {
            return unauthorized('session_revoked');
        }

        // Check account suspension
        if (user.accountStatus === 'suspended') {
            flagSecurityEvent(res, {
                eventType: 'access_denied',
                outcome: 'denied',
                reason: 'account_suspended'
            });

            return res.status(403).json({
                success: false,
                error: 'Your account has been suspended.'
            });
        }

        // Check administrator session timeout
        if (
            user.role === 'admin' &&
            !await touchAdminSession(session.jti)
        ) {
            return unauthorized('admin_session_expired');
        }

        req.user = user;
        req.sessionVersion = session.version;

        next();

    } catch (err) {
        flagSecurityEvent(res, {
            eventType: 'auth_required',
            outcome: 'error',
            reason: 'auth_check_error'
        });

        next(err);
    }
};

// Grant access to specific roles
exports.authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            flagSecurityEvent(res, {
                eventType: 'access_denied',
                outcome: 'denied',
                reason: 'role_not_permitted',
                details: { requiredRoles: roles, role: req.user.role }
            });
            return res.status(403).json({
                success: false,
                error: `User role ${req.user.role} is not authorized to access this route`
            });
        }
        next();
    };
};

exports.requireVerifiedNgoOrAdmin = (req, res, next) => {
    if (req.user.role === 'admin') return next();
    if (req.user.role !== 'ngo') {
        flagSecurityEvent(res, {
            eventType: 'access_denied',
            outcome: 'denied',
            reason: 'role_not_permitted',
            details: { requiredRoles: ['ngo', 'admin'], role: req.user.role }
        });
        return res.status(403).json({ success: false, error: 'Only NGOs can perform this action' });
    }
    if (req.user.verificationStatus !== 'verified') {
        flagSecurityEvent(res, { eventType: 'access_denied', outcome: 'denied', reason: 'ngo_not_verified' });
        return res.status(403).json({
            success: false,
            error: 'Only verified NGOs can publish impact stories'
        });
    }
    next();
};

exports.requireVerifiedVolunteerOrAdmin = async (req, res, next) => {
    if (req.user.role === 'admin') return next();
    if (req.user.role !== 'volunteer') {
        flagSecurityEvent(res, {
            eventType: 'access_denied',
            outcome: 'denied',
            reason: 'role_not_permitted',
            details: { requiredRoles: ['volunteer', 'admin'], role: req.user.role }
        });
        return res.status(403).json({ success: false, error: 'Only volunteers can perform this action' });
    }
    if (!req.user.emailVerified) {
        flagSecurityEvent(res, { eventType: 'access_denied', outcome: 'denied', reason: 'email_not_verified' });
        return res.status(403).json({
            success: false,
            error: 'Verify your email before participating in community feed actions'
        });
    }
    next();
};

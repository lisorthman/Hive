const User = require('../models/User');
const { readSession, touchAdminSession } = require('../utils/session');

exports.protect = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const unauthorized = () => res.status(401).json({ success: false, error: 'Please sign in again' });
    try {
        const session = readSession(req);
        if (!session) return unauthorized();
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-CSRF-Token') !== session.csrf) {
            return res.status(403).json({ success: false, error: 'Invalid CSRF token' });
        }
        const user = await User.findById(session.id);
        if (!user || (user.sessionVersion ?? 0) !== session.version) return unauthorized();
        if (user.accountStatus === 'suspended') {
            return res.status(403).json({ success: false, error: 'Your account has been suspended.' });
        }
        if (user.role === 'admin' && !await touchAdminSession(session.jti)) return unauthorized();
        req.user = user;
        req.sessionVersion = session.version;
        next();
    } catch (err) {
        next(err);
    }
};

// Grant access to specific roles
exports.authorize = (...roles) => {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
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
        return res.status(403).json({ success: false, error: 'Only NGOs can perform this action' });
    }
    if (req.user.verificationStatus !== 'verified') {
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
        return res.status(403).json({ success: false, error: 'Only volunteers can perform this action' });
    }
    if (!req.user.emailVerified) {
        return res.status(403).json({
            success: false,
            error: 'Verify your email before participating in community feed actions'
        });
    }
    next();
};

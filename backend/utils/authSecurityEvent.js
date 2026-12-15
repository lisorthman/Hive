const flagAuthEvent = (
    res,
    eventType,
    outcome,
    reason,
    user = null,
    email = null
) => {
    res.locals = res.locals || {};

    res.locals.securityEvent = {
        eventType,
        outcome,
        reason,
        user: user ? {
            _id: user._id,
            email: user.email,
            role: user.role
        } : null,
        email: typeof email === 'string'
            ? email.trim().toLowerCase().slice(0, 254)
            : null
    };
};

module.exports = { flagAuthEvent };
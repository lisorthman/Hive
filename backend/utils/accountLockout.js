const User = require('../models/User');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

const isAccountLocked = (user, now = new Date()) => {
    return Boolean(
        user.loginLockedUntil &&
        user.loginLockedUntil > now
    );
};

const unlockedFilter = (userId, now) => ({
    _id: userId,
    $or: [
        { loginLockedUntil: null },
        { loginLockedUntil: { $lte: now } }
    ]
});

const recordFailedLogin = async (
    userId,
    now = new Date()
) => {
    const lockUntil = new Date(
        now.getTime() + LOCKOUT_DURATION_MS
    );

    return User.findOneAndUpdate(
        unlockedFilter(userId, now),
        [
            {
                $set: {
                    failedLoginAttempts: {
                        $cond: [
                            {
                                $ne: [
                                    { $ifNull: ['$loginLockedUntil', null] },
                                    null
                                ]
                            },
                            1,
                            {
                                $add: [
                                    { $ifNull: ['$failedLoginAttempts', 0] },
                                    1
                                ]
                            }
                        ]
                    }
                }
            },
            {
                $set: {
                    loginLockedUntil: {
                        $cond: [
                            {
                                $gte: [
                                    '$failedLoginAttempts',
                                    MAX_FAILED_ATTEMPTS
                                ]
                            },
                            lockUntil,
                            null
                        ]
                    }
                }
            }
        ],
        {
            returnDocument: 'after',
            updatePipeline: true
        }
    ).select('+failedLoginAttempts +loginLockedUntil');
};

const resetFailedLoginAttempts = async (
    userId,
    passwordHash,
    now = new Date()
) => {
    const result = await User.updateOne(
        {
            ...unlockedFilter(userId, now),
            password: passwordHash,
            accountStatus: { $ne: 'suspended' }
        },
        {
            $set: {
                failedLoginAttempts: 0,
                loginLockedUntil: null
            }
        }
    );

    return result.matchedCount === 1;
};

module.exports = {
    MAX_FAILED_ATTEMPTS,
    LOCKOUT_DURATION_MS,
    isAccountLocked,
    recordFailedLogin,
    resetFailedLoginAttempts
};
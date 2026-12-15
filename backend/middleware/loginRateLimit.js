const LoginRateLimit = require('../models/LoginRateLimit');

const MAX_ATTEMPTS = 20;
const WINDOW_MS = 15 * 60 * 1000;
const {
    flagAuthEvent
} = require('../utils/authSecurityEvent');

const checkRateLimit = async (ip, now = new Date()) => {
    const cutoff = new Date(now.getTime() - WINDOW_MS);

    const pipeline = [
        {
            $set: {
                attempts: {
                    $filter: {
                        input: { $ifNull: ['$attempts', []] },
                        as: 'attempt',
                        cond: { $gt: ['$$attempt', cutoff] }
                    }
                }
            }
        },
        {
            $set: {
                allowed: {
                    $lt: [{ $size: '$attempts' }, MAX_ATTEMPTS]
                }
            }
        },
        {
            $set: {
                attempts: {
                    $cond: [
                        '$allowed',
                        { $concatArrays: ['$attempts', [now]] },
                        '$attempts'
                    ]
                }
            }
        },
        {
            $set: {
                expiresAt: {
                    $add: [{ $max: '$attempts' }, WINDOW_MS]
                }
            }
        }
    ];

    const update = () => LoginRateLimit.findOneAndUpdate(
        { _id: ip },
        pipeline,
        {
            upsert: true,
            returnDocument: 'after',
            updatePipeline: true
        }
    );

    let result;

    try {
        result = await update();
    } catch (err) {
        if (err.code !== 11000) throw err;
        result = await update();
    }

    const oldestAttempt = Math.min(
        ...result.attempts.map(date => date.getTime())
    );

    return {
        allowed: result.allowed,
        remaining: Math.max(
            0,
            MAX_ATTEMPTS - result.attempts.length
        ),
        retryAfter: Math.max(
            1,
            Math.ceil(
                (oldestAttempt + WINDOW_MS - now.getTime()) / 1000
            )
        )
    };
};

const loginRateLimit = async (req, res, next) => {
    try {
        if (!req.ip) {
            throw new Error('Client IP unavailable');
        }

        const ip = req.ip.replace(/^::ffff:(?=\d+\.)/i, '');
        const result = await checkRateLimit(ip);

        if (!result.allowed) {
            flagAuthEvent(
    res,
    'rate_limited',
    'denied',
    'ip_rate_limit_exceeded',
    null,
    req.body?.email
);
            res.set('Retry-After', String(result.retryAfter));

            return res.status(429).json({
                success: false,
                error: 'Too many login attempts. Please try again later.'
            });
        }

        return next();

    } catch {
        return res.status(503).json({
            success: false,
            error: 'Login temporarily unavailable. Please try again later.'
        });
    }
};

module.exports = {
    loginRateLimit,
    checkRateLimit,
    MAX_ATTEMPTS,
    WINDOW_MS
};
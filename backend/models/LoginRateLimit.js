const mongoose = require('mongoose');

const loginRateLimitSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    attempts: {
        type: [Date],
        default: []
    },
    allowed: {
        type: Boolean,
        default: true
    },
    expiresAt: {
        type: Date,
        required: true
    }
});

loginRateLimitSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
    'LoginRateLimit',
    loginRateLimitSchema
);
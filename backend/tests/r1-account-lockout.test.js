const {
    describe, it, before, after, beforeEach
} = require('node:test');

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');

const {
    LOCKOUT_DURATION_MS,
    isAccountLocked,
    recordFailedLogin,
    resetFailedLoginAttempts
} = require('../utils/accountLockout');

const { login } = require('../controllers/auth');

let mongoServer;
let user;
let sequence = 0;

const TEST_PASSWORD = 'ExampleTestPassword2026';

const getUser = () => User.findById(user._id).select(
    '+password +failedLoginAttempts +loginLockedUntil'
);

const attemptLogin = async (password) => {
    const req = {
        body: { email: user.email, password }
    };

    const res = {
        statusCode: 200,
        body: null,
        cookie() { return this; },
        set() { return this; },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.body = data;
            return this;
        }
    };

    await login(req, res);
    return res;
};

describe('R1: Account lockout', () => {

    before(async () => {
        mongoServer = await MongoMemoryServer.create({
    binary: {
        version: '7.0.30'
    }
});
        await mongoose.connect(mongoServer.getUri());

        process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('base64');
        process.env.JWT_EXPIRE = '1h';
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    });

    beforeEach(async () => {
        user = await User.create({
            name: 'R1 Test User',
            email: `r1test${++sequence}@example.com`,
            password: TEST_PASSWORD,
            role: 'volunteer',
            emailVerified: true
        });
    });

    it('locks the account after five failed attempts', async () => {
        const now = new Date();

        for (let i = 0; i < 4; i++) {
            await recordFailedLogin(user._id, now);
        }

        let updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 4);
        assert.equal(isAccountLocked(updated, now), false);

        await recordFailedLogin(user._id, now);

        updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 5);
        assert.equal(isAccountLocked(updated, now), true);

        assert.equal(
            updated.loginLockedUntil.getTime(),
            now.getTime() + LOCKOUT_DURATION_MS
        );
    });

    it('does not extend an active lockout', async () => {
        const now = new Date();

        for (let i = 0; i < 5; i++) {
            await recordFailedLogin(user._id, now);
        }

        const locked = await getUser();

        await recordFailedLogin(
            user._id,
            new Date(now.getTime() + 60000)
        );

        const updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 5);

        assert.equal(
            updated.loginLockedUntil.getTime(),
            locked.loginLockedUntil.getTime()
        );
    });

    it('automatically unlocks after 15 minutes', async () => {
        const now = new Date();

        for (let i = 0; i < 5; i++) {
            await recordFailedLogin(user._id, now);
        }

        const future = new Date(
            now.getTime() + LOCKOUT_DURATION_MS + 1000
        );

        const locked = await getUser();

        assert.equal(isAccountLocked(locked, future), false);

        await recordFailedLogin(user._id, future);

        const updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 1);
        assert.equal(updated.loginLockedUntil, null);
    });

    it('resets the counter after successful login', async () => {
        await recordFailedLogin(user._id);
        await recordFailedLogin(user._id);

        const response = await attemptLogin(TEST_PASSWORD);

        assert.equal(response.statusCode, 200);
        assert.equal(response.body.success, true);

        const updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 0);
        assert.equal(updated.loginLockedUntil, null);
    });

    it('handles simultaneous failed attempts safely', async () => {
        await Promise.all(
            Array.from({ length: 8 }, () =>
                recordFailedLogin(user._id)
            )
        );

        const updated = await getUser();

        assert.equal(updated.failedLoginAttempts, 5);
        assert.equal(isAccountLocked(updated), true);
    });

    it('rejects correct credentials during active lockout', async () => {
        for (let i = 0; i < 5; i++) {
            const response = await attemptLogin(
                'IncorrectTestPassword'
            );

            assert.equal(response.statusCode, 401);
        }

        const response = await attemptLogin(TEST_PASSWORD);

        assert.equal(response.statusCode, 401);
        assert.equal(response.body.success, false);
        assert.equal(response.body.error, 'Invalid credentials');
        assert.equal(response.body.token, undefined);
    });

});
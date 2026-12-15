const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const { register } = require('../controllers/auth');

let mongoServer;

const PASSWORD = 'ExampleTestPassword2026';

const suffix = crypto.createHash('sha1')
    .update(PASSWORD)
    .digest('hex')
    .toUpperCase()
    .slice(5);

const otherSuffix =
    (suffix[0] === 'A' ? 'B' : 'A') + suffix.slice(1);

const attemptRegistration = async (email, password) => {
    const req = {
        body: {
            name: 'R1 Test User',
            email,
            password,
            role: 'volunteer'
        }
    };

    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.body = data;
            return this;
        }
    };

    await register(req, res);
    return res;
};

describe('R1: Secure registration', () => {

    before(async () => {
        mongoServer = await MongoMemoryServer.create({
            binary: {
                version: '7.0.30'
            }
        });

        await mongoose.connect(mongoServer.getUri());
    });

    after(async () => {
        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    });

    it('rejects weak passwords during registration', async () => {
        const email = 'weak@example.com';

        const response = await attemptRegistration(
            email, 'Short123'
        );

        assert.equal(response.statusCode, 400);
        assert.equal(await User.countDocuments({ email }), 0);
    });

    it('rejects compromised passwords during registration', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: true,
            text: async () => `${suffix}:100`
        }));

        const email = 'compromised@example.com';

        const response = await attemptRegistration(
            email, PASSWORD
        );

        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /data breach/);
        assert.equal(await User.countDocuments({ email }), 0);
    });

    it('rejects registration when password screening is unavailable', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: false,
            status: 503
        }));

        const email = 'unavailable@example.com';

        const response = await attemptRegistration(
            email, PASSWORD
        );

        assert.equal(response.statusCode, 503);
        assert.equal(await User.countDocuments({ email }), 0);
    });

    it('registers a valid user and stores a bcrypt password hash', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: true,
            text: async () => `${otherSuffix}:10`
        }));

        t.mock.method(console, 'log', () => {});

        const email = 'valid@example.com';

        const response = await attemptRegistration(
            email, PASSWORD
        );

        assert.equal(response.statusCode, 201);

        const user = await User.findOne({ email })
            .select('+password');

        assert.ok(user);
        assert.notEqual(user.password, PASSWORD);
        assert.match(user.password, /^\$2[aby]\$/);
        assert.equal(await user.matchPassword(PASSWORD), true);
    });

});
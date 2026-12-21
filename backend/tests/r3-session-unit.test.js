const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const User = require('../models/User');
const { logout } = require('../controllers/auth');
const { issueSession, readSession, trustedWrite, touchAdminSession, AdminSession } = require('../utils/session');

process.env.JWT_SECRET = randomBytes(32).toString('base64');
process.env.JWT_EXPIRE = '30d';
process.env.APP_ORIGIN = 'https://hive.example.test';

test('session issuance caps lifetime and uses a host-only HttpOnly cookie', async t => {
    const cookies = new Map();
    const headers = new Map();
    await issueSession({ _id: 'test-user', role: 'volunteer' }, {
        set: (name, value) => headers.set(name, value),
        cookie: (name, value, options) => cookies.set(name, { value, options })
    });
    const session = cookies.get('__Host-hive_session');
    assert.deepEqual(session.options, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: 3600000 });
    assert.equal(headers.get('Cache-Control'), 'no-store');
    const req = { headers: { cookie: '__Host-hive_session=' + session.value } };
    const claims = readSession(req);
    assert.equal(claims.version, 0);
    assert.equal(claims.exp - claims.iat, 3600);
    assert.equal(readSession({ headers: { authorization: 'Bearer ' + session.value } }), null);
    t.mock.method(Date, 'now', () => claims.exp * 1000);
    assert.equal(readSession(req), null);
});

test('logout waits for the database version increment before clearing cookies', async t => {
    const calls = [];
    const update = t.mock.method(User, 'updateOne', async () => { calls.push('updated'); });
    const session = { sessionVersion: 0, user: { _id: 'test-user' } };
    const response = {
        clearCookie: () => calls.push('cleared'),
        status: code => ({ json: () => calls.push(code) })
    };
    await logout(session, response, assert.fail);
    assert.deepEqual(calls, ['updated', 'cleared', 'cleared', 200]);
    assert.deepEqual(update.mock.calls[0].arguments[1], { $inc: { sessionVersion: 1 } });
    assert.deepEqual(update.mock.calls[0].arguments[0].$or, [{ sessionVersion: 0 }, { sessionVersion: { $exists: false } }]);
    update.mock.mockImplementation(async () => { throw new Error('database unavailable'); });
    calls.length = 0;
    await logout(session, response, err => assert.equal(err.message, 'database unavailable'));
    assert.deepEqual(calls, []);
});

test('admin activity update checks the idle and absolute deadlines together', async t => {
    const now = new Date('2026-12-18T12:00:00Z');
    const update = t.mock.method(AdminSession, 'findOneAndUpdate', async () => null);
    assert.equal(await touchAdminSession('admin-session', now), null);
    assert.deepEqual(update.mock.calls[0].arguments, [{
        _id: 'admin-session', expiresAt: { $gt: now }, lastActive: { $gt: new Date('2026-12-18T11:45:00Z') }
    }, { $max: { lastActive: now } }]);
});

test('state-changing requests require the configured origin', () => {
    const response = { status: code => ({ json: () => code }) };
    assert.equal(trustedWrite({ method: 'POST', get: () => 'https://other.example.test' }, response, assert.fail), 403);
    assert.equal(trustedWrite({ method: 'POST', get: () => process.env.APP_ORIGIN }, response, () => 'allowed'), 'allowed');
});

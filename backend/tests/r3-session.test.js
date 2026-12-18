const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');
const { AdminSession, trustedWrite, readSession, touchAdminSession } = require('../utils/session');

const origin = 'https://hive.example.test';
const password = randomBytes(24).toString('base64');
let db, server, base, user;

before(async () => {
    process.env.JWT_SECRET = randomBytes(32).toString('base64');
    process.env.JWT_EXPIRE = '30d';
    process.env.APP_ORIGIN = origin;
    db = await MongoMemoryServer.create({ binary: { version: '7.0.30' } });
    await mongoose.connect(db.getUri());
    const app = express();
    app.use(express.json(), trustedWrite);
    app.use('/api/auth', require('../routes/auth'));
    server = await new Promise(resolve => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    base = 'http://127.0.0.1:' + server.address().port + '/api/auth';
});

beforeEach(async () => {
    user = await User.create({ name: 'Session test', email: randomBytes(8).toString('hex') + '@example.com',
        password, role: 'volunteer', emailVerified: true });
});

after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await db?.stop();
});

async function login() {
    const res = await fetch(base + '/login', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, password }) });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).token, undefined);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const cookies = res.headers.getSetCookie();
    const session = cookies.find(c => c.startsWith('__Host-hive_session='));
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=3600']) assert.ok(session.includes(attribute));
    assert.ok(!session.includes('Domain='));
    const cookie = cookies.map(c => c.split(';')[0]).join('; ');
    const csrf = cookies.find(c => c.startsWith('__Host-hive_csrf=')).split(';')[0].split('=')[1];
    return { cookie, csrf };
}

const me = session => fetch(base + '/me', { headers: { Cookie: session.cookie } });
const logout = (session, headers = {}) => fetch(base + '/logout', {
    method: 'POST', headers: { Cookie: session.cookie, Origin: origin, 'X-CSRF-Token': session.csrf, ...headers }
});

test('logout revokes both existing sessions, including accounts without a stored version', async () => {
    await User.collection.updateOne({ _id: user._id }, { $unset: { sessionVersion: '' } });
    const first = await login(), second = await login();
    assert.equal((await me(first)).status, 200);
    const ended = await logout(first);
    assert.equal(ended.status, 200);
    assert.ok(ended.headers.getSetCookie().every(cookie => cookie.includes('Expires=Thu, 01 Jan 1970')));
    assert.equal((await me(first)).status, 401);
    assert.equal((await me(second)).status, 401);
    assert.equal((await me(await login())).status, 200);
});

test('failed origin or CSRF checks leave the session active', async () => {
    const session = await login();
    assert.equal((await logout(session, { Origin: 'https://other.example.test' })).status, 403);
    assert.equal((await logout(session, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await me(session)).status, 200);
    assert.equal((await logout(session)).status, 200);
});

test('suspension and reactivation do not restore an old session', async () => {
    const session = await login();
    user.accountStatus = 'suspended';
    await user.save();
    assert.equal((await me(session)).status, 401);
    user.accountStatus = 'active';
    await user.save();
    assert.equal((await me(session)).status, 401);
    assert.equal((await me(await login())).status, 200);
});

test('role and password changes invalidate earlier sessions', async () => {
    const session = await login();
    user.role = 'admin';
    await user.save();
    assert.equal((await me(session)).status, 401);
    const admin = await login();
    user.password = randomBytes(24).toString('base64');
    await user.save();
    assert.equal((await me(admin)).status, 401);
});

test('JWT expiry rejects the exact one-hour boundary; header-only sessions are refused', async t => {
    const session = await login();
    const req = { headers: { cookie: session.cookie } };
    const claims = readSession(req);
    assert.equal(claims.exp - claims.iat, 3600);
    assert.equal((await fetch(base + '/me', { headers: { Authorization: 'Bearer obsolete' } })).status, 401);
    const clock = t.mock.method(Date, 'now', () => (claims.exp - 1) * 1000);
    assert.ok(readSession(req));
    clock.mock.mockImplementation(() => claims.exp * 1000);
    assert.equal(readSession(req), null);
});

test('each administrator session has its own 15-minute idle deadline', async () => {
    user.role = 'admin';
    await user.save();
    const a = await login(), b = await login();
    const id = readSession({ headers: { cookie: a.cookie } }).jti;
    const now = new Date();
    await AdminSession.updateOne({ _id: id }, { $set: { lastActive: new Date(now.getTime() - 15 * 60000) } });
    assert.equal(await touchAdminSession(id, now), null);
    assert.equal((await me(a)).status, 401);
    assert.equal((await me(b)).status, 200);
});

const { randomBytes, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const COOKIE = '__Host-hive_session';
const CSRF = '__Host-hive_csrf';
const HOUR = 3600;
const ADMIN_IDLE_MS = 15 * 60 * 1000;
const cookieOptions = { secure: true, sameSite: 'strict', path: '/' };

// Each administrator login has a separate activity clock. MongoDB's TTL index
// only cleans up old rows; authorization checks the deadline synchronously.
const AdminSession = mongoose.model('AdminSession', new mongoose.Schema({
    _id: String,
    lastActive: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
}));

function signingKey() {
    const encoded = process.env.JWT_SECRET || '';
    const key = Buffer.from(encoded, 'base64');
    if (key.length < 32 || key.toString('base64') !== encoded) {
        throw new Error('JWT_SECRET must contain a base64-encoded random key of at least 32 bytes');
    }
    return key;
}

function lifetime() {
    const value = process.env.JWT_EXPIRE || '1h';
    const match = /^(\d+)(s|m|h|d)?$/.exec(value);
    const units = { s: 1, m: 60, h: 3600, d: 86400 };
    if (!match || Number(match[1]) < 1) throw new Error('Invalid JWT_EXPIRE');
    return Math.min(HOUR, Number(match[1]) * units[match[2] || 's']);
}

function trustedOrigins() {
    const configured = process.env.APP_ORIGIN;
    if (configured) {
        const origin = new URL(configured);
        if (origin.origin !== configured || (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:')) {
            throw new Error('APP_ORIGIN must be the exact public HTTPS origin in production');
        }
        return [origin.origin];
    }
    if (process.env.NODE_ENV === 'production') throw new Error('Set APP_ORIGIN for production');
    return ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://localhost:5173'];
}

function cookieValue(header, name) {
    const prefix = name + '=';
    return (header || '').split(';').map(part => part.trim())
        .find(part => part.startsWith(prefix))?.slice(prefix.length);
}

function trustedWrite(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || trustedOrigins().includes(req.get('Origin'))) return next();
    return res.status(403).json({ success: false, error: 'Untrusted request origin' });
}

async function issueSession(user, res) {
    const seconds = lifetime();
    const id = randomUUID();
    const csrf = randomBytes(32).toString('hex');
    const token = jwt.sign({
        id: String(user._id), version: user.sessionVersion ?? 0, csrf
    }, signingKey(), { algorithm: 'HS256', expiresIn: seconds, jwtid: id, audience: 'hive-browser' });
    if (user.role === 'admin') {
        const now = Date.now();
        await AdminSession.create({ _id: id, lastActive: new Date(now), expiresAt: new Date(now + seconds * 1000) });
    }
    res.set('Cache-Control', 'no-store');
    res.cookie(COOKIE, token, { ...cookieOptions, httpOnly: true, maxAge: seconds * 1000 });
    res.cookie(CSRF, csrf, { ...cookieOptions, maxAge: seconds * 1000 });
}

function readSession(req, onFailure = () => {}) {
    const token = cookieValue(req.headers.cookie, COOKIE);

    if (!token) {
        onFailure('missing_token');
        return null;
    }

    try {
        const claims = jwt.verify(token, signingKey(), {
            algorithms: ['HS256'],
            audience: 'hive-browser',
            maxAge: '1h'
        });

        if (
            !claims.jti ||
            !claims.exp ||
            !claims.csrf ||
            !Number.isInteger(claims.version)
        ) {
            onFailure('invalid_token');
            return null;
        }

        return claims;

    } catch (err) {
        if (err instanceof jwt.TokenExpiredError) {
            onFailure('expired_token');
            return null;
        }

        if (err instanceof jwt.JsonWebTokenError) {
            onFailure('invalid_token');
            return null;
        }

        throw err;
    }
}

function touchAdminSession(id, now = new Date()) {
    return AdminSession.findOneAndUpdate({
        _id: id, expiresAt: { $gt: now }, lastActive: { $gt: new Date(now.getTime() - ADMIN_IDLE_MS) }
    }, { $max: { lastActive: now } });
}

function clearCookies(res) {
    res.clearCookie(COOKIE, { ...cookieOptions, httpOnly: true });
    res.clearCookie(CSRF, cookieOptions);
}

module.exports = { issueSession, readSession, trustedWrite, trustedOrigins, signingKey, lifetime, clearCookies, touchAdminSession, AdminSession };

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const { MongoMemoryServer } = require('mongodb-memory-server');

const LoginRateLimit = require('../models/LoginRateLimit');

const {
    checkRateLimit,
    MAX_ATTEMPTS,
    WINDOW_MS
} = require('../middleware/loginRateLimit');

let mongoServer;
let server;
let baseUrl;

describe('R1: IP-based rate limiting', () => {

    before(async () => {
        mongoServer = await MongoMemoryServer.create({
            binary: {
                version: '7.0.30'
            }
        });

        await mongoose.connect(mongoServer.getUri());
        await LoginRateLimit.init();

        const app = express();

        app.use(express.json());
        app.use('/api/auth', require('../routes/auth'));

        await new Promise(resolve => {
            server = app.listen(0, '127.0.0.1', resolve);
        });

        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }

        await mongoose.disconnect();

        if (mongoServer) {
            await mongoServer.stop();
        }
    });

    it('allows 20 requests and blocks the 21st', async () => {
        const ip = '192.0.2.1';
        const now = new Date();

        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            const result = await checkRateLimit(ip, now);

            assert.equal(result.allowed, true);
        }

        const result = await checkRateLimit(ip, now);

        assert.equal(result.allowed, false);
        assert.equal(result.remaining, 0);
    });

    it('maintains independent limits for different IP addresses', async () => {
        const now = new Date();

        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            await checkRateLimit('192.0.2.2', now);
        }

        const blocked = await checkRateLimit('192.0.2.2', now);
        const allowed = await checkRateLimit('192.0.2.3', now);

        assert.equal(blocked.allowed, false);
        assert.equal(allowed.allowed, true);
    });

    it('allows new requests after the window expires', async () => {
        const ip = '192.0.2.4';
        const now = new Date();

        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            await checkRateLimit(ip, now);
        }

        const future = new Date(
            now.getTime() + WINDOW_MS + 1000
        );

        const result = await checkRateLimit(ip, future);

        assert.equal(result.allowed, true);
        assert.equal(result.remaining, 19);
    });

    it('handles concurrent requests safely', async () => {
        const ip = '192.0.2.5';
        const now = new Date();

        const results = await Promise.all(
            Array.from({ length: 25 }, () =>
                checkRateLimit(ip, now)
            )
        );

        assert.equal(
            results.filter(result => result.allowed).length,
            20
        );

        assert.equal(
            results.filter(result => !result.allowed).length,
            5
        );
    });

    it('preserves restrictions after database reconnection', async () => {
        const ip = '192.0.2.6';
        const now = new Date();

        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            await checkRateLimit(ip, now);
        }

        await mongoose.disconnect();
        await mongoose.connect(mongoServer.getUri());

        const result = await checkRateLimit(ip, now);

        assert.equal(result.allowed, false);
    });

    it('returns HTTP 429 through the login endpoint', async () => {
        for (let i = 0; i < MAX_ATTEMPTS; i++) {
            const response = await fetch(
                `${baseUrl}/api/auth/login`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({})
                }
            );

            assert.equal(response.status, 400);
            await response.json();
        }

        const response = await fetch(
            `${baseUrl}/api/auth/login`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Forwarded-For': '192.0.2.100'
                },
                body: JSON.stringify({})
            }
        );

        assert.equal(response.status, 429);

        assert.ok(
            Number(response.headers.get('Retry-After')) > 0
        );

        const body = await response.json();

        assert.equal(body.success, false);
    });

});
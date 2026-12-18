process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

const {
    isValidObjectId,
    validateString,
    clampNumber,
    clampInt,
    escapeRegex,
    isSafeMediaUrl
} = require('../utils/validation');
const { errorHandler, sendSafeError } = require('../middleware/errorHandler');
const { createEventComment, getEventComments } = require('../controllers/comments');
const { createImpactPost, getImpactPosts } = require('../controllers/impactPosts');
const { getMatchedVolunteers } = require('../controllers/crisis');
const { register, updateProfile } = require('../controllers/auth');
const User = require('../models/User');
const Event = require('../models/Event');

const ROOT = path.resolve(__dirname, '..', '..');

function optionValue(schemaPath, option) {
    const value = schemaPath.options[option];
    return Array.isArray(value) ? value[0] : value;
}

function mockResponse() {
    return {
        statusCode: 200,
        body: null,
        headersSent: false,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; this.headersSent = true; return this; },
        on() { return this; }
    };
}

async function call(handler, { body = {}, params = {}, query = {}, user = null } = {}) {
    const res = mockResponse();
    await handler({ body, params, query, user }, res);
    return res;
}

async function withParserServer(callback) {
    const app = express();
    app.use(express.json({ limit: '100kb' }));
    app.use(express.urlencoded({ extended: true, limit: '100kb' }));
    app.post('/probe', (req, res) => res.json({ ok: true, body: req.body }));
    app.use(errorHandler);
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, () => resolve(instance));
    });
    try {
        return await callback(`http://127.0.0.1:${server.address().port}/probe`);
    } finally {
        await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    }
}

describe('R4: security-fix regression tests', () => {
    it('validates types, required strings, IDs, URLs, regex input, and numeric ranges', () => {
        assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
        assert.equal(isValidObjectId({ $ne: null }), false);
        assert.equal(isValidObjectId('not-an-id'), false);
        assert.equal(validateString({ $gt: '' }, 'Comment body').ok, false);
        assert.equal(validateString('   ', 'Comment body').ok, false);
        assert.equal(validateString('a'.repeat(11), 'Title', { max: 10 }).ok, false);
        assert.equal(clampInt('-5', { min: 1, max: 50, fallback: 15 }), 1);
        assert.equal(clampInt('999', { min: 1, max: 50, fallback: 15 }), 50);
        assert.equal(clampNumber('999', { min: 1, max: 500, fallback: 25 }), 500);
        assert.equal(escapeRegex('a.*+?'), 'a\\.\\*\\+\\?');
        assert.equal(isSafeMediaUrl('https://example.com/photo.png'), true);
        assert.equal(isSafeMediaUrl('/uploads/photo.png'), true);
        assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
        assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
    });

    it('rejects invalid comment IDs and non-string comment bodies before database access', async () => {
        const invalidId = await call(createEventComment, {
            params: { eventId: 'not-an-id' }, body: { body: 'hello' }
        });
        assert.equal(invalidId.statusCode, 400);

        const invalidBody = await call(createEventComment, {
            params: { eventId: '507f1f77bcf86cd799439011' }, body: { body: { $ne: '' } }
        });
        assert.equal(invalidBody.statusCode, 400);
        assert.match(invalidBody.body.error, /string/i);

        const invalidParent = await call(createEventComment, {
            params: { eventId: '507f1f77bcf86cd799439011' },
            body: { body: 'hello', parentComment: { $ne: null } }
        });
        assert.equal(invalidParent.statusCode, 400);
    });

    it('rejects unsafe impact-post input and query operators', async () => {
        const invalidPost = await call(createImpactPost, {
            body: {
                title: 'A valid title', description: 'A valid description',
                event: { $ne: null }, photos: []
            }, user: { id: '507f1f77bcf86cd799439011', role: 'admin' }
        });
        assert.equal(invalidPost.statusCode, 400);
        assert.match(invalidPost.body.error, /event ID/i);

        const unsafePhoto = await call(createImpactPost, {
            body: {
                title: 'A valid title', description: 'A valid description',
                event: '507f1f77bcf86cd799439011', photos: ['javascript:alert(1)']
            }, user: { id: '507f1f77bcf86cd799439011', role: 'admin' }
        });
        assert.equal(unsafePhoto.statusCode, 400);

        const unsafeQuery = await call(getImpactPosts, {
            query: { ngo: { $ne: null } }
        });
        assert.equal(unsafeQuery.statusCode, 400);
    });

    it('rejects invalid crisis IDs without issuing a database query', async () => {
        const response = await call(getMatchedVolunteers, {
            params: { eventId: { $gt: '' } }, query: {}
        });
        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /event ID/i);
    });

    it('validates registration input and does not accept protected profile fields', async () => {
        const badEmail = await call(register, {
            body: { name: 'Test User', email: { $ne: null }, password: 'StrongPassword!2026' }
        });
        assert.equal(badEmail.statusCode, 400);

        const authSource = fs.readFileSync(path.join(ROOT, 'backend', 'controllers', 'auth.js'), 'utf8');
        assert.match(authSource, /const allowed = \['name', 'bio', 'interests', 'skills', 'availability', 'allowStoryTagging', 'emergencyProfile'\]/);
        assert.doesNotMatch(authSource, /allowed.*role/);
        assert.doesNotMatch(authSource, /allowed.*accountStatus/);
        assert.equal(typeof updateProfile, 'function');
    });

    it('enforces 100 KB JSON and URL-encoded request limits and safe parse errors', async () => {
        const app = express();
        app.use(express.json({ limit: '100kb' }));
        app.use(express.urlencoded({ extended: true, limit: '100kb' }));
        app.post('/probe', (req, res) => res.json({ ok: true }));
        app.use(errorHandler);
        const server = await new Promise((resolve) => {
            const instance = app.listen(0, () => resolve(instance));
        });
        const address = server.address();
        const url = `http://127.0.0.1:${address.port}/probe`;
        try {
            const large = await fetch(url, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ data: 'x'.repeat(110 * 1024) })
            });
            assert.equal(large.status, 413);
            assert.equal((await large.json()).error, 'Request payload is too large');

            const malformed = await fetch(url, {
                method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad-json'
            });
            assert.equal(malformed.status, 400);
            assert.equal((await malformed.json()).error, 'Invalid JSON payload');
        } finally {
            await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
        }
    });

    it('returns safe errors without leaking internal details', () => {
        const cast = mockResponse();
        sendSafeError(cast, { name: 'CastError', message: 'mongodb://secret/internal/path' });
        assert.equal(cast.statusCode, 400);
        assert.equal(cast.body.error, 'Invalid resource identifier');

        const internal = mockResponse();
        errorHandler(new Error('SECRET_DB_CONNECTION_STRING'), {}, internal, () => {});
        assert.equal(internal.statusCode, 500);
        assert.equal(internal.body.error, 'Internal server error');
        assert.doesNotMatch(JSON.stringify(internal.body), /SECRET_DB_CONNECTION_STRING/);
    });

    it('has model length/type constraints and frontend output-encoding protections', () => {
        assert.equal(optionValue(User.schema.path('name'), 'maxlength'), 100);
        assert.equal(optionValue(User.schema.path('email'), 'maxlength'), 254);
        assert.equal(optionValue(Event.schema.path('description'), 'maxlength'), 5000);
        assert.equal(optionValue(Event.schema.path('capacity'), 'min'), 1);

        const frontendFiles = [
            'frontend/src/components/event/EventDiscussionSection.tsx',
            'frontend/src/components/impact/ImpactCommentsThread.tsx',
            'frontend/src/components/impact/ImpactPostCard.tsx'
        ];
        for (const file of frontendFiles) {
            const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
            assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/);
        }
        const apiBase = fs.readFileSync(path.join(ROOT, 'frontend/src/lib/apiBase.ts'), 'utf8');
        assert.match(apiBase, /https?:|\/uploads\//);
    });
});

describe('R4.1: server-side input validation', () => {
    it('rejects missing comment text with HTTP 400', async () => {
        const response = await call(createEventComment, {
            params: { eventId: '507f1f77bcf86cd799439011' }, body: {}
        });
        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /required/i);
    });

    it('rejects wrong types and overlong impact-post fields', async () => {
        const wrongType = await call(createImpactPost, {
            body: { title: [], description: 'ok', event: '507f1f77bcf86cd799439011' }
        });
        assert.equal(wrongType.statusCode, 400);

        const tooLong = await call(createImpactPost, {
            body: { title: 'x'.repeat(141), description: 'ok', event: '507f1f77bcf86cd799439011' }
        });
        assert.equal(tooLong.statusCode, 400);
        assert.match(tooLong.body.error, /140/);
    });

    it('rejects invalid arrays, booleans, and email types', async () => {
        const profile = await call(updateProfile, {
            body: { allowStoryTagging: 'true' }, user: { id: '507f1f77bcf86cd799439011' }
        });
        assert.equal(profile.statusCode, 400);

        const email = await call(register, {
            body: { name: 'Test User', email: [], password: 'StrongPassword!2026' }
        });
        assert.equal(email.statusCode, 400);
    });
});

describe('R4.2: MongoDB ID and query safety', () => {
    it('rejects invalid IDs on comment reads before querying MongoDB', async () => {
        const response = await call(getEventComments, { params: { eventId: { $gt: '' } } });
        assert.equal(response.statusCode, 400);
    });

    it('rejects invalid cursor values instead of constructing a query', async () => {
        const response = await call(getImpactPosts, { query: { cursor: 'not-a-date' } });
        assert.equal(response.statusCode, 400);
        assert.match(response.body.error, /cursor date/i);
    });

    it('rejects MongoDB operator objects in all checked ID filters', async () => {
        const event = await call(getImpactPosts, { query: { eventId: { $ne: null } } });
        const volunteer = await call(getImpactPosts, { query: { volunteerId: { $ne: null } } });
        assert.equal(event.statusCode, 400);
        assert.equal(volunteer.statusCode, 400);
    });
});

describe('R4.3: request size restrictions', () => {
    it('rejects JSON payloads above 100 KB with HTTP 413', async () => {
        const response = await withParserServer((url) => fetch(url, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ data: 'x'.repeat(110 * 1024) })
        }));
        assert.equal(response.status, 413);
    });

    it('rejects URL-encoded payloads above 100 KB with HTTP 413', async () => {
        const response = await withParserServer((url) => fetch(url, {
            method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: `data=${'x'.repeat(110 * 1024)}`
        }));
        assert.equal(response.status, 413);
    });

    it('accepts a payload below the configured limit', async () => {
        const response = await withParserServer((url) => fetch(url, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ data: 'safe request' })
        }));
        assert.equal(response.status, 200);
        assert.equal((await response.json()).ok, true);
    });
});

describe('R4.4: pagination and query-range limits', () => {
    it('clamps negative integer pagination to its minimum', () => {
        assert.equal(clampInt('-100', { min: 1, max: 50, fallback: 15 }), 1);
    });

    it('clamps excessive integer pagination to its maximum', () => {
        assert.equal(clampInt('999999', { min: 1, max: 50, fallback: 15 }), 50);
    });

    it('uses a safe fallback for non-numeric pagination and range input', () => {
        assert.equal(clampInt('not-a-number', { min: 1, max: 50, fallback: 15 }), 15);
        assert.equal(clampNumber('not-a-number', { min: 1, max: 500, fallback: 25 }), 25);
    });
});

describe('R4.5: safe error handling', () => {
    it('maps oversized requests to 413 without internal details', () => {
        const response = mockResponse();
        errorHandler({ type: 'entity.too.large', message: 'raw-body internals' }, {}, response, () => {});
        assert.equal(response.statusCode, 413);
        assert.equal(response.body.error, 'Request payload is too large');
    });

    it('maps malformed JSON to a stable 400 response', () => {
        const response = mockResponse();
        errorHandler(Object.assign(new SyntaxError('parser internals'), { status: 400, body: true }), {}, response, () => {});
        assert.equal(response.statusCode, 400);
        assert.equal(response.body.error, 'Invalid JSON payload');
    });

    it('maps validation and duplicate-key errors without exposing database details', () => {
        const validation = mockResponse();
        sendSafeError(validation, { name: 'ValidationError', errors: { name: { message: 'Name is required' } } });
        assert.equal(validation.statusCode, 400);
        assert.match(validation.body.error, /Name is required/);

        const duplicate = mockResponse();
        sendSafeError(duplicate, { code: 11000, message: 'collection index internals' });
        assert.equal(duplicate.statusCode, 400);
        assert.equal(duplicate.body.error, 'Duplicate value violates unique constraint');
    });
});

describe('R4.6: safe rendering of user-generated content', () => {
    it('does not use raw HTML rendering in the event discussion component', () => {
        const source = fs.readFileSync(path.join(ROOT, 'frontend/src/components/event/EventDiscussionSection.tsx'), 'utf8');
        assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/);
    });

    it('does not use raw HTML rendering in impact comments', () => {
        const source = fs.readFileSync(path.join(ROOT, 'frontend/src/components/impact/ImpactCommentsThread.tsx'), 'utf8');
        assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/);
    });

    it('does not use raw HTML rendering in impact posts and restricts media URLs', () => {
        const postSource = fs.readFileSync(path.join(ROOT, 'frontend/src/components/impact/ImpactPostCard.tsx'), 'utf8');
        const apiSource = fs.readFileSync(path.join(ROOT, 'frontend/src/lib/apiBase.ts'), 'utf8');
        assert.doesNotMatch(postSource, /dangerouslySetInnerHTML|innerHTML/);
        assert.match(apiSource, /https?:|\/uploads\//);
    });
});

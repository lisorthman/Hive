const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    isValidObjectId,
    validateString,
    clampNumber,
    clampInt,
    escapeRegex,
    isSafeMediaUrl
} = require('../utils/validation');
const { errorHandler, sendSafeError } = require('../middleware/errorHandler');

const createMockRes = () => {
    const res = {
        statusCode: 200,
        body: null,
        headersSent: false,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            this.headersSent = true;
            return this;
        }
    };
    return res;
};

describe('MVP Input Validation & Error Handling', () => {
    it('validates ObjectIds and rejects non-string/invalid IDs', () => {
        assert.equal(isValidObjectId('507f1f77bcf86cd799439011'), true);
        assert.equal(isValidObjectId('not-an-id'), false);
        assert.equal(isValidObjectId({ $ne: null }), false);
        assert.equal(isValidObjectId(null), false);
    });

    it('validates strings for type, empty, and max length', () => {
        assert.deepEqual(validateString('  hello  ', 'Message', { max: 10 }), {
            ok: true,
            value: 'hello'
        });
        assert.equal(validateString(123, 'Message').ok, false);
        assert.equal(validateString('   ', 'Message').ok, false);
        assert.equal(validateString('a'.repeat(11), 'Message', { max: 10 }).ok, false);
    });

    it('clamps numeric pagination and query ranges', () => {
        assert.equal(clampInt('-5', { min: 1, max: 50, fallback: 15 }), 1);
        assert.equal(clampInt('999', { min: 1, max: 50, fallback: 15 }), 50);
        assert.equal(clampInt('abc', { min: 1, max: 50, fallback: 15 }), 15);
        assert.equal(clampNumber('1000', { min: 1, max: 500, fallback: 25 }), 500);
        assert.equal(clampNumber('0', { min: 1, max: 500, fallback: 25 }), 1);
    });

    it('escapes regex special characters and validates media URLs', () => {
        assert.equal(escapeRegex('a.*+?^${}()|[]\\b'), 'a\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\b');
        assert.equal(isSafeMediaUrl('https://example.com/img.png'), true);
        assert.equal(isSafeMediaUrl('/uploads/photo.jpg'), true);
        assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
        assert.equal(isSafeMediaUrl('data:text/html,<script>alert(1)</script>'), false);
    });

    it('handles payload too large, CastError, and internal 500 errors safely', () => {
        const res413 = createMockRes();
        errorHandler({ type: 'entity.too.large' }, {}, res413, () => {});
        assert.equal(res413.statusCode, 413);
        assert.equal(res413.body.error, 'Request payload is too large');

        const resCast = createMockRes();
        sendSafeError(resCast, { name: 'CastError', message: 'Cast to ObjectId failed for value ...' });
        assert.equal(resCast.statusCode, 400);
        assert.equal(resCast.body.error, 'Invalid resource identifier');

        const res500 = createMockRes();
        errorHandler(new Error('SECRET_DB_CONNECTION_STRING_LEAK'), {}, res500, () => {});
        assert.equal(res500.statusCode, 500);
        assert.equal(res500.body.error, 'Internal server error');
    });
});

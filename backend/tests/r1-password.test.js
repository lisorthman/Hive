const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    validatePassword
} = require('../utils/passwordValidation');

describe('R1: Password security', () => {

    it('rejects an empty password', () => {
        assert.equal(validatePassword('').valid, false);
    });

    it('rejects a non-string password', () => {
        assert.equal(validatePassword(12345678).valid, false);
    });

    it('rejects passwords shorter than 15 characters', () => {
        assert.equal(validatePassword('ShortPass123').valid, false);
    });

    it('rejects common passwords', () => {
        assert.equal(
            validatePassword('password12345678').valid,
            false
        );
    });

    it('rejects common passwords regardless of case', () => {
        assert.equal(
            validatePassword('PASSWORD12345678').valid,
            false
        );
    });

    it('accepts a strong password', () => {
        assert.equal(
            validatePassword('Blue!Mountain#2026').valid,
            true
        );
    });

    it('accepts a long passphrase without numbers', () => {
        assert.equal(
            validatePassword('River cloud forest garden').valid,
            true
        );
    });

    it('rejects passwords exceeding 72 bytes', () => {
        assert.equal(
            validatePassword('a'.repeat(73)).valid,
            false
        );
    });

});
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
    isCompromisedPassword
} = require('../utils/compromisedPassword');

const password = 'ExampleTestPassword2026';

const hash = crypto.createHash('sha1')
    .update(password)
    .digest('hex')
    .toUpperCase();

const prefix = hash.slice(0, 5);
const suffix = hash.slice(5);

describe('R1: Compromised password detection', () => {

    it('detects a compromised password', async () => {
        const mockFetch = async (url) => {
            assert.equal(
                url,
                `https://api.pwnedpasswords.com/range/${prefix}`
            );

            return {
                ok: true,
                text: async () => `${suffix}:150`
            };
        };

        assert.equal(
            await isCompromisedPassword(password, mockFetch),
            true
        );
    });

    it('accepts a password not found in the breach response', async () => {
        const otherSuffix =
            (suffix[0] === 'A' ? 'B' : 'A') + suffix.slice(1);

        const mockFetch = async () => ({
            ok: true,
            text: async () => `${otherSuffix}:10`
        });

        assert.equal(
            await isCompromisedPassword(password, mockFetch),
            false
        );
    });

    it('ignores padded entries', async () => {
        const mockFetch = async () => ({
            ok: true,
            text: async () => `${suffix}:0`
        });

        assert.equal(
            await isCompromisedPassword(password, mockFetch),
            false
        );
    });

    it('reports service unavailability', async () => {
        const mockFetch = async () => ({
            ok: false,
            status: 503
        });

        await assert.rejects(
            isCompromisedPassword(password, mockFetch),
            /Password screening unavailable/
        );
    });

    it('rejects invalid API responses', async () => {
        const mockFetch = async () => ({
            ok: true,
            text: async () => 'Invalid response'
        });

        await assert.rejects(
            isCompromisedPassword(password, mockFetch),
            /Invalid password screening response/
        );
    });

});
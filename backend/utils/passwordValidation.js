const MIN_LENGTH = 15;
const MAX_BYTES = 72;

const COMMON_PASSWORDS = new Set([
    'password',
    'password123',
    'password12345678',
    '12345678',
    '123456789',
    '123456789012345',
    'qwerty123',
    'qwertyuiop12345',
    'admin123',
    'admin1234567890',
    'letmein12345678',
    'iloveyou1234567',
    'welcome12345678',
    'hive12345',
    'demo12345'
]);

const validatePassword = (password) => {
    if (typeof password !== 'string' || !password.trim()) {
        return {
            valid: false,
            error: 'Please provide a password'
        };
    }

    if (COMMON_PASSWORDS.has(password.trim().toLowerCase())) {
        return {
            valid: false,
            error: 'This password is too common. Choose another password.'
        };
    }

    if (Array.from(password).length < MIN_LENGTH) {
        return {
            valid: false,
            error: `Password must be at least ${MIN_LENGTH} characters`
        };
    }

    if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) {
        return {
            valid: false,
            error: `Password must not exceed ${MAX_BYTES} bytes`
        };
    }

    return { valid: true };
};

module.exports = {
    validatePassword,
    MIN_LENGTH,
    MAX_BYTES
};
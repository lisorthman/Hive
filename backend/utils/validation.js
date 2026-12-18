const mongoose = require('mongoose');

const isValidObjectId = (id) =>
    typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

const validateString = (value, fieldName, { required = true, min = 1, max = 500 } = {}) => {
    if (value === undefined || value === null) {
        if (!required) return { ok: true, value: undefined };
        return { ok: false, error: `${fieldName} is required` };
    }
    if (typeof value !== 'string') {
        return { ok: false, error: `${fieldName} must be a string` };
    }
    const trimmed = value.trim();
    if (required && trimmed.length < min) {
        return { ok: false, error: `${fieldName} is required` };
    }
    if (trimmed.length > max) {
        return { ok: false, error: `${fieldName} cannot exceed ${max} characters` };
    }
    return { ok: true, value: trimmed };
};

const clampNumber = (value, { min, max, fallback }) => {
    if (value === undefined || value === null || value === '') return fallback;
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(Math.max(num, min), max);
};

const clampInt = (value, { min, max, fallback }) => {
    if (value === undefined || value === null || value === '') return fallback;
    const num = parseInt(value, 10);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(Math.max(num, min), max);
};

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isSafeMediaUrl = (url) => {
    if (typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > 1000) return false;
    if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
};

module.exports = {
    isValidObjectId,
    validateString,
    clampNumber,
    clampInt,
    escapeRegex,
    isSafeMediaUrl
};

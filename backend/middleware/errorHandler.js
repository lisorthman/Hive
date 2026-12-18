const sendSafeError = (res, err, fallbackStatus = 500) => {
    if (err?.type === 'entity.too.large') {
        return res.status(413).json({
            success: false,
            error: 'Request payload is too large'
        });
    }

    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({
            success: false,
            error: 'Invalid JSON payload'
        });
    }

    if (err?.name === 'CastError') {
        return res.status(400).json({
            success: false,
            error: 'Invalid resource identifier'
        });
    }

    if (err?.name === 'ValidationError') {
        const messages = Object.values(err.errors || {})
            .map((e) => e.message)
            .filter(Boolean);
        return res.status(400).json({
            success: false,
            error: messages.length ? messages.join(', ') : 'Validation failed'
        });
    }

    if (err?.code === 11000) {
        return res.status(400).json({
            success: false,
            error: 'Duplicate value violates unique constraint'
        });
    }

    if (err?.name === 'MulterError') {
        return res.status(400).json({
            success: false,
            error: err.message || 'File upload error'
        });
    }

    const status = Number.isInteger(err?.statusCode) ? err.statusCode : fallbackStatus;
    if (status >= 500) {
        return res.status(status).json({
            success: false,
            error: 'Internal server error'
        });
    }

    return res.status(status).json({
        success: false,
        error: err?.message || 'Request failed'
    });
};

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    if (process.env.NODE_ENV !== 'test') {
        console.error('Unhandled error:', err.message);
    }
    return sendSafeError(res, err, 500);
};

module.exports = {
    errorHandler,
    sendSafeError
};

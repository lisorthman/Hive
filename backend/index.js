const express = require('express');
const dotenv = require('dotenv');
const path = require('node:path');
const { trustedWrite, trustedOrigins, signingKey, lifetime } = require('./utils/session');
const connectDB = require('./config/db');

// Load env vars
dotenv.config();

// Validate session configuration before serving requests.
signingKey();
lifetime();
trustedOrigins();

// Connect to database
connectDB();

const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Content-Security-Policy', [
        "default-src 'self'", "script-src 'self'", "object-src 'none'", "frame-ancestors 'none'",
        "base-uri 'self'", "form-action 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https:",
        "connect-src 'self' https://nominatim.openstreetmap.org", "media-src 'self' blob: https:"
    ].join('; '));
    if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
});

// Body parser with request size limits
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// The browser and API share an origin in production and through the Vite proxy.
app.use('/api', trustedWrite);

// Route files
const auth = require('./routes/auth');
const events = require('./routes/events');
const admin = require('./routes/admin');
const notifications = require('./routes/notifications');
const attendance = require('./routes/attendance');
const reviews = require('./routes/reviews');
const comments = require('./routes/comments');
const ngos = require('./routes/ngos');
const reports = require('./routes/reports');
const series = require('./routes/series');
const instances = require('./routes/instances');
const impactPosts = require('./routes/impactPosts');
const impactComments = require('./routes/impactComments');
const crisis = require('./routes/crisis');

// Mount routers
app.use('/api/auth', auth);
app.use('/api/events', events);
app.use('/api/admin', admin);
app.use('/api/notifications', notifications);
app.use('/api/attendance', attendance);
app.use('/api/reviews', reviews);
app.use('/api/comments', comments);
app.use('/api/ngos', ngos);
app.use('/api/reports', reports);
app.use('/api/series', series);
app.use('/api/instances', instances);
app.use('/api/impact-posts', impactPosts);
app.use('/api/impact-comments', impactComments);
app.use('/api/crisis', crisis);

// Serve public uploads (impact story photos only). NGO documents are private.
app.use('/uploads', require('./middleware/publicUploads'));

if (process.env.NODE_ENV === 'production') {
    const webRoot = path.resolve(__dirname, '../frontend/dist');
    app.use(express.static(webRoot));
    app.get('/{*path}', (req, res, next) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
        res.sendFile(path.join(webRoot, 'index.html'));
    });
}

// Global error handler
const { errorHandler } = require('./middleware/errorHandler');
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
    console.log(`Server running in ${process.env.NODE_ENV} mode on port ${PORT}`);
});

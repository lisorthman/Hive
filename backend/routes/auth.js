const express = require('express');
const {
    register,
    login,
    logout,
    verifyEmail,
    resendVerification,
    getMe,
    updateProfile
} = require('../controllers/auth');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
    loginRateLimit
} = require('../middleware/loginRateLimit');

const router = express.Router();

router.post('/register', upload.ngoDocument('verificationDocument'), register);
router.post('/logout', protect, logout);
router.post('/login', loginRateLimit, login);
router.get('/verify-email/:token', verifyEmail);
router.post('/resend-verification', resendVerification);
router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);

module.exports = router;

const User = require('../models/User');
const Event = require('../models/Event');
const AuditLog = require('../models/AuditLog');
const { recordAudit } = require('../utils/auditLog');
const { resolveNgoDocumentPath, removeNgoDocument } = require('../utils/ngoDocuments');
const { clampInt } = require('../utils/validation');

// @desc    Get all NGOs (filtered by status query param optional)
// @route   GET /api/admin/ngos
// @access  Private/Admin
exports.getNGOs = async (req, res) => {
    try {
        const query = { role: 'ngo' };
        // If status is provided in query, filter by it
        if (req.query.status !== undefined) {
            if (typeof req.query.status !== 'string' || !['pending', 'verified', 'rejected'].includes(req.query.status)) {
                return res.status(400).json({ success: false, error: 'Invalid status filter' });
            }
            query.verificationStatus = req.query.status;
        }

        const users = await User.find(query);
        // Do not expose where documents are stored. The client only needs to know
        // whether one exists, and fetches it via GET /api/admin/ngos/:id/document.
        const data = users.map((u) => {
            const ngo = u.toObject();
            ngo.hasVerificationDocument = Boolean(ngo.verificationDocument);
            delete ngo.verificationDocument;
            return ngo;
        });
        res.status(200).json({
            success: true,
            data
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
};

// @desc    Stream an NGO's verification document (admin only, audited)
// @route   GET /api/admin/ngos/:id/document
// @access  Private/Admin
exports.getNGODocument = async (req, res) => {
    try {
        const ngo = await User.findById(req.params.id).select('name role verificationDocument');
        if (!ngo || ngo.role !== 'ngo') {
            return res.status(404).json({ success: false, error: 'NGO not found' });
        }

        const filePath = resolveNgoDocumentPath(ngo.verificationDocument);
        if (!filePath) {
            return res.status(404).json({ success: false, error: 'Verification document not found' });
        }

        await recordAudit({
            actor: req.user,
            req,
            action: 'ngo_document_viewed',
            targetType: 'user',
            targetId: ngo._id,
            payload: { ngoId: ngo._id.toString(), ngoName: ngo.name }
        });

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="ngo-${ngo._id}.pdf"`,
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff'
        });
        return res.sendFile(filePath);
    } catch (err) {
        if (err.name === 'CastError') {
            return res.status(404).json({ success: false, error: 'NGO not found' });
        }
        return res.status(500).json({ success: false, error: 'Server Error' });
    }
};

// @desc    Update NGO Verification Status
// @route   PUT /api/admin/ngo-status/:id
// @access  Private/Admin
exports.updateNGOStatus = async (req, res) => {
    try {
        const { status } = req.body;

        if (!['verified', 'rejected', 'pending'].includes(status)) {
            return res.status(400).json({
                success: false,
                error: 'Invalid status'
            });
        }

        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: 'User not found'
            });
        }

        const previousStatus = user.verificationStatus;
        user.verificationStatus = status;
        await user.save();

        await recordAudit({
            actor: req.user,
            req,
            action: 'ngo_status_changed',
            targetType: 'user',
            targetId: user._id,
            payload: {
                ngoId: user._id.toString(),
                ngoName: user.name,
                previousStatus,
                newStatus: status
            }
        });

        res.status(200).json({
            success: true,
            data: user
        });
    } catch (err) {
        console.error('Update NGO Status Error:', err);
        res.status(500).json({
            success: false,
            error: err.message || 'Server Error'
        });
    }
};

// @desc    Platform stats for admin dashboard
// @route   GET /api/admin/stats
// @access  Private/Admin
exports.getAdminStats = async (req, res) => {
    try {
        const [
            totalUsers,
            volunteers,
            ngos,
            admins,
            pendingNgos,
            verifiedNgos,
            totalEvents,
            activeEvents
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ role: 'volunteer' }),
            User.countDocuments({ role: 'ngo' }),
            User.countDocuments({ role: 'admin' }),
            User.countDocuments({ role: 'ngo', verificationStatus: 'pending' }),
            User.countDocuments({ role: 'ngo', verificationStatus: 'verified' }),
            Event.countDocuments(),
            Event.countDocuments({ status: { $in: ['upcoming', 'ongoing'] } })
        ]);

        res.status(200).json({
            success: true,
            data: {
                totalUsers,
                volunteers,
                ngos,
                admins,
                pendingNgos,
                verifiedNgos,
                totalEvents,
                activeEvents
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Server Error' });
    }
};

// @desc    List users for admin dashboard
// @route   GET /api/admin/users
// @access  Private/Admin
exports.getAdminUsers = async (req, res) => {
    try {
        const limit = clampInt(req.query.limit, { min: 1, max: 200, fallback: 100 });
        const role = req.query.role;

        const query = {
            $nor: [{ role: 'ngo', verificationStatus: 'pending' }]
        };
        if (role !== undefined) {
            if (typeof role !== 'string' || !['volunteer', 'ngo', 'admin'].includes(role)) {
                return res.status(400).json({ success: false, error: 'Invalid role filter' });
            }
            query.role = role;
        }
        const users = await User.find(query)
            .select('name email role verificationStatus accountStatus createdAt')
            .sort('-createdAt')
            .limit(limit)
            .lean();

        res.status(200).json({
            success: true,
            count: users.length,
            data: users
        });
    } catch (err) {
        res.status(500).json({ success: false, error: 'Server Error' });
    }
};

// @desc    Suspend or activate a volunteer/NGO account
// @route   PUT /api/admin/users/:id/account-status
// @access  Private/Admin
exports.updateUserAccountStatus = async (req, res) => {
    try {
        const { status } = req.body;
        if (!['active', 'suspended'].includes(status)) {
            return res.status(400).json({ success: false, error: 'Invalid account status' });
        }

        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }

        if (user.role === 'admin') {
            return res.status(400).json({ success: false, error: 'Cannot change status of admin accounts' });
        }

        if (user._id.toString() === req.user.id) {
            return res.status(400).json({ success: false, error: 'Cannot change your own account status' });
        }

        const previousStatus = user.accountStatus || 'active';
        user.accountStatus = status;
        await user.save();

        await recordAudit({
            actor: req.user,
            req,
            action: status === 'suspended' ? 'user_suspended' : 'user_activated',
            targetType: 'user',
            targetId: user._id,
            payload: {
                userId: user._id.toString(),
                userName: user.name,
                userRole: user.role,
                previousStatus,
                newStatus: status
            }
        });

        res.status(200).json({ success: true, data: user });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message || 'Server Error' });
    }
};

// @desc    Permanently remove a volunteer or NGO account
// @route   DELETE /api/admin/users/:id
// @access  Private/Admin
exports.removeUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found' });
        }

        if (user.role === 'admin') {
            return res.status(400).json({ success: false, error: 'Cannot remove admin accounts' });
        }

        if (user._id.toString() === req.user.id) {
            return res.status(400).json({ success: false, error: 'Cannot remove your own account' });
        }

        const Event = require('../models/Event');
        const Attendance = require('../models/Attendance');

        if (user.role === 'ngo') {
            await Event.deleteMany({ organization: user._id });
        } else {
            await Event.updateMany(
                {},
                {
                    $pull: {
                        volunteersJoined: user._id,
                        waitlist: user._id
                    }
                }
            );
            await Attendance.deleteMany({ volunteer: user._id });
        }

        await recordAudit({
            actor: req.user,
            req,
            action: 'user_removed',
            targetType: 'user',
            targetId: user._id,
            payload: {
                userId: user._id.toString(),
                userName: user.name,
                userEmail: user.email,
                userRole: user.role
            }
        });

        const documentRef = user.verificationDocument;
        await user.deleteOne();
        if (user.role === 'ngo') removeNgoDocument(documentRef);

        res.status(200).json({ success: true, data: {} });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message || 'Server Error' });
    }
};

// @desc    Get admin audit log entries
// @route   GET /api/admin/audit-logs
// @access  Private/Admin
exports.getAuditLogs = async (req, res) => {
    try {
        const limit = clampInt(req.query.limit, { min: 1, max: 200, fallback: 50 });
        const logs = await AuditLog.find()
            .sort('-createdAt')
            .limit(limit)
            .lean();

        res.status(200).json({
            success: true,
            count: logs.length,
            data: logs
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
};

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, 'Please add a name'],
        trim: true,
        maxlength: [100, 'Name cannot exceed 100 characters']
    },
    email: {
        type: String,
        required: [true, 'Please add an email'],
        unique: true,
        maxlength: [254, 'Email cannot exceed 254 characters'],
        match: [
            /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
            'Please add a valid email'
        ]
    },
    password: {
        type: String,
        required: [true, 'Please add a password'],
        minlength: 8,
        select: false
    },
    role: {
        type: String,
        enum: ['volunteer', 'ngo', 'admin'],
        default: 'volunteer'
    },
    accountStatus: {
        type: String,
        enum: ['active', 'suspended'],
        default: 'active'
    },
    failedLoginAttempts: {
    type: Number,
    default: 0,
    select: false
},

loginLockedUntil: {
    type: Date,
    default: null,
    select: false
},
    createdAt: {
        type: Date,
        default: Date.now
    },
    verificationStatus: {
        type: String,
        enum: ['pending', 'verified', 'rejected'],
        default: function () {
            // NGOs start as pending, others as verified
            return this.role === 'ngo' ? 'pending' : 'verified';
        }
    },
    verificationDocument: {
        type: String, // Path to the uploaded PDF
        required: [function () { return this.role === 'ngo'; }, 'NGOs must upload a verification document']
    },
    bio: {
        type: String,
        maxlength: [500, 'Bio cannot exceed 500 characters'],
        default: ''
    },
    interests: {
        type: [String],
        default: []
    },
    skills: {
        type: [String],
        default: []
    },
    availability: {
        type: String,
        maxlength: [300, 'Availability cannot exceed 300 characters'],
        default: ''
    },
    allowStoryTagging: {
        type: Boolean,
        default: true
    },
    savedImpactPosts: [{
        type: mongoose.Schema.ObjectId,
        ref: 'ImpactPost'
    }],
    emergencyProfile: {
        availableForEmergencies: { type: Boolean, default: false },
        availabilityWindow: {
            type: String,
            enum: ['anytime', 'weekdays', 'weekends'],
            default: 'anytime'
        },
        maxRadiusKm: { type: Number, default: 25, min: 1, max: 200 },
        remoteSupportOk: { type: Boolean, default: false }
    },
    emailVerified: {
        type: Boolean,
        default: function () {
            return this.role !== 'volunteer';
        }
    },
    sessionVersion: { type: Number, default: 0 },
    emailVerificationToken: String,
    emailVerificationExpire: Date
});

userSchema.pre('save', function () {
    if (!this.isNew && ['password', 'role', 'accountStatus'].some(field => this.isModified(field))) {
        this.$inc('sessionVersion', 1);
    }
    if (this.email) {
        this.email = this.email.trim().toLowerCase();
    }
});

// Encrypt password using bcrypt
userSchema.pre('save', async function () {
    if (!this.isModified('password')) {
        return;
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Match user entered password to hashed password in database
userSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);

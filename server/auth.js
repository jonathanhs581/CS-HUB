const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const JWT_SECRET = process.env.JWT_SECRET || 'wa-dashboard-super-secret-key-change-in-production';
const JWT_EXPIRES_IN = '8h';

function generateToken(userId, role) {
    return jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function verifyToken(token) {
    return jwt.verify(token, JWT_SECRET);
}

async function hashPassword(plain) {
    return bcrypt.hash(plain, 10);
}

async function comparePassword(plain, hash) {
    return bcrypt.compare(plain, hash);
}

module.exports = { generateToken, verifyToken, hashPassword, comparePassword };

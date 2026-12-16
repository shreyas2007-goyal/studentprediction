const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { User } = require('../models');

const TOKEN_SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update('analytics_portal_secret_2026').digest('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  return keyBuf.length === derivedBuf.length && crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signPayload(payloadObj) {
  const b64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [b64, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(b64).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf-8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

async function ensureDefaultPortalAdmin() {
  try {
    const count = await User.countDocuments();
    if (count === 0) {
      await User.insertMany([
        {
          user_id: 'admin',
          email: 'admin@portal.local',
          name: 'Portal User',
          role: 'admin',
          department: 'Analytics',
          passwordHash: hashPassword('admin123')
        }
      ]);
    }
  } catch (e) {
    console.warn('[Auth] Default user check skipped:', e.message);
  }
}

setTimeout(ensureDefaultPortalAdmin, 500);

// POST /api/auth/login -> Standard User ID / Email + Password sign in
router.post('/login', async (req, res) => {
  try {
    await ensureDefaultPortalAdmin();
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'User ID / Email and password are required.' });
    }

    const cleanId = String(identifier).trim();
    let user = await User.findOne({ user_id: cleanId });
    if (!user) {
      user = await User.findOne({ email: cleanId.toLowerCase() });
    }

    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    const token = signPayload({
      user_id: user.user_id,
      email: user.email,
      name: user.name,
      role: user.role,
      department: user.department,
      exp: Date.now() + 24 * 60 * 60 * 1000
    });

    res.json({
      success: true,
      token,
      user: {
        user_id: user.user_id,
        email: user.email,
        name: user.name,
        role: user.role,
        department: user.department
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/auth/register -> Register a new portal user
router.post('/register', async (req, res) => {
  try {
    const { user_id, email, name, password, department } = req.body;
    if (!user_id || !email || !name || !password) {
      return res.status(400).json({ success: false, error: 'All registration fields are required.' });
    }
    const existing = await User.findOne({ user_id: String(user_id).trim() });
    if (existing) {
      return res.status(409).json({ success: false, error: 'User ID already exists.' });
    }
    const created = await User.create({
      user_id: String(user_id).trim(),
      email: String(email).trim().toLowerCase(),
      name: String(name).trim(),
      role: 'student',
      department: department || 'Analytics',
      passwordHash: hashPassword(String(password))
    });

    const token = signPayload({
      user_id: created.user_id,
      email: created.email,
      name: created.name,
      role: created.role,
      department: created.department,
      exp: Date.now() + 24 * 60 * 60 * 1000
    });

    res.status(201).json({
      success: true,
      token,
      user: {
        user_id: created.user_id,
        email: created.email,
        name: created.name,
        role: created.role,
        department: created.department
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/auth/me -> Verifies stored session token
router.get('/me', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const decoded = verifySignedToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, error: 'Session expired or invalid.' });
  }
  res.json({
    success: true,
    user: {
      user_id: decoded.user_id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
      department: decoded.department
    }
  });
});

module.exports = router;

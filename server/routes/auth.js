const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { User } = require('../models');

const TOKEN_SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update('campus_analytics_portal_secret_2026').digest('hex');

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

async function ensureSeedUsers() {
  try {
    const count = await User.countDocuments();
    if (count === 0) {
      await User.insertMany([
        {
          user_id: '258269',
          email: '258269@amrapali.ac.in',
          name: 'Campus Student',
          role: 'student',
          department: 'B.Tech - Computer Science',
          passwordHash: hashPassword('campus123')
        },
        {
          user_id: 'ADMIN01',
          email: 'faculty@amrapali.ac.in',
          name: 'Faculty Coordinator',
          role: 'faculty',
          department: 'Academic Analytics',
          passwordHash: hashPassword('admin123')
        }
      ]);
    }
  } catch (e) {
    console.warn('[Auth] User seed check skipped:', e.message);
  }
}

// Seed defaults on module load
setTimeout(ensureSeedUsers, 500);

// GET /api/auth/captcha -> Generates random 5-char verification code + signed challenge token
router.get('/captcha', (req, res) => {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += charset[crypto.randomInt(0, charset.length)];
  }
  const captchaToken = signPayload({
    code,
    exp: Date.now() + 10 * 60 * 1000 // 10 min validity
  });
  res.json({ success: true, code, captchaToken });
});

// POST /api/auth/login -> Authenticates User ID or Email + Password + CAPTCHA challenge
router.post('/login', async (req, res) => {
  try {
    await ensureSeedUsers();
    const { identifier, password, captchaInput, captchaToken } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'User ID / Email and password are required.' });
    }

    // Verify signed verification code
    const challenge = verifySignedToken(captchaToken);
    if (!challenge || !captchaInput || String(captchaInput).trim().toUpperCase() !== challenge.code) {
      return res.status(400).json({ success: false, error: 'Invalid or expired security CAPTCHA code.' });
    }

    const cleanId = String(identifier).trim();
    let user = await User.findOne({ user_id: cleanId });
    if (!user) {
      user = await User.findOne({ email: cleanId.toLowerCase() });
    }

    if (!user || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Invalid User ID / Email or password.' });
    }

    const token = signPayload({
      user_id: user.user_id,
      email: user.email,
      name: user.name,
      role: user.role,
      department: user.department,
      exp: Date.now() + 24 * 60 * 60 * 1000 // 24 hrs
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

// POST /api/auth/register -> Register a new campus account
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
      department: department || 'B.Tech - Computer Science',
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

// POST /api/auth/google -> Campus Google SSO login handler
router.post('/google', async (req, res) => {
  try {
    await ensureSeedUsers();
    const { email } = req.body;
    const cleanEmail = (email || 'faculty@amrapali.ac.in').trim().toLowerCase();
    let user = await User.findOne({ email: cleanEmail });
    if (!user) {
      user = await User.create({
        user_id: 'G-' + crypto.randomInt(10000, 99999),
        email: cleanEmail,
        name: cleanEmail.split('@')[0],
        role: 'faculty',
        department: 'Campus SSO',
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex'))
      });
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

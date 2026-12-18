const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const router = express.Router();
const { User } = require('../models');

const TOKEN_SECRET = process.env.AUTH_SECRET || crypto.createHash('sha256').update('analytics_portal_secret_2026').digest('hex');
const OAUTH_CONFIG_PATH = path.join(__dirname, '..', 'data', 'oauth_config.json');

function getGoogleClientId() {
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_ID.trim()) {
    return process.env.GOOGLE_CLIENT_ID.trim();
  }
  try {
    if (fs.existsSync(OAUTH_CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(OAUTH_CONFIG_PATH, 'utf-8'));
      if (parsed?.clientId && String(parsed.clientId).trim()) {
        return String(parsed.clientId).trim();
      }
    }
  } catch (e) {
    // ignore malformed runtime config
  }
  return null;
}

function saveGoogleClientId(clientId) {
  const dir = path.dirname(OAUTH_CONFIG_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    OAUTH_CONFIG_PATH,
    JSON.stringify({ clientId: clientId ? String(clientId).trim() : null, updatedAt: new Date().toISOString() }, null, 2),
    'utf-8'
  );
}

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

function formatSessionResponse(user, extra = {}) {
  const payload = {
    user_id: user.user_id,
    email: user.email,
    name: user.name,
    role: user.role || 'student',
    department: user.department || 'Analytics',
    authProvider: user.authProvider || 'local',
    avatar: user.avatar || null,
    exp: Date.now() + 24 * 60 * 60 * 1000
  };
  return {
    success: true,
    token: signPayload(payload),
    user: {
      user_id: payload.user_id,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      department: payload.department,
      authProvider: payload.authProvider,
      avatar: payload.avatar
    },
    ...extra
  };
}

async function ensureDefaultUsers() {
  try {
    const defaults = [
      {
        user_id: 'demo_user',
        email: 'demo@analyticsportal.local',
        name: 'Demo User',
        role: 'student',
        department: 'Analytics',
        authProvider: 'local',
        passwordHash: hashPassword('Demo@1234')
      },
      {
        user_id: 'admin',
        email: 'admin@portal.local',
        name: 'Portal Admin',
        role: 'admin',
        department: 'Analytics',
        authProvider: 'local',
        passwordHash: hashPassword('admin123')
      }
    ];

    for (const acc of defaults) {
      const exists = await User.findOne({ user_id: acc.user_id });
      if (!exists) {
        await User.create(acc);
      }
    }
  } catch (e) {
    console.warn('[Auth] Default user seeding check skipped:', e.message);
  }
}

setTimeout(ensureDefaultUsers, 400);

// GET /api/auth/google/config -> Returns whether Google Web OAuth Client ID is configured
router.get('/google/config', (req, res) => {
  const clientId = getGoogleClientId();
  res.json({
    success: true,
    configured: Boolean(clientId),
    clientId: clientId || null
  });
});

// POST /api/auth/google/config -> Saves or clears Google OAuth Web Client ID locally
router.post('/google/config', (req, res) => {
  const raw = req.body?.clientId ? String(req.body.clientId).trim() : '';
  if (raw && !raw.includes('.apps.googleusercontent.com')) {
    return res.status(400).json({
      success: false,
      error: 'Client ID must end with .apps.googleusercontent.com (or leave empty to clear).'
    });
  }
  saveGoogleClientId(raw || null);
  res.json({
    success: true,
    configured: Boolean(raw),
    clientId: raw || null
  });
});

// POST /api/auth/login -> Standard User ID / Email + Password sign in
router.post('/login', async (req, res) => {
  try {
    await ensureDefaultUsers();
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'User ID / Email and password are required.' });
    }

    const cleanId = String(identifier).trim();
    let user = await User.findOne({ user_id: cleanId });
    if (!user) {
      user = await User.findOne({ email: cleanId.toLowerCase() });
    }

    if (!user || !user.passwordHash || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    res.json(formatSessionResponse(user));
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
    const cleanId = String(user_id).trim();
    const cleanEmail = String(email).trim().toLowerCase();

    const existingId = await User.findOne({ user_id: cleanId });
    if (existingId) {
      return res.status(409).json({ success: false, error: 'User ID already exists.' });
    }
    const existingEmail = await User.findOne({ email: cleanEmail });
    if (existingEmail) {
      return res.status(409).json({ success: false, error: 'Email already registered.' });
    }

    const created = await User.create({
      user_id: cleanId,
      email: cleanEmail,
      name: String(name).trim(),
      role: 'student',
      department: department || 'Analytics',
      authProvider: 'local',
      passwordHash: hashPassword(String(password))
    });

    res.status(201).json(formatSessionResponse(created));
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/auth/google -> Verifies real Google OAuth id_token or access_token
router.post('/google', async (req, res) => {
  try {
    const { id_token, access_token } = req.body || {};
    const expectedClientId = getGoogleClientId();

    let googleProfile = null;
    if (id_token) {
      const resp = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(id_token)}`, { timeout: 10000 });
      const data = resp.data || {};
      if (expectedClientId && data.aud !== expectedClientId) {
        return res.status(401).json({ success: false, error: 'Google token audience mismatch.' });
      }
      if (!data.email || (data.email_verified !== true && data.email_verified !== 'true')) {
        return res.status(401).json({ success: false, error: 'Google email is not verified.' });
      }
      googleProfile = {
        sub: String(data.sub),
        email: String(data.email).toLowerCase(),
        name: data.name || data.email.split('@')[0],
        picture: data.picture || null
      };
    } else if (access_token) {
      const resp = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${access_token}` },
        timeout: 10000
      });
      const data = resp.data || {};
      if (!data.email || data.email_verified === false) {
        return res.status(401).json({ success: false, error: 'Google profile email is invalid.' });
      }
      googleProfile = {
        sub: String(data.sub),
        email: String(data.email).toLowerCase(),
        name: data.name || data.email.split('@')[0],
        picture: data.picture || null
      };
    } else {
      return res.status(400).json({ success: false, error: 'Google id_token or access_token is required.' });
    }

    let user = await User.findOne({ email: googleProfile.email });
    if (!user) {
      user = await User.create({
        user_id: `google_${googleProfile.sub.slice(-8)}`,
        email: googleProfile.email,
        name: googleProfile.name,
        role: 'student',
        department: 'Google Account',
        authProvider: 'google',
        googleId: googleProfile.sub,
        avatar: googleProfile.picture,
        passwordHash: ''
      });
    }

    res.json(formatSessionResponse(user));
  } catch (err) {
    const status = err.response?.status === 400 || err.response?.status === 401 ? 401 : 500;
    res.status(status).json({
      success: false,
      error: err.response?.data?.error_description || err.message || 'Google token verification failed.'
    });
  }
});

// POST /api/auth/google/sandbox -> Local Dev Google Sign-In when no Google Client ID is configured
router.post('/google/sandbox', async (req, res) => {
  try {
    const rawEmail = String(req.body?.email || 'student.demo@gmail.com').trim().toLowerCase();
    const rawName = String(req.body?.name || 'Alex Rivera').trim();
    if (!rawEmail.includes('@')) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }

    let user = await User.findOne({ email: rawEmail });
    if (!user) {
      const slug = rawEmail.split('@')[0].replace(/[^a-z0-9]/g, '').slice(0, 12) || 'user';
      user = await User.create({
        user_id: `google_dev_${slug}`,
        email: rawEmail,
        name: rawName,
        role: 'student',
        department: 'Google Sign-In',
        authProvider: 'google',
        googleId: `dev_${slug}`,
        avatar: null,
        passwordHash: ''
      });
    }

    res.json(formatSessionResponse(user, { sandbox: true }));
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
      department: decoded.department,
      authProvider: decoded.authProvider || 'local',
      avatar: decoded.avatar || null
    }
  });
});

module.exports = router;

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const router = express.Router();
const { User } = require('../models');
const { PYTHON_URL } = require('../utils/pythonMlClient');
const { TOKEN_SECRET, PORTAL_ADMIN_EMAIL, extractSessionToken, revokeSignedToken, isPortalAdminUser, verifySignedToken, requireAdmin } = require('../middleware/auth');

const PASSWORD_AUTH_ENABLED = ['1', 'true', 'yes'].includes(String(process.env.ENABLE_PASSWORD_AUTH || '').trim().toLowerCase());

function attachSessionCookie(res, token) {
  if (!token) return;
  res.cookie('sp_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
    maxAge: 24 * 60 * 60 * 1000,
    path: '/'
  });
}

const OAUTH_CONFIG_PATH = path.join(__dirname, '..', 'data', 'oauth_config.json');
const UID_RE = /^[A-Za-z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:\"]+@[^\s@<>()[\]\\,;:\"]+\.[A-Za-z]{2,}$/;

function fireAuthTelemetry(req, payload, token = null) {
  const fwdHeaders = {};
  if (token) fwdHeaders.Authorization = `Bearer ${token}`;
  if (req.headers['user-agent']) fwdHeaders['User-Agent'] = req.headers['user-agent'];
  const realIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip;
  if (realIp) fwdHeaders['X-Forwarded-For'] = String(realIp);
  if (req.headers['x-sp-session-id']) fwdHeaders['x-sp-session-id'] = req.headers['x-sp-session-id'];
  if (req.headers['x-sp-visitor-id']) fwdHeaders['x-sp-visitor-id'] = req.headers['x-sp-visitor-id'];
  axios.post(`${PYTHON_URL}/api/telemetry/track`, payload, { headers: fwdHeaders, timeout: 3000 }).catch(() => {});
}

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

function formatSessionResponse(user, extra = {}) {
  const safeRole = isPortalAdminUser(user) ? 'admin' : 'student';
  const payload = {
    jti: crypto.randomBytes(12).toString('hex'),
    user_id: user.user_id,
    email: user.email,
    name: user.name,
    role: safeRole,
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
    // Remove legacy demo_user and hardcoded local admin accounts so only PORTAL_ADMIN_EMAIL holds admin
    for (const staleId of ['demo_user', 'admin']) {
      const stale = await User.findOne({ user_id: staleId });
      if (stale) {
        await User.findByIdAndDelete(stale._id || stale.user_id);
      }
    }
  } catch (e) {
    console.warn('[Auth] User hygiene check skipped:', e.message);
  }
}

setTimeout(ensureDefaultUsers, 400);

// GET /api/auth/providers -> Returns active provider capabilities (never secrets)
router.get('/providers', async (req, res) => {
  try {
    const pyRes = await axios.get(`${PYTHON_URL}/api/auth/providers`, { timeout: 5000 });
    return res.json(pyRes.data);
  } catch {
    const clientId = getGoogleClientId();
    return res.json({
      success: true,
      emailOtpConfigured: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
      googleOAuthConfigured: Boolean(clientId),
      googleClientId: clientId || null,
      phoneOtpConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN)
    });
  }
});

// GET /api/auth/google/config -> Returns whether Google Web OAuth Client ID is configured
router.get('/google/config', (req, res) => {
  const clientId = getGoogleClientId();
  res.json({
    success: true,
    configured: Boolean(clientId),
    clientId: clientId || null
  });
});

// POST /api/auth/google/config -> Admin only: saves or clears Google OAuth Web Client ID locally
router.post('/google/config', requireAdmin, (req, res) => {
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

// POST /api/auth/login -> Standard User ID / Email + Password sign in (disabled unless ENABLE_PASSWORD_AUTH=true)
router.post('/login', async (req, res) => {
  if (!PASSWORD_AUTH_ENABLED) {
    return res.status(410).json({ success: false, error: 'Password sign-in is disabled. Sign in with Email or Google OTP.' });
  }
  try {
    await ensureDefaultUsers();
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim();
    const cleanPwd = String(password || '');

    if (!cleanId || !cleanPwd || !cleanPwd.trim()) {
      return res.status(400).json({ success: false, error: 'User ID / Email and password are required.' });
    }

    let user = await User.findOne({ user_id: cleanId });
    if (!user) {
      user = await User.findOne({ email: cleanId.toLowerCase() });
    }

    if (!user || !user.passwordHash || !verifyPassword(cleanPwd, user.passwordHash)) {
      fireAuthTelemetry(req, {
        event_type: 'login_failed',
        page_or_tab: 'login',
        action_detail: `Failed password login for ${cleanId.slice(0, 64)}`,
        session_id: req.body?.session_id,
        visitor_id: req.body?.visitor_id,
        client_meta: req.body?.client_meta
      });
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    const sessionRes = formatSessionResponse(user);
    fireAuthTelemetry(req, {
      event_type: 'login_success',
      page_or_tab: 'login',
      action_detail: 'Signed in with password',
      session_id: req.body?.session_id,
      visitor_id: req.body?.visitor_id,
      client_meta: req.body?.client_meta
    }, sessionRes.token);
    attachSessionCookie(res, sessionRes.token);
    res.json(sessionRes);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Authentication failed.' });
  }
});

// POST /api/auth/register -> Register a new portal user (disabled unless ENABLE_PASSWORD_AUTH=true)
router.post('/register', async (req, res) => {
  if (!PASSWORD_AUTH_ENABLED) {
    return res.status(410).json({ success: false, error: 'Password registration is disabled. Sign in with Email or Google OTP.' });
  }
  try {
    const { user_id, email, name, password, department } = req.body || {};
    const cleanId = String(user_id || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').replace(/[<>\r\n]/g, '').trim();
    const cleanPwd = String(password || '');

    if (!UID_RE.test(cleanId)) {
      return res.status(400).json({ success: false, error: 'User ID must be 3-32 characters (letters, numbers, _, -, .).' });
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
    }
    if (cleanName.length < 2) {
      return res.status(400).json({ success: false, error: 'Full name must be at least 2 characters.' });
    }
    if (cleanPwd.length < 10 || !/[A-Za-z]/.test(cleanPwd) || !/\d/.test(cleanPwd)) {
      return res.status(400).json({ success: false, error: 'Password must be at least 10 characters and include letters and numbers.' });
    }
    if (cleanEmail === PORTAL_ADMIN_EMAIL) {
      return res.status(400).json({ success: false, error: 'This administrator email requires Email OTP or Google verification.' });
    }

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
      name: cleanName,
      role: 'student',
      department: String(department || 'Analytics').replace(/[<>\r\n]/g, '').trim().slice(0, 48) || 'Analytics',
      authProvider: 'local',
      passwordHash: hashPassword(cleanPwd)
    });

    const sessionRes = formatSessionResponse(created);
    fireAuthTelemetry(req, {
      event_type: 'register',
      page_or_tab: 'login',
      action_detail: `Registered account (${cleanId})`,
      session_id: req.body?.session_id,
      visitor_id: req.body?.visitor_id,
      client_meta: req.body?.client_meta
    }, sessionRes.token);
    attachSessionCookie(res, sessionRes.token);
    res.status(201).json(sessionRes);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Registration failed.' });
  }
});

// POST /api/auth/logout -> Revoke session token and clear cookie
router.post('/logout', (req, res) => {
  const token = extractSessionToken(req);
  if (token) revokeSignedToken(token);
  res.clearCookie('sp_session', { path: '/', sameSite: 'lax' });
  res.json({ success: true, message: 'Signed out.' });
});

// Proxy Google OAuth + OTP flows through hardened Python auth service
async function forwardGoogleOtpRoute(req, res, pythonPath) {
  try {
    const fwdHeaders = {};
    if (req.headers['user-agent']) fwdHeaders['User-Agent'] = req.headers['user-agent'];
    const realIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip;
    if (realIp) fwdHeaders['X-Forwarded-For'] = String(realIp);
    if (req.headers['x-sp-session-id']) fwdHeaders['x-sp-session-id'] = req.headers['x-sp-session-id'];
    if (req.headers['x-sp-visitor-id']) fwdHeaders['x-sp-visitor-id'] = req.headers['x-sp-visitor-id'];
    if (req.headers['accept-language']) fwdHeaders['Accept-Language'] = req.headers['accept-language'];
    const pyRes = await axios.post(`${PYTHON_URL}${pythonPath}`, req.body || {}, {
      headers: fwdHeaders,
      timeout: 20000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    const status = err.response?.status || 502;
    const data = err.response?.data || {};
    return res.status(status).json({
      success: false,
      code: data.code || null,
      error: data.error || 'Google authentication service error.'
    });
  }
}

router.post('/google', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/google/send-otp'));
router.post('/google/send-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/google/send-otp'));
router.post('/google/verify-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/google/verify-otp'));
router.post('/email/send-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/email/send-otp'));
router.post('/email/verify-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/email/verify-otp'));
router.post('/phone/send-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/phone/send-otp'));
router.post('/phone/verify-otp', (req, res) => forwardGoogleOtpRoute(req, res, '/api/auth/phone/verify-otp'));

// Explicitly disable unverified sandbox passwordless bypass
router.post('/google/sandbox', (req, res) => {
  return res.status(410).json({
    success: false,
    error: 'Unverified Google sandbox login is disabled. Complete Gmail OTP verification.'
  });
});

// GET /api/auth/me -> Verifies stored session token & hydrates saved profile fields
router.get('/me', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const decoded = verifySignedToken(token);
  if (!decoded) {
    return res.status(401).json({ success: false, error: 'Session expired or invalid.' });
  }
  try {
    const dbUser = await User.findOne({ user_id: decoded.user_id }) || await User.findOne({ email: String(decoded.email || '').toLowerCase() });
    if (dbUser) {
      return res.json({
        success: true,
        user: {
          user_id: dbUser.user_id || decoded.user_id,
          email: dbUser.email || decoded.email,
          name: dbUser.name || decoded.name,
          phone: dbUser.phone || decoded.phone || '',
          role: isPortalAdminUser({ ...decoded, role: dbUser.role || decoded.role }) ? 'admin' : 'student',
          department: dbUser.department || decoded.department || 'Analytics',
          authProvider: dbUser.authProvider || decoded.authProvider || 'local',
          avatar: dbUser.avatar !== undefined ? dbUser.avatar : (decoded.avatar || null)
        }
      });
    }
    const pyRes = await axios.get(`${PYTHON_URL}/api/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 4000
    }).catch(() => null);
    if (pyRes?.data?.success && pyRes.data.user) {
      return res.json({ success: true, user: pyRes.data.user });
    }
  } catch {
    // fallback safely to decoded claims
  }
  res.json({
    success: true,
    user: {
      user_id: decoded.user_id,
      email: decoded.email,
      name: decoded.name,
      phone: decoded.phone || '',
      role: decoded.role,
      department: decoded.department,
      authProvider: decoded.authProvider || 'local',
      avatar: decoded.avatar || null
    }
  });
});

router.get('/profile', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const decoded = verifySignedToken(token);
  if (!decoded) return res.status(401).json({ success: false, error: 'Authentication required.' });
  try {
    const pyRes = await axios.get(`${PYTHON_URL}/api/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000
    });
    return res.json(pyRes.data);
  } catch {
    const dbUser = await User.findOne({ user_id: decoded.user_id });
    return res.json({
      success: true,
      user: dbUser ? {
        user_id: dbUser.user_id,
        email: dbUser.email,
        name: dbUser.name,
        phone: dbUser.phone || '',
        role: isPortalAdminUser(decoded) ? 'admin' : 'student',
        department: dbUser.department || 'Analytics',
        authProvider: decoded.authProvider || 'local',
        avatar: dbUser.avatar || null
      } : decoded
    });
  }
});

router.put('/profile', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const decoded = verifySignedToken(token);
  if (!decoded) return res.status(401).json({ success: false, error: 'Authentication required.' });

  if (decoded.authProvider === 'local') {
    const dbUser = await User.findOne({ user_id: decoded.user_id });
    if (dbUser) {
      if (req.body?.name !== undefined) dbUser.name = String(req.body.name).replace(/[<>\r\n]/g, '').trim().slice(0, 64) || dbUser.name;
      if (req.body?.phone !== undefined) dbUser.phone = String(req.body.phone).replace(/[\s()-]/g, '').slice(0, 20);
      if (req.body?.department !== undefined) dbUser.department = String(req.body.department).replace(/[<>\r\n]/g, '').trim().slice(0, 48) || dbUser.department;
      if (req.body?.avatar !== undefined) dbUser.avatar = req.body.avatar || null;
      await dbUser.save();
      return res.json(formatSessionResponse(dbUser, { profile_updated: true }));
    }
  }

  try {
    const pyRes = await axios.put(`${PYTHON_URL}/api/auth/profile`, req.body || {}, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 8000
    });
    return res.status(pyRes.status).json(pyRes.data);
  } catch (err) {
    const status = err.response?.status || 500;
    return res.status(status).json(err.response?.data || { success: false, error: 'Failed to update profile.' });
  }
});

module.exports = router;

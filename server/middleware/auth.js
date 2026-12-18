const crypto = require('crypto');

const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const ENV_SECRET = process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim();
if (IS_PROD && (!ENV_SECRET || ENV_SECRET.length < 16)) {
  throw new Error('AUTH_SECRET (>=16 chars) must be configured in production.');
}
const TOKEN_SECRET = ENV_SECRET || crypto.randomBytes(32).toString('hex');
const REVOKED_JTIS = new Map();

const PORTAL_ADMIN_EMAIL = (process.env.PORTAL_ADMIN_EMAIL || 'shreyasgoyal2007work@gmail.com').trim().toLowerCase();

function extractSessionToken(req) {
  const authHeader = (req && req.headers && req.headers.authorization) || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok) return tok;
  }
  const rawCookie = (req && req.headers && req.headers.cookie) || '';
  if (rawCookie) {
    for (const part of rawCookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0 && part.slice(0, idx).trim() === 'sp_session') {
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        if (val) return val;
      }
    }
  }
  return null;
}

function revokeSignedToken(token) {
  const decoded = verifySignedToken(token);
  if (!decoded || !decoded.jti) return false;
  REVOKED_JTIS.set(String(decoded.jti), Number(decoded.exp || Date.now() + 86400000));
  return true;
}

function isPortalAdminUser(user) {
  if (!user || typeof user !== 'object') return false;
  const email = String(user.email || '').trim().toLowerCase();
  const prov = String(user.authProvider || '').trim().toLowerCase();
  return Boolean(
    email &&
    email === PORTAL_ADMIN_EMAIL &&
    user.role === 'admin' &&
    (prov === 'email' || prov === 'google')
  );
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(b64).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf-8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (['gmail_otp', 'email_otp', 'phone_otp'].includes(parsed.kind)) return null; // Prevent OTP token session confusion
    if (!parsed.user_id) return null;
    const now = Date.now();
    if (parsed.exp && now > parsed.exp) return null;
    if (parsed.jti) {
      const exp = REVOKED_JTIS.get(String(parsed.jti));
      if (exp && now <= exp) return null;
      if (exp && now > exp) REVOKED_JTIS.delete(String(parsed.jti));
    }
    if (parsed.role === 'admin' && !isPortalAdminUser(parsed)) {
      parsed.role = 'student';
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function requireAuth(req, res, next) {
  const token = extractSessionToken(req);
  const decoded = verifySignedToken(token);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in.'
    });
  }
  req.user = decoded;
  return next();
}

function requireAdmin(req, res, next) {
  return requireAuth(req, res, () => {
    if (!isPortalAdminUser(req.user)) {
      return res.status(403).json({
        success: false,
        error: 'Restricted: only the authorized portal administrator email can access this resource.'
      });
    }
    return next();
  });
}

module.exports = {
  TOKEN_SECRET,
  PORTAL_ADMIN_EMAIL,
  extractSessionToken,
  revokeSignedToken,
  isPortalAdminUser,
  verifySignedToken,
  requireAuth,
  requireAdmin
};

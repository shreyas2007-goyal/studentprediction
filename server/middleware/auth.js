const crypto = require('crypto');

const TOKEN_SECRET =
  (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim()) ||
  crypto.createHash('sha256').update('analytics_portal_secret_2026').digest('hex');

const PORTAL_ADMIN_EMAIL = (process.env.PORTAL_ADMIN_EMAIL || 'shreyasgoyal2007work@gmail.com').trim().toLowerCase();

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
    if (parsed.exp && Date.now() > parsed.exp) return null;
    if (parsed.role === 'admin' && !isPortalAdminUser(parsed)) {
      parsed.role = 'student';
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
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
  isPortalAdminUser,
  verifySignedToken,
  requireAuth,
  requireAdmin
};

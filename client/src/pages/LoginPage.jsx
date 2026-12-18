import React, { useState, useEffect } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  UserPlus,
  Sparkles,
  KeyRound,
  Settings,
  Mail,
  X
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import {
  loginAccount,
  registerAccount,
  getGoogleAuthConfig,
  saveGoogleAuthConfig,
  loginWithGoogleToken,
  requestGoogleOtp,
  verifyGoogleOtp
} from '../services/api';

function GoogleLogo({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.98-2.19-6.96-5.14H1.05v3.14C3.05 21.14 7.21 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.04 14.03c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.21H1.05C.38 7.55 0 9.07 0 11.69s.38 4.14 1.05 5.48l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.86 1.05 7.01l3.99 3.14c.98-2.95 3.72-5.4 6.96-5.4z"
      />
    </svg>
  );
}

function loadGoogleGsiScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve(window.google);
      return;
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google));
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google);
    script.onerror = () => reject(new Error('Could not reach accounts.google.com.'));
    document.head.appendChild(script);
  });
}

const SAVED_GMAIL_KEY = 'sp_saved_gmail_accounts';

function loadSavedGmails() {
  try {
    const raw = localStorage.getItem(SAVED_GMAIL_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDept, setRegDept] = useState('Analytics');

  // Google Auth & Saved Gmail + OTP state
  const [googleCfg, setGoogleCfg] = useState({ configured: false, clientId: null });
  const [savedGmails, setSavedGmails] = useState(() => loadSavedGmails());
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleModalTab, setGoogleModalTab] = useState('sandbox'); // 'sandbox' | 'setup'
  const [sandboxName, setSandboxName] = useState('');
  const [sandboxEmail, setSandboxEmail] = useState('');
  const [otpChallengeToken, setOtpChallengeToken] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpNotice, setOtpNotice] = useState('');
  const [otpModalError, setOtpModalError] = useState('');
  const [clientIdInput, setClientIdInput] = useState('');
  const [googleStatusMsg, setGoogleStatusMsg] = useState('');

  // Feedback
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);

  useEffect(() => {
    getGoogleAuthConfig()
      .then((res) => {
        if (res?.success) {
          setGoogleCfg({ configured: Boolean(res.configured), clientId: res.clientId || null });
          setClientIdInput(res.clientId || '');
        }
      })
      .catch(() => {});
  }, []);

  const rememberGmailAccount = (user) => {
    if (!user?.email) return;
    const entry = {
      email: String(user.email).toLowerCase(),
      name: user.name || String(user.email).split('@')[0],
      avatar: user.avatar || null,
      lastUsedAt: Date.now()
    };
    const next = [entry, ...loadSavedGmails().filter(a => a.email !== entry.email)].slice(0, 5);
    setSavedGmails(next);
    try {
      localStorage.setItem(SAVED_GMAIL_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const removeSavedGmail = (emailToRemove) => {
    const next = savedGmails.filter(a => a.email !== emailToRemove);
    setSavedGmails(next);
    try {
      localStorage.setItem(SAVED_GMAIL_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const persistSession = (res) => {
    if (res?.success) {
      if (res.user?.authProvider === 'google' || res.user?.email?.endsWith('@gmail.com')) {
        rememberGmailAccount(res.user);
      }
      localStorage.setItem('campus_token', res.token);
      localStorage.setItem('campus_user', JSON.stringify(res.user));
      onLoginSuccess(res.user, res.token);
    }
  };

  const handleFillDemo = () => {
    setMode('login');
    setIdentifier('demo_user');
    setPassword('Demo@1234');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await loginAccount({ identifier, password });
        persistSession(res);
      } else {
        const res = await registerAccount({
          user_id: identifier,
          email: regEmail,
          name: regName,
          password,
          department: regDept
        });
        persistSession(res);
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Authentication failed.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const resetOtpFlow = () => {
    setOtpChallengeToken('');
    setOtpMaskedEmail('');
    setOtpInput('');
    setOtpNotice('');
    setOtpModalError('');
  };

  const triggerLiveGoogleOAuth = async (loginHint = null) => {
    setErrorMsg('');
    setOtpModalError('');
    setGoogleBusy(true);
    try {
      const g = await loadGoogleGsiScript();
      if (!g?.accounts?.oauth2) {
        throw new Error('Google Identity SDK unavailable.');
      }
      const tokenClient = g.accounts.oauth2.initTokenClient({
        client_id: googleCfg.clientId,
        scope: 'openid email profile',
        callback: async (tokenResp) => {
          if (tokenResp?.error || !tokenResp?.access_token) {
            setErrorMsg(tokenResp?.error_description || 'Google sign-in was cancelled.');
            setGoogleBusy(false);
            return;
          }
          try {
            const otpRes = await loginWithGoogleToken({ access_token: tokenResp.access_token });
            if (otpRes?.otp_required && otpRes?.challenge_token) {
              setOtpChallengeToken(otpRes.challenge_token);
              setOtpMaskedEmail(otpRes.masked_email || 'your Gmail');
              setOtpInput('');
              setOtpNotice(otpRes.message || 'Verification code sent to your Gmail inbox.');
              setGoogleModalTab('sandbox');
              setShowGoogleModal(true);
            } else if (otpRes?.token) {
              persistSession(otpRes);
            }
          } catch (err) {
            setErrorMsg(err.response?.data?.error || err.message || 'Google verification failed.');
          } finally {
            setGoogleBusy(false);
          }
        }
      });
      tokenClient.requestAccessToken({
        prompt: 'select_account',
        ...(loginHint ? { hint: loginHint } : {})
      });
    } catch (err) {
      setGoogleBusy(false);
      setErrorMsg(err.message || 'Could not initialize Google OAuth.');
    }
  };

  const handleGoogleSignInClick = async () => {
    setErrorMsg('');
    resetOtpFlow();
    if (!googleCfg.configured || !googleCfg.clientId) {
      setGoogleModalTab('sandbox');
      setShowGoogleModal(true);
      return;
    }
    await triggerLiveGoogleOAuth();
  };

  const startGmailOtpChallenge = async (emailVal, nameVal) => {
    setErrorMsg('');
    setOtpModalError('');
    setOtpNotice('');
    setGoogleBusy(true);
    try {
      const res = await requestGoogleOtp({
        email: emailVal,
        name: nameVal
      });
      if (res?.challenge_token) {
        setSandboxEmail(emailVal);
        setSandboxName(nameVal || '');
        setOtpChallengeToken(res.challenge_token);
        setOtpMaskedEmail(res.masked_email || emailVal);
        setOtpInput('');
        setOtpNotice(res.message || 'Verification code sent to your Gmail inbox.');
        setGoogleModalTab('sandbox');
        setShowGoogleModal(true);
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Could not send Gmail OTP.';
      setOtpModalError(msg);
      setGoogleModalTab('sandbox');
      setShowGoogleModal(true);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleQuickSavedGmailLogin = async (acct) => {
    setErrorMsg('');
    if (googleCfg.configured && googleCfg.clientId) {
      await triggerLiveGoogleOAuth(acct.email);
      return;
    }
    await startGmailOtpChallenge(acct.email, acct.name);
  };

  const handleSandboxGoogleSubmit = async (e) => {
    e.preventDefault();
    await startGmailOtpChallenge(sandboxEmail, sandboxName);
  };

  const handleVerifyGmailOtp = async (e) => {
    e.preventDefault();
    setOtpModalError('');
    setErrorMsg('');
    setGoogleBusy(true);
    try {
      const res = await verifyGoogleOtp({
        challenge_token: otpChallengeToken,
        otp: otpInput.trim()
      });
      resetOtpFlow();
      setShowGoogleModal(false);
      persistSession(res);
    } catch (err) {
      setOtpModalError(err.response?.data?.error || err.message || 'Invalid verification code.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSaveClientId = async (e) => {
    e.preventDefault();
    setGoogleStatusMsg('');
    setErrorMsg('');
    try {
      const res = await saveGoogleAuthConfig(clientIdInput.trim());
      if (res?.success) {
        setGoogleCfg({ configured: Boolean(res.configured), clientId: res.clientId || null });
        setGoogleStatusMsg(
          res.configured
            ? 'Live Google OAuth Client ID saved! Click "Continue with Google" to test live sign-in.'
            : 'Google OAuth Client ID cleared (Local Sandbox mode active).'
        );
      }
    } catch (err) {
      setGoogleStatusMsg(err.response?.data?.error || err.message);
    }
  };

  return (
    <div className="min-h-screen w-full relative flex flex-col justify-between bg-gradient-to-br from-[#090e1a] via-[#111c36] to-[#0b1325] overflow-hidden select-none">
      {/* Abstract Ambient Frosted Glass Orbs */}
      <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-[#5267F2]/30 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-120px] right-[-80px] w-[520px] h-[520px] rounded-full bg-[#8574F7]/30 blur-[130px] pointer-events-none"></div>
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full bg-[#38BDF8]/15 blur-[110px] pointer-events-none"></div>

      <div className="relative z-10 max-w-[1280px] w-full mx-auto px-5 sm:px-8 pt-6 pb-8 flex-1 flex flex-col justify-between">
        {/* Top-Left Portal Brand Logo */}
        <div className="flex items-center justify-between">
          <div className="backdrop-blur-xl bg-white/[0.07] border border-white/15 rounded-xl px-4 py-2 shadow-lg">
            <BrandLogo size="md" variant="dark" showSubtitle />
          </div>

          <button
            type="button"
            onClick={() => {
              setGoogleModalTab('setup');
              setShowGoogleModal(true);
            }}
            className="backdrop-blur-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 rounded-xl px-3 py-2 text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 transition-colors"
            title="Configure Google OAuth Client ID"
          >
            <Settings className="w-3.5 h-3.5 text-blue-300" />
            <span>{googleCfg.configured ? 'Google OAuth Live' : 'Google Auth Setup'}</span>
          </button>
        </div>

        {/* Centered Glass Login Card */}
        <div className="flex-1 flex items-center justify-center py-6">
          <div
            className="w-full max-w-[405px] rounded-2xl p-7 text-white shadow-2xl border border-white/20"
            style={{
              background: 'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.04) 100%)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)'
            }}
          >
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-white/10">
              <BrandLogo size="lg" variant="dark" showSubtitle />
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[9px] font-bold uppercase tracking-widest text-slate-200">
                <Lock className="w-2.5 h-2.5 text-blue-300" />
                Portal
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Welcome back' : 'Create account'}
            </h1>
            <p className="text-xs text-slate-300/80 mt-0.5 mb-4">
              {mode === 'login'
                ? 'Sign in to Analytics Portal to continue.'
                : 'Register your credentials to enter the portal.'}
            </p>

            {/* Dummy Account Helper Bar */}
            {mode === 'login' && (
              <div className="mb-4 px-3 py-2 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="w-3.5 h-3.5 text-blue-300 flex-shrink-0" />
                  <span className="text-slate-200 truncate">
                    Demo: <strong className="text-white">demo_user</strong> / <strong className="text-white">Demo@1234</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleFillDemo}
                  className="px-2.5 py-1 rounded-lg bg-[#5267F2]/80 hover:bg-[#5267F2] text-white font-bold text-[10px] flex-shrink-0 transition-colors"
                >
                  Fill Demo
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 px-3 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-3.5">
              {mode === 'register' && (
                <>
                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">Full Name</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Enter your name"
                      className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none py-0.5"
                    />
                  </div>
                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">Email Address</label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="Enter email address"
                      className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none py-0.5"
                    />
                  </div>
                </>
              )}

              {/* Empty User ID / Email Field */}
              <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                <label className="block text-[10px] font-semibold text-slate-300/80">User ID / Email</label>
                <div className="flex items-center gap-2.5 py-0.5">
                  <User className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter user ID or email"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                  />
                </div>
              </div>

              {/* Password Field */}
              <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                <label className="block text-[10px] font-semibold text-slate-300/80">Password</label>
                <div className="flex items-center gap-2.5 py-0.5">
                  <Lock className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="text-slate-300/75 hover:text-white transition-colors"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Login Submit CTA */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60 mt-1"
                style={{
                  background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)'
                }}
              >
                {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                    ? 'Sign In'
                    : 'Register & Sign In'}
                </span>
              </button>
            </form>

            {/* Google Auth & Remembered Gmail Accounts */}
            <div className="my-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <div className="h-px flex-1 bg-white/10"></div>
              <span>OR CONTINUE WITH GOOGLE</span>
              <div className="h-px flex-1 bg-white/10"></div>
            </div>

            {savedGmails.length > 0 && (
              <div className="mb-2.5 space-y-1.5">
                {savedGmails.map((acct) => (
                  <div
                    key={acct.email}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/20 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleQuickSavedGmailLogin(acct)}
                      disabled={googleBusy}
                      className="flex-1 flex items-center gap-2.5 text-left min-w-0"
                    >
                      <div className="w-7 h-7 rounded-full bg-white text-[#5267F2] font-bold text-xs flex items-center justify-center flex-shrink-0 overflow-hidden">
                        {acct.avatar ? (
                          <img src={acct.avatar} alt={acct.name} className="w-full h-full object-cover" />
                        ) : (
                          String(acct.name || acct.email || 'G')[0].toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">Continue as {acct.name}</p>
                        <p className="text-[10px] text-blue-200/85 truncate">{acct.email}</p>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <GoogleLogo className="w-3.5 h-3.5" />
                      <button
                        type="button"
                        onClick={() => removeSavedGmail(acct.email)}
                        className="p-1 text-slate-300/70 hover:text-rose-300 transition-colors"
                        title="Remove saved Gmail"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignInClick}
              disabled={googleBusy}
              className="w-full py-2.5 px-4 rounded-xl bg-white/95 hover:bg-white text-[#1D2433] font-bold text-xs sm:text-sm shadow-md flex items-center justify-center gap-2.5 transition-all disabled:opacity-60"
            >
              <GoogleLogo className="w-4 h-4" />
              <span>
                {googleBusy
                  ? 'Connecting Google...'
                  : savedGmails.length > 0
                  ? 'Sign in with another Gmail'
                  : 'Continue with Google (Gmail)'}
              </span>
            </button>

            {/* Footer Controls */}
            <div className="mt-4 pt-3.5 border-t border-white/10 flex items-center justify-between text-[11px] font-medium text-slate-300/85">
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="hover:text-white hover:underline transition-colors"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(m => (m === 'login' ? 'register' : 'login'));
                  setErrorMsg('');
                }}
                className="text-blue-200 hover:text-white font-semibold hover:underline"
              >
                {mode === 'login' ? 'Create account' : 'Back to sign in'}
              </button>
            </div>

            <div className="mt-4 text-center text-[10px] text-slate-400 flex items-center justify-center gap-1.5">
              <Lock className="w-3 h-3" />
              <span>Encrypted session portal access.</span>
            </div>
          </div>
        </div>

        <div className="text-center text-[11px] text-slate-400/70">
          Student Performance Portal
        </div>
      </div>

      {/* Google Sign-In / OAuth Setup Modal */}
      {showGoogleModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGoogleModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 text-white border border-white/20 shadow-2xl space-y-4"
            style={{
              background: 'linear-gradient(160deg, rgba(22, 34, 58, 0.96) 0%, rgba(12, 20, 36, 0.98) 100%)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                  <GoogleLogo className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Google Gmail Sign-In</h3>
                  <p className="text-[11px] text-slate-300/80">
                    {googleCfg.configured ? 'Live Google OAuth Active' : 'Sign in with your Gmail or configure OAuth'}
                  </p>
                </div>
              </div>
              <button onClick={() => setShowGoogleModal(false)} className="p-1 text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-bold">
              <button
                type="button"
                onClick={() => setGoogleModalTab('sandbox')}
                className={`py-2 rounded-lg transition-colors ${
                  googleModalTab === 'sandbox' ? 'bg-[#5267F2] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Gmail Sign-In
              </button>
              <button
                type="button"
                onClick={() => setGoogleModalTab('setup')}
                className={`py-2 rounded-lg transition-colors ${
                  googleModalTab === 'setup' ? 'bg-[#5267F2] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                OAuth Client ID
              </button>
            </div>

            {googleModalTab === 'sandbox' ? (
              <div className="space-y-3 text-xs">
                {otpModalError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-300 flex-shrink-0" />
                    <span>{otpModalError}</span>
                  </div>
                )}

                {otpChallengeToken ? (
                  <form onSubmit={handleVerifyGmailOtp} autoComplete="off" className="space-y-3">
                    <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-100 text-[11px] leading-relaxed">
                      {otpNotice || `A 6-digit verification code was sent to ${otpMaskedEmail}. Check your Gmail inbox and enter it below.`}
                    </div>

                    <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2.5">
                      <label className="block text-[10px] font-semibold text-slate-300/80 mb-1">
                        6-Digit Gmail Verification OTP ({otpMaskedEmail})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        autoComplete="one-time-code"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Enter 6-digit OTP from Gmail"
                        className="w-full bg-transparent text-base font-bold tracking-[0.35em] text-white placeholder-slate-400/40 placeholder:tracking-normal placeholder:text-xs placeholder:font-normal focus:outline-none py-0.5 text-center"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={googleBusy || otpInput.length !== 6}
                      className="w-full py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      <GoogleLogo className="w-4 h-4" />
                      <span>{googleBusy ? 'Verifying OTP...' : 'Verify OTP & Sign In'}</span>
                    </button>

                    <div className="flex items-center justify-between text-[11px] text-slate-300/85 pt-1">
                      <button
                        type="button"
                        onClick={() => resetOtpFlow()}
                        className="hover:text-white hover:underline"
                      >
                        Use another Gmail
                      </button>
                      <button
                        type="button"
                        disabled={googleBusy}
                        onClick={() => startGmailOtpChallenge(sandboxEmail, sandboxName)}
                        className="text-blue-200 hover:text-white font-semibold hover:underline disabled:opacity-50"
                      >
                        Resend OTP
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {savedGmails.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-200/80">
                          Signed-in Gmail Accounts (OTP Verified)
                        </p>
                        {savedGmails.map((acct) => (
                          <button
                            key={acct.email}
                            type="button"
                            onClick={() => handleQuickSavedGmailLogin(acct)}
                            disabled={googleBusy}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-left transition-colors"
                          >
                            <span className="truncate">
                              <strong className="text-white">{acct.name}</strong>{' '}
                              <span className="text-slate-300">({acct.email})</span>
                            </span>
                            <GoogleLogo className="w-3.5 h-3.5 flex-shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}

                    <form onSubmit={handleSandboxGoogleSubmit} className="space-y-3">
                      <p className="text-[11px] text-slate-300/90 leading-relaxed">
                        Enter your Gmail address to receive a one-time 6-digit verification code in your inbox:
                      </p>
                      <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2">
                        <label className="block text-[10px] font-semibold text-slate-300/80">Display Name</label>
                        <input
                          type="text"
                          required
                          value={sandboxName}
                          onChange={(e) => setSandboxName(e.target.value)}
                          placeholder="Enter your name"
                          className="w-full bg-transparent text-sm text-white placeholder-slate-400/50 focus:outline-none py-0.5"
                        />
                      </div>
                      <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2">
                        <label className="block text-[10px] font-semibold text-slate-300/80">Google Gmail Address</label>
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          <input
                            type="email"
                            required
                            value={sandboxEmail}
                            onChange={(e) => setSandboxEmail(e.target.value)}
                            placeholder="yourname@gmail.com"
                            className="w-full bg-transparent text-sm text-white placeholder-slate-400/50 focus:outline-none py-0.5"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={googleBusy}
                        className="w-full py-2.5 rounded-xl bg-white text-[#1D2433] font-bold hover:bg-slate-100 flex items-center justify-center gap-2"
                      >
                        <GoogleLogo className="w-4 h-4" />
                        <span>{googleBusy ? 'Sending Gmail OTP...' : 'Send Verification OTP'}</span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            ) : (
              <form onSubmit={handleSaveClientId} className="space-y-3 text-xs">
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  Admin-only setting: Paste your Google Cloud Web OAuth Client ID (with Authorized JavaScript origin{' '}
                  <code className="text-blue-200">{typeof window !== 'undefined' ? window.location.origin : 'https://studentprediction-chi.vercel.app'}</code>) — sign in as <strong>admin</strong> first to update globally:
                </p>
                <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2">
                  <label className="block text-[10px] font-semibold text-slate-300/80">Google OAuth Client ID</label>
                  <input
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="1234567890-abc.apps.googleusercontent.com"
                    className="w-full bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none py-0.5"
                  />
                </div>
                {googleStatusMsg && (
                  <p className="text-[11px] text-emerald-300 font-medium">{googleStatusMsg}</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] font-bold"
                  >
                    Save Client ID
                  </button>
                  {googleCfg.configured && (
                    <button
                      type="button"
                      onClick={() => {
                        setClientIdInput('');
                        saveGoogleAuthConfig('').then(() => {
                          setGoogleCfg({ configured: false, clientId: null });
                          setGoogleStatusMsg('Cleared Google Client ID.');
                        });
                      }}
                      className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 font-bold"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Account Recovery / Demo Helper Modal */}
      {showForgotModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowForgotModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-6 text-white border border-white/20 shadow-2xl space-y-3"
            style={{
              background: 'linear-gradient(160deg, rgba(24, 36, 62, 0.94) 0%, rgba(14, 22, 40, 0.97) 100%)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Account Access</h3>
              <button onClick={() => setShowForgotModal(false)} className="p-1 text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              You can sign in immediately using the dummy account (<strong>demo_user</strong> / <strong>Demo@1234</strong>), use <strong>Continue with Google</strong>, or register a new account.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowForgotModal(false);
                  handleFillDemo();
                }}
                className="flex-1 py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-xs font-bold flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Fill Demo Login
              </button>
              <button
                onClick={() => {
                  setShowForgotModal(false);
                  setMode('register');
                }}
                className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
              >
                Create Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

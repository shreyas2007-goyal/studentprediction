import React, { useState, useEffect } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  UserPlus,
  Mail,
  Smartphone,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  X
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import {
  loginAccount,
  registerAccount,
  getAuthProviders,
  loginWithGoogleToken,
  requestGoogleOtp,
  verifyGoogleOtp,
  requestEmailOtp,
  verifyEmailOtp,
  requestPhoneOtp,
  verifyPhoneOtp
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
  // Primary login method tab: 'email_otp' | 'phone_otp' | 'password'
  const [authTab, setAuthTab] = useState('email_otp');
  const [passwordMode, setPasswordMode] = useState('login'); // 'login' | 'register'

  // Providers status from /api/auth/providers
  const [providers, setProviders] = useState({
    emailOtpConfigured: true,
    googleOAuthConfigured: false,
    googleClientId: null,
    phoneOtpConfigured: false
  });

  // Email OTP state (inline card flow)
  const [emailInput, setEmailInput] = useState('');
  const [emailName, setEmailName] = useState('');
  const [emailChallenge, setEmailChallenge] = useState('');
  const [emailMasked, setEmailMasked] = useState('');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailNotice, setEmailNotice] = useState('');

  // Phone OTP state (inline card flow)
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneName, setPhoneName] = useState('');
  const [phoneChallenge, setPhoneChallenge] = useState('');
  const [phoneMasked, setPhoneMasked] = useState('');
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [phoneNotice, setPhoneNotice] = useState('');

  // Password login/register state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');

  // Google Sign-In + Gmail 2-step OTP modal state
  const [savedGmails, setSavedGmails] = useState(() => loadSavedGmails());
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [gmailAddress, setGmailAddress] = useState('');
  const [gmailName, setGmailName] = useState('');
  const [googleChallenge, setGoogleChallenge] = useState('');
  const [googleMaskedEmail, setGoogleMaskedEmail] = useState('');
  const [googleOtpCode, setGoogleOtpCode] = useState('');
  const [googleNotice, setGoogleNotice] = useState('');
  const [googleModalError, setGoogleModalError] = useState('');

  // Feedback
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    getAuthProviders()
      .then((res) => {
        if (res?.success) {
          setProviders({
            emailOtpConfigured: Boolean(res.emailOtpConfigured),
            googleOAuthConfigured: Boolean(res.googleOAuthConfigured),
            googleClientId: res.googleClientId || null,
            phoneOtpConfigured: Boolean(res.phoneOtpConfigured)
          });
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
    if (res?.success && res?.user) {
      if (res.user.authProvider === 'google' || res.user.email?.toLowerCase().endsWith('@gmail.com')) {
        rememberGmailAccount(res.user);
      }
      // Session JWT is held strictly in an HttpOnly SameSite=Lax cookie (never stored in localStorage)
      try {
        localStorage.removeItem('campus_token');
        localStorage.setItem('campus_user', JSON.stringify(res.user));
      } catch {
        // ignore storage failure
      }
      onLoginSuccess(res.user, res.token || null);
    }
  };

  const switchTab = (tab) => {
    setAuthTab(tab);
    setErrorMsg('');
  };

  // ---------------- Email OTP Handlers ----------------
  const resetEmailOtp = () => {
    setEmailChallenge('');
    setEmailMasked('');
    setEmailOtpCode('');
    setEmailNotice('');
    setErrorMsg('');
  };

  const handleSendEmailOtp = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await requestEmailOtp({
        email: emailInput.trim(),
        name: emailName.trim() || undefined
      });
      if (res?.challenge_token) {
        setEmailChallenge(res.challenge_token);
        setEmailMasked(res.masked_email || emailInput.trim());
        setEmailOtpCode('');
        setEmailNotice(res.message || 'Verification code sent to your email inbox.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Failed to send verification OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await verifyEmailOtp({
        challenge_token: emailChallenge,
        otp: emailOtpCode.trim()
      });
      persistSession(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  // ---------------- Phone SMS OTP Handlers ----------------
  const resetPhoneOtp = () => {
    setPhoneChallenge('');
    setPhoneMasked('');
    setPhoneOtpCode('');
    setPhoneNotice('');
    setErrorMsg('');
  };

  const handleSendPhoneOtp = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await requestPhoneOtp({
        phone: phoneInput.trim(),
        name: phoneName.trim() || undefined
      });
      if (res?.challenge_token) {
        setPhoneChallenge(res.challenge_token);
        setPhoneMasked(res.masked_phone || phoneInput.trim());
        setPhoneOtpCode('');
        setPhoneNotice(res.message || 'SMS verification code sent to your phone.');
      }
    } catch (err) {
      setErrorMsg(
        err.response?.data?.error ||
          err.message ||
          'Phone SMS verification could not be started.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await verifyPhoneOtp({
        challenge_token: phoneChallenge,
        otp: phoneOtpCode.trim()
      });
      persistSession(res);
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Invalid SMS verification code.');
    } finally {
      setBusy(false);
    }
  };

  // ---------------- Password Login / Register ----------------
  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      if (passwordMode === 'login') {
        const res = await loginAccount({ identifier: identifier.trim(), password });
        persistSession(res);
      } else {
        const res = await registerAccount({
          user_id: identifier.trim(),
          email: regEmail.trim(),
          name: regName.trim(),
          password,
          department: 'Analytics'
        });
        persistSession(res);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || err.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  // ---------------- Google Sign-In (+ Gmail OTP) ----------------
  const resetGoogleOtp = () => {
    setGoogleChallenge('');
    setGoogleMaskedEmail('');
    setGoogleOtpCode('');
    setGoogleNotice('');
    setGoogleModalError('');
  };

  const triggerLiveGoogleOAuth = async (loginHint = null) => {
    setErrorMsg('');
    setGoogleModalError('');
    setGoogleBusy(true);
    try {
      const g = await loadGoogleGsiScript();
      if (!g?.accounts?.oauth2) {
        throw new Error('Google Identity SDK unavailable.');
      }
      const tokenClient = g.accounts.oauth2.initTokenClient({
        client_id: providers.googleClientId,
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
              setGoogleChallenge(otpRes.challenge_token);
              setGoogleMaskedEmail(otpRes.masked_email || 'your Gmail');
              setGoogleOtpCode('');
              setGoogleNotice(otpRes.message || 'Verification code sent to your Gmail inbox.');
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

  const startGmailOtpChallenge = async (emailVal, nameVal) => {
    setErrorMsg('');
    setGoogleModalError('');
    setGoogleNotice('');
    setGoogleBusy(true);
    try {
      const res = await requestGoogleOtp({
        email: emailVal,
        name: nameVal
      });
      if (res?.challenge_token) {
        setGmailAddress(emailVal);
        setGmailName(nameVal || '');
        setGoogleChallenge(res.challenge_token);
        setGoogleMaskedEmail(res.masked_email || emailVal);
        setGoogleOtpCode('');
        setGoogleNotice(res.message || 'Verification code sent to your Gmail inbox.');
        setShowGoogleModal(true);
      }
    } catch (err) {
      setGoogleModalError(err.response?.data?.error || err.message || 'Could not send Gmail OTP.');
      setShowGoogleModal(true);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleGoogleSignInClick = async () => {
    setErrorMsg('');
    resetGoogleOtp();
    if (providers.googleOAuthConfigured && providers.googleClientId) {
      await triggerLiveGoogleOAuth();
      return;
    }
    setShowGoogleModal(true);
  };

  const handleQuickSavedGmailLogin = async (acct) => {
    setErrorMsg('');
    if (providers.googleOAuthConfigured && providers.googleClientId) {
      await triggerLiveGoogleOAuth(acct.email);
      return;
    }
    await startGmailOtpChallenge(acct.email, acct.name);
  };

  const handleGoogleOtpSubmit = async (e) => {
    e.preventDefault();
    setGoogleModalError('');
    setErrorMsg('');
    setGoogleBusy(true);
    try {
      const res = await verifyGoogleOtp({
        challenge_token: googleChallenge,
        otp: googleOtpCode.trim()
      });
      resetGoogleOtp();
      setShowGoogleModal(false);
      persistSession(res);
    } catch (err) {
      setGoogleModalError(err.response?.data?.error || err.message || 'Invalid verification code.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative flex flex-col justify-between bg-gradient-to-br from-[#090e1a] via-[#111c36] to-[#0b1325] overflow-hidden select-none">
      {/* Abstract Ambient Frosted Glass Orbs */}
      <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-[#5267F2]/30 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-120px] right-[-80px] w-[520px] h-[520px] rounded-full bg-[#8574F7]/30 blur-[130px] pointer-events-none"></div>
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full bg-[#38BDF8]/15 blur-[110px] pointer-events-none"></div>

      <div className="relative z-10 max-w-[1280px] w-full mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-4 flex-1 flex flex-col justify-between">
        {/* Top Brand Header Only — No navigation outside Login */}
        <div className="flex items-center justify-between">
          <div className="backdrop-blur-xl bg-white/[0.07] border border-white/15 rounded-xl px-3.5 py-1.5 shadow-lg">
            <BrandLogo size="md" variant="dark" showSubtitle />
          </div>
          <div className="hidden sm:inline-flex items-center gap-1.5 backdrop-blur-xl bg-white/[0.06] border border-white/15 rounded-xl px-3.5 py-1.5 text-[11px] font-semibold text-slate-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            <span>Sign In Required</span>
          </div>
        </div>

        {/* Centered Frosted Glass Login Card */}
        <div className="flex-1 flex items-center justify-center py-3 sm:py-4">
          <div
            className="w-full max-w-[405px] rounded-2xl p-5 sm:p-6 text-white shadow-2xl border border-white/20"
            style={{
              background: 'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.04) 100%)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)'
            }}
          >
            <div className="flex items-center justify-between mb-2.5 pb-2.5 border-b border-white/10">
              <BrandLogo size="md" variant="dark" showSubtitle />
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[9px] font-bold uppercase tracking-widest text-slate-200">
                <Lock className="w-2.5 h-2.5 text-blue-300" />
                Portal
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">Welcome back</h1>
            <p className="text-[11px] sm:text-xs text-slate-300/80 mt-0.5 mb-3">
              Sign in with Email OTP, Google, Mobile OTP, or password.
            </p>

            {/* Sign-In Method Switcher */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-white/[0.06] border border-white/10 text-[11px] font-bold mb-4">
              <button
                type="button"
                onClick={() => switchTab('email_otp')}
                className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  authTab === 'email_otp'
                    ? 'bg-[#5267F2] text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email OTP</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('phone_otp')}
                className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  authTab === 'phone_otp'
                    ? 'bg-[#5267F2] text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Phone OTP</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('password')}
                className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  authTab === 'password'
                    ? 'bg-[#5267F2] text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Password</span>
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 px-3 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* TAB 1: EMAIL OTP */}
            {authTab === 'email_otp' && (
              emailChallenge ? (
                <form onSubmit={handleVerifyEmailOtp} autoComplete="off" className="space-y-3.5">
                  <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-100 text-xs leading-relaxed">
                    {emailNotice || `We sent a 6-digit verification code to ${emailMasked}. Check your email inbox.`}
                  </div>

                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2.5 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80 mb-1">
                      Enter 6-Digit Email OTP ({emailMasked})
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      autoComplete="one-time-code"
                      value={emailOtpCode}
                      onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit code from inbox"
                      className="w-full bg-transparent text-base font-bold tracking-[0.35em] text-white placeholder-slate-400/50 placeholder:tracking-normal placeholder:text-xs placeholder:font-normal focus:outline-none py-0.5 text-center"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || emailOtpCode.length !== 6}
                    className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{busy ? 'Verifying OTP...' : 'Verify OTP & Sign In'}</span>
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-300/85 pt-0.5">
                    <button
                      type="button"
                      onClick={resetEmailOtp}
                      className="inline-flex items-center gap-1 hover:text-white hover:underline"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Change email
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSendEmailOtp()}
                      className="inline-flex items-center gap-1 text-blue-200 hover:text-white font-semibold hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Resend OTP
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSendEmailOtp} autoComplete="off" className="space-y-3.5">
                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">Email Address</label>
                    <div className="flex items-center gap-2.5 py-0.5">
                      <Mail className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                      <input
                        type="email"
                        required
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">
                      Full Name <span className="text-slate-400">(optional)</span>
                    </label>
                    <div className="flex items-center gap-2.5 py-0.5">
                      <User className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                      <input
                        type="text"
                        value={emailName}
                        onChange={(e) => setEmailName(e.target.value)}
                        placeholder="Your name for the portal"
                        className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)' }}
                  >
                    <Mail className="w-4 h-4" />
                    <span>{busy ? 'Sending OTP to Mail...' : 'Send OTP to Email'}</span>
                  </button>
                </form>
              )
            )}

            {/* TAB 2: PHONE NUMBER SMS OTP */}
            {authTab === 'phone_otp' && (
              phoneChallenge ? (
                <form onSubmit={handleVerifyPhoneOtp} autoComplete="off" className="space-y-3.5">
                  <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-100 text-xs leading-relaxed">
                    {phoneNotice || `We sent a 6-digit SMS verification code to ${phoneMasked}.`}
                  </div>

                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2.5 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80 mb-1">
                      Enter 6-Digit SMS OTP ({phoneMasked})
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      autoComplete="one-time-code"
                      value={phoneOtpCode}
                      onChange={(e) => setPhoneOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit SMS code"
                      className="w-full bg-transparent text-base font-bold tracking-[0.35em] text-white placeholder-slate-400/50 placeholder:tracking-normal placeholder:text-xs placeholder:font-normal focus:outline-none py-0.5 text-center"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || phoneOtpCode.length !== 6}
                    className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{busy ? 'Verifying SMS OTP...' : 'Verify SMS & Sign In'}</span>
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-slate-300/85 pt-0.5">
                    <button
                      type="button"
                      onClick={resetPhoneOtp}
                      className="inline-flex items-center gap-1 hover:text-white hover:underline"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      Change number
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSendPhoneOtp()}
                      className="inline-flex items-center gap-1 text-blue-200 hover:text-white font-semibold hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Resend SMS
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSendPhoneOtp} autoComplete="off" className="space-y-3.5">
                  {!providers.phoneOtpConfigured && (
                    <div className="px-3 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-100 text-[11px] leading-relaxed">
                      SMS gateway needs Twilio env vars (<code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code>,{' '}
                      <code>TWILIO_FROM_NUMBER</code> or <code>TWILIO_VERIFY_SERVICE_SID</code>) on the server to send live text messages.
                    </div>
                  )}

                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">
                      Phone Number (with country code)
                    </label>
                    <div className="flex items-center gap-2.5 py-0.5">
                      <Smartphone className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="+91 9876543210"
                        className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0c1425]/60 border border-white/15 focus-within:border-[#6B7DF8] px-3.5 py-2 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">
                      Full Name <span className="text-slate-400">(optional)</span>
                    </label>
                    <div className="flex items-center gap-2.5 py-0.5">
                      <User className="w-4 h-4 text-slate-300/75 flex-shrink-0" />
                      <input
                        type="text"
                        value={phoneName}
                        onChange={(e) => setPhoneName(e.target.value)}
                        placeholder="Your name for the portal"
                        className="w-full bg-transparent text-sm text-white placeholder-slate-400/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60"
                    style={{ background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)' }}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>{busy ? 'Sending SMS OTP...' : 'Send SMS OTP'}</span>
                  </button>
                </form>
              )
            )}

            {/* TAB 3: PASSWORD SIGN IN / REGISTER */}
            {authTab === 'password' && (
              <form onSubmit={handlePasswordSubmit} autoComplete="off" className="space-y-3">
                {passwordMode === 'register' && (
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
                      placeholder={passwordMode === 'register' ? 'Min 6 characters' : 'Enter password'}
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

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/50 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60 mt-1"
                  style={{ background: 'linear-gradient(90deg, #3B82F6 0%, #5267F2 55%, #7C5CF6 100%)' }}
                >
                  {passwordMode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  <span>
                    {busy
                      ? 'Authenticating...'
                      : passwordMode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                  </span>
                </button>

                <div className="flex justify-end pt-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordMode(m => (m === 'login' ? 'register' : 'login'));
                      setErrorMsg('');
                    }}
                    className="text-blue-200 hover:text-white font-semibold hover:underline"
                  >
                    {passwordMode === 'login' ? 'Create new password account' : 'Back to password sign in'}
                  </button>
                </div>
              </form>
            )}

            {/* Divider + Google Sign-In */}
            <div className="my-4 flex items-center gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <div className="h-px flex-1 bg-white/10"></div>
              <span>OR SIGN IN WITH GOOGLE</span>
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
                  ? 'Sign in with another Google account'
                  : 'Continue with Google'}
              </span>
            </button>

            <div className="mt-4 text-center text-[10px] text-slate-400 flex items-center justify-center gap-1.5 leading-relaxed">
              <Lock className="w-3 h-3 flex-shrink-0" />
              <span>Encrypted portal. IP, approximate region, device/browser info &amp; sign-in activity are logged for security auditing.</span>
            </div>
          </div>
        </div>

        <div className="text-center text-[11px] text-slate-400/70">
          Student Performance Portal
        </div>
      </div>

      {/* Google Gmail 2-Step OTP Verification Modal */}
      {showGoogleModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGoogleModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 text-white border border-white/20 shadow-2xl space-y-4"
            style={{
              background: 'linear-gradient(160deg, rgba(22, 34, 58, 0.97) 0%, rgba(12, 20, 36, 0.99) 100%)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white flex items-center justify-center">
                  <GoogleLogo className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Sign in with Google</h3>
                  <p className="text-[11px] text-slate-300/80">
                    2-step Gmail verification code required
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                className="p-1 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {googleModalError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-rose-300 flex-shrink-0" />
                <span>{googleModalError}</span>
              </div>
            )}

            {googleChallenge ? (
              <form onSubmit={handleGoogleOtpSubmit} autoComplete="off" className="space-y-3">
                <div className="px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-100 text-[11px] leading-relaxed">
                  {googleNotice || `A 6-digit verification code was sent to ${googleMaskedEmail}. Check your Gmail inbox and enter it below.`}
                </div>

                <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2.5">
                  <label className="block text-[10px] font-semibold text-slate-300/80 mb-1">
                    6-Digit Gmail Verification OTP ({googleMaskedEmail})
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoComplete="one-time-code"
                    value={googleOtpCode}
                    onChange={(e) => setGoogleOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP from Gmail"
                    className="w-full bg-transparent text-base font-bold tracking-[0.35em] text-white placeholder-slate-400/40 placeholder:tracking-normal placeholder:text-xs placeholder:font-normal focus:outline-none py-0.5 text-center"
                  />
                </div>

                <button
                  type="submit"
                  disabled={googleBusy || googleOtpCode.length !== 6}
                  className="w-full py-2.5 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-white font-bold disabled:opacity-60 flex items-center justify-center gap-2 text-xs"
                >
                  <GoogleLogo className="w-4 h-4" />
                  <span>{googleBusy ? 'Verifying OTP...' : 'Verify OTP & Sign In'}</span>
                </button>

                <div className="flex items-center justify-between text-[11px] text-slate-300/85 pt-1">
                  <button
                    type="button"
                    onClick={resetGoogleOtp}
                    className="hover:text-white hover:underline"
                  >
                    Use another Gmail
                  </button>
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => startGmailOtpChallenge(gmailAddress, gmailName)}
                    className="text-blue-200 hover:text-white font-semibold hover:underline disabled:opacity-50"
                  >
                    Resend OTP
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  startGmailOtpChallenge(gmailAddress.trim(), gmailName.trim());
                }}
                className="space-y-3 text-xs"
              >
                <p className="text-[11px] text-slate-300/90 leading-relaxed">
                  Enter your Google Gmail address to receive a one-time 6-digit verification code in your inbox:
                </p>
                <div className="rounded-xl bg-[#0c1425]/70 border border-white/15 px-3.5 py-2">
                  <label className="block text-[10px] font-semibold text-slate-300/80">Display Name</label>
                  <input
                    type="text"
                    required
                    value={gmailName}
                    onChange={(e) => setGmailName(e.target.value)}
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
                      value={gmailAddress}
                      onChange={(e) => setGmailAddress(e.target.value)}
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
            )}
          </div>
        </div>
      )}
      <footer className="fixed bottom-0 inset-x-0 z-20 py-2 text-center select-none pointer-events-none bg-gradient-to-t from-[#090e1a]/75 to-transparent">
        <p className="text-xs italic tracking-wide text-slate-300/65 font-medium">
          Made with ❤️ by Shreyas Goyal
        </p>
      </footer>
    </div>
  );
}

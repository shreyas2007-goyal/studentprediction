import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  RotateCw,
  ShieldCheck,
  LogIn,
  GraduationCap,
  Smartphone,
  X,
  AlertCircle,
  CheckCircle2,
  UserPlus
} from 'lucide-react';
import {
  getCaptchaChallenge,
  loginAccount,
  registerAccount,
  googleSsoLogin
} from '../services/api';

/**
 * Draws the stylized CAPTCHA canvas matching the dark translucent wave-and-bokeh design.
 */
function CaptchaCanvas({ code }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !code) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // Subtle dark slate translucent gradient backdrop
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(20, 34, 56, 0.92)');
    grad.addColorStop(1, 'rgba(32, 48, 74, 0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft ambient colored bokeh circles like template
    const bubbles = [
      { x: 46, y: 30, r: 16, c: 'rgba(59, 130, 246, 0.25)' },
      { x: 112, y: 20, r: 19, c: 'rgba(99, 102, 241, 0.22)' },
      { x: 175, y: 34, r: 17, c: 'rgba(234, 88, 12, 0.22)' },
      { x: 210, y: 18, r: 12, c: 'rgba(14, 165, 233, 0.24)' }
    ];
    bubbles.forEach(b => {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.c;
      ctx.fill();
    });

    // Crossing light curve lines
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(10, 14 + i * 14);
      ctx.bezierCurveTo(w * 0.35, 6 + (i % 2) * 32, w * 0.65, h - 6 - i * 10, w - 10, 12 + i * 12);
      ctx.strokeStyle = i === 1 ? 'rgba(255, 255, 255, 0.45)' : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = i === 1 ? 1.6 : 1;
      ctx.stroke();
    }

    // Crisp skewed italicized characters
    const chars = code.split('');
    const startX = 44;
    const stepX = 34;
    chars.forEach((ch, idx) => {
      ctx.save();
      const x = startX + idx * stepX;
      const y = 34 + (idx % 2 === 0 ? -2 : 4);
      const angle = (idx % 2 === 0 ? -0.14 : 0.14);
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.font = 'italic bold 24px "Plus Jakarta Sans", monospace';
      ctx.fillStyle = '#F8FAFC';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 4;
      ctx.fillText(ch, -8, 6);
      ctx.restore();
    });
  }, [code]);

  return <canvas ref={canvasRef} width={240} height={54} className="w-[215px] h-[48px] block select-none" />;
}

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [identifier, setIdentifier] = useState('258269');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDept, setRegDept] = useState('B.Tech - Computer Science');

  // Server-signed CAPTCHA
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');

  // Status & Modals
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [modalType, setModalType] = useState(null); // null | 'forgot' | 'google' | 'mobile'
  const [googleEmail, setGoogleEmail] = useState('faculty@amrapali.ac.in');

  const fetchCaptcha = async () => {
    try {
      const res = await getCaptchaChallenge();
      if (res?.success) {
        setCaptchaCode(res.code);
        setCaptchaToken(res.captchaToken);
        setCaptchaInput('');
      }
    } catch (e) {
      console.error('Failed to load verification code:', e);
    }
  };

  useEffect(() => {
    fetchCaptcha();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await loginAccount({
          identifier,
          password,
          captchaInput,
          captchaToken
        });
        if (res?.success) {
          localStorage.setItem('campus_token', res.token);
          localStorage.setItem('campus_user', JSON.stringify(res.user));
          onLoginSuccess(res.user, res.token);
        }
      } else {
        const res = await registerAccount({
          user_id: identifier,
          email: regEmail,
          name: regName,
          password,
          department: regDept
        });
        if (res?.success) {
          localStorage.setItem('campus_token', res.token);
          localStorage.setItem('campus_user', JSON.stringify(res.user));
          onLoginSuccess(res.user, res.token);
        }
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Authentication failed.';
      setErrorMsg(msg);
      if (mode === 'login') fetchCaptcha();
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await googleSsoLogin(googleEmail);
      if (res?.success) {
        localStorage.setItem('campus_token', res.token);
        localStorage.setItem('campus_user', JSON.stringify(res.user));
        onLoginSuccess(res.user, res.token);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.error || 'Google SSO sign-in failed.');
    } finally {
      setLoading(false);
      setModalType(null);
    }
  };

  const fillDemoCredentials = (idVal, passVal) => {
    setIdentifier(idVal);
    setPassword(passVal);
    setModalType(null);
    setInfoMsg('Credentials filled. Enter the security code shown above to sign in.');
  };

  return (
    <div
      className="min-h-screen w-full relative flex flex-col justify-between bg-cover bg-center overflow-x-hidden select-none"
      style={{ backgroundImage: "url('/campus-bg.jpg')" }}
    >
      {/* Subtle Ambient Vignette for Crisp Frosted Glass Contrast */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'linear-gradient(105deg, rgba(15, 23, 42, 0.22) 0%, rgba(15, 23, 42, 0.32) 55%, rgba(11, 20, 38, 0.62) 100%)'
        }}
      />

      {/* TOP BAR + MAIN AUTH STAGE */}
      <div className="relative z-10 max-w-[1360px] w-full mx-auto px-5 sm:px-8 pt-6 pb-8 flex-1 flex flex-col justify-between">
        {/* Top-Left University Brand Crest + Glass Portal Pill (Matches Template) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Crisp White University Emblem Card */}
          <div className="bg-white/95 backdrop-blur-md rounded-xl px-3.5 py-2 shadow-lg flex items-center gap-2.5 border border-white">
            <div className="w-8 h-8 rounded-full border-2 border-[#8B1E24] bg-[#FDF6EC] flex items-center justify-center text-[#8B1E24] font-black text-xs">
              AU
            </div>
            <div className="leading-none">
              <p className="text-[11px] font-extrabold tracking-wider text-[#8B1E24]">AMRAPALI</p>
              <p className="text-[10px] font-bold tracking-widest text-[#334155]">UNIVERSITY</p>
            </div>
          </div>

          {/* Frosted Glass Portal Pill */}
          <div className="backdrop-blur-md bg-[#182942]/65 border border-white/20 rounded-xl px-4 py-2 shadow-lg text-white">
            <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-200/85">
              <GraduationCap className="w-3 h-3 text-blue-300" />
              ANALYTICS PORTAL
            </div>
            <p className="text-xs font-bold text-white mt-0.5">Amrapali University</p>
          </div>
        </div>

        {/* Center/Right Auth Stage */}
        <div className="flex-1 flex items-center justify-center lg:justify-end py-6">
          {/* FROSTED DARK GLASS CARD (Exact Template Geometry & Proportions) */}
          <div
            className="w-full max-w-[390px] rounded-2xl p-6 sm:p-7 text-white shadow-2xl border border-white/20"
            style={{
              background: 'linear-gradient(155deg, rgba(38, 56, 86, 0.68) 0%, rgba(20, 32, 54, 0.78) 100%)',
              backdropFilter: 'blur(22px)',
              WebkitBackdropFilter: 'blur(22px)'
            }}
          >
            {/* Card Header */}
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-300/85 mb-1">
              <Lock className="w-3 h-3 text-slate-300" />
              YOUR CAMPUS ACCOUNT
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Welcome back' : 'Create account'}
            </h1>
            <p className="text-xs text-slate-300/85 mt-0.5 mb-5">
              {mode === 'login'
                ? 'Sign in to Analytics Portal to continue.'
                : 'Register your campus credentials to continue.'}
            </p>

            {/* Feedback Messages */}
            {errorMsg && (
              <div className="mb-3.5 px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-300 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="mb-3.5 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 flex-shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {/* Optional Registration Fields */}
              {mode === 'register' && (
                <>
                  <div className="rounded-xl bg-[#0e1b30]/55 border border-white/15 focus-within:border-indigo-400 px-3.5 py-1.5 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">Full Name*</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Student or Faculty Name"
                      className="w-full bg-transparent text-sm text-white placeholder-slate-400/70 focus:outline-none py-0.5"
                    />
                  </div>
                  <div className="rounded-xl bg-[#0e1b30]/55 border border-white/15 focus-within:border-indigo-400 px-3.5 py-1.5 transition-colors">
                    <label className="block text-[10px] font-semibold text-slate-300/80">Campus Email*</label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@amrapali.ac.in"
                      className="w-full bg-transparent text-sm text-white placeholder-slate-400/70 focus:outline-none py-0.5"
                    />
                  </div>
                </>
              )}

              {/* User ID / Email Input */}
              <div className="rounded-xl bg-[#0e1b30]/55 border border-white/15 focus-within:border-indigo-400 px-3.5 py-1.5 transition-colors">
                <label className="block text-[10px] font-semibold text-slate-300/80">User ID / Email*</label>
                <div className="flex items-center gap-2.5 py-0.5">
                  <User className="w-4 h-4 text-slate-300/80 flex-shrink-0" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="258269"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400/70 focus:outline-none"
                  />
                </div>
              </div>

              {/* Password Input with Visibility Toggle */}
              <div className="rounded-xl bg-[#0e1b30]/55 border border-white/15 focus-within:border-indigo-400 px-3.5 py-1.5 transition-colors">
                <label className="block text-[10px] font-semibold text-slate-300/80">Password*</label>
                <div className="flex items-center gap-2.5 py-0.5">
                  <Lock className="w-4 h-4 text-slate-300/80 flex-shrink-0" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-transparent text-sm text-white placeholder-slate-400/70 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="text-slate-300/80 hover:text-white transition-colors"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* CAPTCHA Box + Input (Shown in Login Mode matching template) */}
              {mode === 'login' && (
                <>
                  <div className="rounded-xl bg-[#101e34]/85 border border-white/15 h-[54px] px-3 flex items-center justify-between overflow-hidden">
                    <CaptchaCanvas code={captchaCode} />
                    <button
                      type="button"
                      onClick={fetchCaptcha}
                      className="p-2 rounded-lg text-slate-200 hover:bg-white/10 transition-colors"
                      title="Refresh security code"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="rounded-xl bg-[#0e1b30]/55 border border-white/15 focus-within:border-indigo-400 px-3.5 py-2.5 transition-colors">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-slate-300/80 flex-shrink-0" />
                      <input
                        type="text"
                        required
                        value={captchaInput}
                        onChange={(e) => setCaptchaInput(e.target.value)}
                        placeholder="Enter CAPTCHA*"
                        className="w-full bg-transparent text-xs font-semibold tracking-wider text-white placeholder-slate-300/75 focus:outline-none uppercase"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Primary Indigo-Blue Login CTA */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl font-bold text-xs sm:text-sm text-white shadow-lg shadow-indigo-950/40 flex items-center justify-center gap-2 transition-all hover:brightness-110 disabled:opacity-60"
                style={{
                  background: 'linear-gradient(90deg, #2D7FF9 0%, #5267F2 55%, #6C55F5 100%)'
                }}
              >
                {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                <span>
                  {loading
                    ? 'Authenticating...'
                    : mode === 'login'
                    ? 'Login to Analytics Portal'
                    : 'Register & Enter Portal'}
                </span>
              </button>
            </form>

            {/* Secondary Links Row */}
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-200/90 mt-3 px-0.5">
              <button
                type="button"
                onClick={() => setModalType('forgot')}
                className="hover:text-white hover:underline transition-colors"
              >
                Forgot user ID?
              </button>
              <button
                type="button"
                onClick={() => setModalType('forgot')}
                className="hover:text-white hover:underline transition-colors"
              >
                Forgot password?
              </button>
            </div>

            {/* OR Divider */}
            <div className="flex items-center gap-3 my-3.5">
              <div className="flex-1 h-px bg-white/20"></div>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-300/80">OR</span>
              <div className="flex-1 h-px bg-white/20"></div>
            </div>

            {/* Continue with Google Button */}
            <button
              type="button"
              onClick={() => setModalType('google')}
              className="w-full py-2.5 rounded-xl bg-[#1A73E8] hover:bg-[#1765CC] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-md transition-all"
            >
              <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center">
                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.37 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
              </span>
              Continue with Google
            </button>

            {/* Footer Note + Toggle Mode */}
            <div className="mt-4 text-center space-y-1.5 text-[10px] text-slate-300/80">
              <div className="flex items-center justify-center gap-1.5">
                <Lock className="w-3 h-3" />
                <span>Secure access to your campus account.</span>
              </div>
              <p>© 2026 Amrapali University Portal. All rights reserved.</p>
              <button
                type="button"
                onClick={() => {
                  setMode(m => (m === 'login' ? 'register' : 'login'));
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="text-blue-200 hover:text-white font-semibold underline pt-0.5"
              >
                {mode === 'login' ? 'New user? Create campus account' : 'Already registered? Back to login'}
              </button>
            </div>

            {/* Bottom GET THE APP Strip matching uploaded template */}
            <div className="mt-4 pt-3.5 border-t border-white/15 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[9px] font-bold tracking-wider uppercase text-slate-300/85 whitespace-nowrap">
                <Smartphone className="w-3 h-3" />
                GET THE APP
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalType('mobile')}
                  className="px-2.5 py-1 rounded-md bg-black/80 hover:bg-black border border-white/20 text-[9px] font-bold text-white flex items-center gap-1 transition-colors"
                >
                  ▶ Google Play
                </button>
                <button
                  type="button"
                  onClick={() => setModalType('mobile')}
                  className="px-2.5 py-1 rounded-md bg-black/80 hover:bg-black border border-white/20 text-[9px] font-bold text-white flex items-center gap-1 transition-colors"
                >
                   App Store
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CLEAN GLASS MODALS FOR FORGOT CREDENTIALS / GOOGLE SSO / MOBILE INFO */}
      {modalType && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalType(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-6 text-white border border-white/20 shadow-2xl space-y-4"
            style={{
              background: 'linear-gradient(160deg, rgba(30, 46, 74, 0.92) 0%, rgba(16, 26, 44, 0.96) 100%)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {modalType === 'forgot'
                  ? 'Campus Demo Credentials'
                  : modalType === 'google'
                  ? 'Campus Google Workspace SSO'
                  : 'Campus Companion Mobile Access'}
              </h3>
              <button onClick={() => setModalType(null)} className="p-1 text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalType === 'forgot' && (
              <div className="space-y-2.5 text-xs">
                <p className="text-slate-300">Select a registered local campus account to populate the login form:</p>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                  <div>
                    <p className="font-bold">Student ID: 258269</p>
                    <p className="text-[11px] text-slate-300">Password: campus123</p>
                  </div>
                  <button
                    onClick={() => fillDemoCredentials('258269', 'campus123')}
                    className="px-3 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] font-bold"
                  >
                    Fill
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                  <div>
                    <p className="font-bold">Faculty: ADMIN01</p>
                    <p className="text-[11px] text-slate-300">Password: admin123</p>
                  </div>
                  <button
                    onClick={() => fillDemoCredentials('ADMIN01', 'admin123')}
                    className="px-3 py-1.5 rounded-lg bg-[#5267F2] hover:bg-[#4356E0] font-bold"
                  >
                    Fill
                  </button>
                </div>
              </div>
            )}

            {modalType === 'google' && (
              <div className="space-y-3 text-xs">
                <p className="text-slate-300">Sign in directly with your Amrapali University Google Workspace email:</p>
                <input
                  type="email"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white focus:outline-none"
                />
                <button
                  onClick={handleGoogleSignIn}
                  className="w-full py-2.5 rounded-xl bg-[#1A73E8] hover:bg-[#1765CC] font-bold"
                >
                  Authenticate & Enter Dashboard
                </button>
              </div>
            )}

            {modalType === 'mobile' && (
              <div className="space-y-2 text-xs text-slate-300">
                <p>The Student Performance Portal runs responsively on Android and iOS browsers via the campus network.</p>
                <button
                  onClick={() => setModalType(null)}
                  className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 font-bold text-white mt-2"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

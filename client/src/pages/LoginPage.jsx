import React, { useState } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  BarChart3,
  AlertCircle,
  CheckCircle2,
  UserPlus,
  X
} from 'lucide-react';
import { loginAccount, registerAccount } from '../services/api';

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDept, setRegDept] = useState('Analytics');

  // Feedback
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await loginAccount({ identifier, password });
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
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative flex flex-col justify-between bg-gradient-to-br from-[#090e1a] via-[#111c36] to-[#0b1325] overflow-hidden select-none">
      {/* Abstract Ambient Frosted Glass Orbs (No School Photo) */}
      <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-[#5267F2]/30 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-120px] right-[-80px] w-[520px] h-[520px] rounded-full bg-[#8574F7]/30 blur-[130px] pointer-events-none"></div>
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full bg-[#38BDF8]/15 blur-[110px] pointer-events-none"></div>

      <div className="relative z-10 max-w-[1280px] w-full mx-auto px-5 sm:px-8 pt-6 pb-8 flex-1 flex flex-col justify-between">
        {/* Top-Left Minimal Portal Badge */}
        <div className="flex items-center">
          <div className="backdrop-blur-xl bg-white/[0.07] border border-white/15 rounded-xl px-4 py-2.5 shadow-lg text-white flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#5267F2] to-[#8574F7] flex items-center justify-center shadow-sm">
              <BarChart3 className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-blue-200/80">
                ANALYTICS WORKBENCH
              </p>
              <p className="text-xs font-bold text-white leading-tight">Analytics Portal</p>
            </div>
          </div>
        </div>

        {/* Centered Glass Login Card */}
        <div className="flex-1 flex items-center justify-center py-8">
          <div
            className="w-full max-w-[395px] rounded-2xl p-7 text-white shadow-2xl border border-white/20"
            style={{
              background: 'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.04) 100%)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)'
            }}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-300/85 mb-1">
              <Lock className="w-3 h-3 text-slate-300" />
              PORTAL ACCESS
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Welcome back' : 'Create account'}
            </h1>
            <p className="text-xs text-slate-300/80 mt-0.5 mb-6">
              {mode === 'login'
                ? 'Sign in to Analytics Portal to continue.'
                : 'Register your credentials to enter the portal.'}
            </p>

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

              {/* Empty Password Field (No dots placeholder) */}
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
          Analytics Portal Workbench
        </div>
      </div>

      {/* Simple Reset / Register Hint Modal */}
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
              <h3 className="text-sm font-bold">Account Recovery</h3>
              <button onClick={() => setShowForgotModal(false)} className="p-1 text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Use the <strong>Create account</strong> option on the login card to register new credentials or contact your portal administrator to reset access.
            </p>
            <button
              onClick={() => { setShowForgotModal(false); setMode('register'); }}
              className="w-full py-2 rounded-xl bg-[#5267F2] hover:bg-[#4356E0] text-xs font-bold"
            >
              Go to Create Account
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { registerDoctorOnline, loginDoctorOnline } from '../lib/supabase';

export const AuthModal = ({
  isOpen,
  onClose,
  onLoginSuccess,
  onAdminLoginSuccess = null,
  onOpenAssistantPortal = null,
  isForced = false
}) => {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'pending_notice'
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [registeredPhone, setRegisteredPhone] = useState('');

  const [loginForm, setLoginForm] = useState({ phone: '', password: '' });
  const [registerForm, setRegisterForm] = useState({
    fullName: '', phone: '', password: '', degrees: '', specialty: '', bmdcReg: ''
  });

  if (!isOpen) return null;

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!loginForm.phone.trim() || !loginForm.password) {
      setErrorMessage('Please enter your phone number and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await loginDoctorOnline(loginForm.phone, loginForm.password);
      if (res.success) {
        if (res.isAdmin && onAdminLoginSuccess) {
          onAdminLoginSuccess(res.doctor, rememberMe);
          onClose();
          return;
        }
        if (res.doctor) {
          onLoginSuccess(res.doctor, rememberMe);
          onClose();
        }
      } else {
        if (res.isPending) {
          setRegisteredPhone(loginForm.phone);
          setMode('pending_notice');
        } else {
          setErrorMessage(res.error || 'Login failed. Please check your credentials.');
        }
      }
    } catch (err) {
      setErrorMessage('Server connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!registerForm.fullName.trim()) {
      setErrorMessage("Please enter the doctor's full name.");
      return;
    }
    if (!registerForm.phone.trim() || registerForm.phone.trim().length < 10) {
      setErrorMessage('Please enter a valid 11-digit phone number (e.g. 017XXXXXXXX).');
      return;
    }
    if (!registerForm.password || registerForm.password.length < 8) {
      setErrorMessage('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await registerDoctorOnline(registerForm);
      if (res.success) {
        setRegisteredPhone(registerForm.phone);
        setMode('pending_notice');
      } else {
        setErrorMessage(res.error || 'Registration failed. Please try again.');
      }
    } catch (err) {
      setErrorMessage('Server error. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 bg-slate-100/80 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0f6b58] focus:ring-2 focus:ring-[#0f6b58]/15 transition-colors';

  return (
    <div className="fixed inset-0 z-50 grid grid-cols-1 lg:grid-cols-2 overflow-y-auto bg-[#f4f7f5]">
      {/* LEFT PANEL: Deep Teal Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0b2924] text-white p-10 xl:p-14">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo.png"
            alt="AmarPrescription"
            className="h-8 w-auto object-contain rounded-lg bg-white/10 p-1"
          />
          <span className="text-lg font-bold tracking-tight text-emerald-300">
            Amar Prescription
          </span>
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white">
            Your Chamber,
            <br />
            Right in Your Hands
          </h1>
          <p className="text-base text-slate-100 leading-relaxed font-normal">
            Log in to view today&apos;s patient queue, write digital prescriptions, and access patient history from any device.
          </p>

          <div className="bg-white/10 border border-white/15 rounded-2xl p-4 space-y-2">
            <p className="text-sm text-white/95 leading-relaxed">
              &ldquo;What used to take forever by hand now takes a fifth of the time. Follow-up patient records are always right in front of me.&rdquo;
            </p>
            <div>
              <p className="text-sm font-bold text-emerald-300">Dr. Saiful Islam</p>
              <p className="text-xs text-slate-200">Pediatrician, Sylhet</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-200 font-medium">
            © 2026 Amar Prescription · Support: 01780-960370
          </p>
          <a
            href="/"
            className="text-xs font-semibold text-emerald-300 hover:text-white transition-colors whitespace-nowrap"
          >
            ← Back to Homepage
          </a>
        </div>
      </div>

      {/* RIGHT PANEL: Clean White Card */}
      <div className="flex items-center justify-center p-4 sm:p-8 min-h-screen lg:min-h-0">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-8 relative">
          {!isForced && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center gap-2 mb-5">
            <img src="/logo.png" alt="AmarPrescription" className="h-7 w-auto object-contain" />
            <span className="text-sm font-bold text-[#0b2924]">Amar Prescription</span>
          </div>

          {/* Back to Homepage */}
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f6b58] hover:text-[#0c5647] hover:underline mb-4 cursor-pointer"
          >
            ← Back to Homepage
          </a>

          <div className="mb-5">
            <h2 className="text-2xl font-bold text-slate-900">
              {mode === 'login' && 'Welcome'}
              {mode === 'register' && 'Create Account'}
              {mode === 'pending_notice' && 'Approval Pending'}
            </h2>
            <p className="text-sm text-slate-700 font-medium mt-1">
              {mode === 'login' && 'Sign in to access your dashboard'}
              {mode === 'register' && 'Register to start prescribing digitally'}
              {mode === 'pending_notice' && 'Your registration has been submitted'}
            </p>
          </div>

          {/* Doctor / Assistant Switcher */}
          {mode !== 'pending_notice' && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => setErrorMessage('')}
                className="py-2 text-xs font-bold rounded-lg bg-white text-[#0f6b58] shadow-xs cursor-pointer"
              >
                Doctor
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onOpenAssistantPortal) onOpenAssistantPortal();
                }}
                className="py-2 text-xs font-semibold rounded-lg text-slate-700 hover:text-slate-900 transition-colors cursor-pointer"
              >
                Assistant
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Phone Number
                </label>
                <input
                  type="text"
                  inputMode="tel"
                  value={loginForm.phone}
                  onChange={(e) => setLoginForm({ ...loginForm, phone: e.target.value })}
                  placeholder="01XXXXXXXXX"
                  className={inputCls}
                  autoComplete="username"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    placeholder="••••••••"
                    className={`${inputCls} pr-14`}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-slate-800 font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0f6b58] focus:ring-[#0f6b58] cursor-pointer"
                  />
                  <span>Remember me</span>
                </label>
                <span className="text-slate-600 font-medium">Support: 01780-960370</span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0f6b58] hover:bg-[#0c5647] disabled:opacity-60 text-white font-semibold rounded-xl text-sm transition-colors cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              <p className="text-center text-xs text-slate-700 font-medium pt-2">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('register'); setErrorMessage(''); }}
                  className="font-semibold text-[#0f6b58] hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {/* REGISTER FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Full Name *</label>
                <input
                  type="text"
                  value={registerForm.fullName}
                  onChange={(e) => setRegisterForm({ ...registerForm, fullName: e.target.value })}
                  placeholder="Dr. Full Name"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Phone Number *</label>
                  <input
                    type="text"
                    inputMode="tel"
                    value={registerForm.phone}
                    onChange={(e) => setRegisterForm({ ...registerForm, phone: e.target.value })}
                    placeholder="01XXXXXXXXX"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Password *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={registerForm.password}
                      onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                      placeholder="Min 8 characters"
                      className={`${inputCls} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Degrees</label>
                <input
                  type="text"
                  value={registerForm.degrees}
                  onChange={(e) => setRegisterForm({ ...registerForm, degrees: e.target.value })}
                  placeholder="MBBS, BCS, FCPS..."
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Specialty</label>
                  <input
                    type="text"
                    value={registerForm.specialty}
                    onChange={(e) => setRegisterForm({ ...registerForm, specialty: e.target.value })}
                    placeholder="Medicine, Pediatrics..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">BMDC Reg.</label>
                  <input
                    type="text"
                    value={registerForm.bmdcReg}
                    onChange={(e) => setRegisterForm({ ...registerForm, bmdcReg: e.target.value })}
                    placeholder="A-12345"
                    className={inputCls}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-[#0f6b58] hover:bg-[#0c5647] disabled:opacity-60 text-white font-semibold rounded-xl text-sm transition-colors cursor-pointer mt-1"
              >
                {loading ? 'Creating account...' : 'Create Account'}
              </button>

              <p className="text-center text-xs text-slate-700 font-medium pt-1">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => { setMode('login'); setErrorMessage(''); }}
                  className="font-semibold text-[#0f6b58] hover:underline cursor-pointer"
                >
                  Sign In
                </button>
              </p>
            </form>
          )}

          {/* PENDING APPROVAL NOTICE */}
          {mode === 'pending_notice' && (
            <div className="text-center space-y-4 py-2">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  Phone: <span className="font-mono">{registeredPhone}</span>
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Your account is awaiting admin approval. For fast activation, contact us on WhatsApp: <span className="font-semibold text-slate-900">01780-960370</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setMode('login'); setErrorMessage(''); }}
                className="w-full py-2.5 bg-[#0f6b58] hover:bg-[#0c5647] text-white font-semibold rounded-xl text-xs cursor-pointer transition-colors"
              >
                Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthModal;

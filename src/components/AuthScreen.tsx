import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, Globe, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { auth, googleProvider } from '../services/firebase';
import { ensureUserProfile } from '../services/riskService';
import type { BrandingSettings } from '../types/risk';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  branding: BrandingSettings;
  onRegistrationProfileHint?: (info: { displayName: string; department: string }) => void;
}

type AuthMode = 'signin' | 'signup' | 'forgot';

export function AuthScreen({ branding, onRegistrationProfileHint }: AuthScreenProps) {
  const { lang, t, toggleLang } = useLanguage();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState(branding.departments[0] || '');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const orgName = lang === 'ar' ? branding.orgNameAr : branding.orgNameEn;

  function mapFirebaseAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return t.auth.errors.invalidCredentials;
    }
    if (code === 'auth/email-already-in-use') {
      return t.auth.errors.emailInUse;
    }
    if (code === 'auth/invalid-email') {
      return t.auth.errors.invalidEmail;
    }
    if (code === 'auth/weak-password') {
      return t.auth.errors.passwordTooShort;
    }
    if (code === 'auth/operation-not-allowed') {
      return t.auth.errors.operationNotAllowed;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return t.auth.errors.popupClosed;
    }
    if (code === 'auth/network-request-failed') {
      return t.auth.errors.networkError;
    }
    return t.auth.errors.generic;
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg(t.auth.errors.invalidEmail);
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMsg(t.auth.resetEmailSent);
      } catch (err) {
        setErrorMsg(mapFirebaseAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg(t.auth.errors.passwordTooShort);
      return;
    }

    if (mode === 'signup' && !fullName.trim()) {
      setErrorMsg(t.auth.errors.nameRequired);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        const deptValue = department.trim() || branding.departments[0] || '';
        onRegistrationProfileHint?.({
          displayName: fullName.trim(),
          department: deptValue,
        });
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
        await ensureUserProfile(cred.user, {
          displayName: fullName.trim(),
          department: deptValue,
        });
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMsg('');
    setInfoMsg('');
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureUserProfile(cred.user);
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Compact top bar with language toggle */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo logoUrl={branding.logoDataUrl} orgName={orgName} size="sm" />
            <div className="min-w-0 leading-tight">
              <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {t.appName}
              </div>
              {orgName && (
                <div className="text-[11px] text-slate-500 truncate">
                  {orgName.replace(/^HazardWatch\s*[—-]\s*/i, '').replace(/\s*[—-]\s*HSE\b/i, '')}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="h-4 w-4 text-slate-600" />
            <span>{t.switchLanguage}</span>
          </button>
        </div>
      </header>

      {/* Main Split Enterprise Gate */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {/* Left / Start Brand & Policy Column */}
          <div className="lg:col-span-5 bg-slate-900 text-white p-8 flex flex-col justify-between gap-8">
            <div>
              <div className="bg-white rounded-xl p-3 inline-flex items-center justify-center mb-6">
                <BrandLogo logoUrl={branding.logoDataUrl} orgName={orgName} size="lg" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold leading-snug tracking-tight">
                {t.appName}
              </h1>
              {orgName && (
                <div className="mt-1 text-sm font-semibold text-slate-200">
                  {orgName.replace(/^HazardWatch\s*[—-]\s*/i, '').replace(/\s*[—-]\s*HSE\b/i, '')}
                </div>
              )}
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                {t.appSubtitle}
              </p>
            </div>

            <div className="space-y-4 pt-6 border-t border-slate-800">
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-300 leading-relaxed">
                  {t.auth.restrictedNotice}
                </p>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {t.auth.firstAdminNote}
              </p>
              {/* Exact 4-tier color legend strip */}
              <div className="pt-2">
                <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                  <div className="h-2 rounded-sm bg-[#16A34A]" />
                  <div className="h-2 rounded-sm bg-[#BAE6FD]" />
                  <div className="h-2 rounded-sm bg-[#FACC15]" />
                  <div className="h-2 rounded-sm bg-[#DC2626]" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1.5 font-mono-tabular">
                  <span>1–6</span>
                  <span>8–10</span>
                  <span>12–15</span>
                  <span>16–25</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right / End Authentication Form Column */}
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">
                {mode === 'signin'
                  ? t.auth.signInTitle
                  : mode === 'signup'
                    ? t.auth.signUpTitle
                    : t.auth.forgotTitle}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {mode === 'signin'
                  ? t.auth.signInSubtitle
                  : mode === 'signup'
                    ? t.auth.signUpSubtitle
                    : t.auth.forgotSubtitle}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-sm text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>{infoMsg}</span>
              </div>
            )}

            {mode !== 'forgot' && (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-3 px-4 py-2.5 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{t.auth.continueWithGoogle}</span>
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span className="text-xs text-slate-400 whitespace-nowrap">
                    {t.auth.orDivider}
                  </span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>
              </>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t.auth.fullNameLabel}
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t.auth.fullNamePlaceholder}
                        className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="auth-department"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {t.auth.departmentLabel}
                    </label>
                    <select
                      id="auth-department"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                    >
                      {branding.departments.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  {t.auth.emailLabel}
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.auth.emailPlaceholder}
                    className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                  />
                </div>
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      {t.auth.passwordLabel}
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                      >
                        {t.auth.forgotPasswordLink}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                    <input
                      id="auth-password"
                      type="password"
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.auth.passwordPlaceholder}
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? t.common.loading
                  : mode === 'signin'
                    ? t.auth.signInBtn
                    : mode === 'signup'
                      ? t.auth.createAccountBtn
                      : t.auth.sendResetBtn}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 text-center">
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="text-sm font-medium text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                >
                  {t.auth.noAccountPrompt}
                </button>
              )}
              {mode === 'signup' && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-sm font-medium text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                >
                  {t.auth.haveAccountPrompt}
                </button>
              )}
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-sm font-medium text-sky-700 hover:text-sky-900 hover:underline cursor-pointer"
                >
                  {t.auth.backToSignIn}
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

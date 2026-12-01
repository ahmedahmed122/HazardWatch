import { Clock, Globe, LogOut } from 'lucide-react';
import type { BrandingSettings, UserProfile } from '../types/risk';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from './BrandLogo';

interface PendingApprovalScreenProps {
  branding: BrandingSettings;
  profile: UserProfile;
  onSignOut: () => void;
}

export function PendingApprovalScreen({
  branding,
  profile,
  onSignOut,
}: PendingApprovalScreenProps) {
  const { lang, t, toggleLang } = useLanguage();
  const orgName = lang === 'ar' ? branding.orgNameAr : branding.orgNameEn;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <div className="mx-auto w-14 h-14 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-5">
            <Clock className="h-7 w-7" />
          </div>

          <h1 className="text-xl font-bold text-slate-900 text-balance">
            {t.pending.title}
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            {t.pending.subtitle}
          </p>

          <div className="mt-6 pt-5 border-t border-slate-200 text-start space-y-2.5 text-sm">
            <div className="text-xs font-semibold text-slate-500">
              {t.pending.accountDetails}
            </div>
            <div className="flex items-center justify-between gap-4 py-1">
              <span className="text-slate-500">{t.pending.email}</span>
              <span className="font-medium text-slate-900 truncate">{profile.email}</span>
            </div>
            {profile.department && (
              <div className="flex items-center justify-between gap-4 py-1">
                <span className="text-slate-500">{t.pending.department}</span>
                <span className="font-medium text-slate-900">{profile.department}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 py-1">
              <span className="text-slate-500">{t.pending.status}</span>
              <span className="font-semibold text-amber-700">{t.pending.statusWaiting}</span>
            </div>
          </div>

          <p className="mt-5 text-xs text-slate-500 leading-relaxed">
            {t.pending.contactAdmin}
          </p>

          <div className="mt-6">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>{t.pending.signOut}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

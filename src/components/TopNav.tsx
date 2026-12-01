import { useState } from 'react';
import { Globe, LogOut, Menu, X } from 'lucide-react';
import type { AppView, BrandingSettings, UserProfile } from '../types/risk';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from './BrandLogo';

interface TopNavProps {
  branding: BrandingSettings;
  profile: UserProfile;
  activeView: AppView;
  pendingApprovalCount: number;
  onNavigate: (view: AppView) => void;
  onSignOut: () => void;
}

export function TopNav({
  branding,
  profile,
  activeView,
  pendingApprovalCount,
  onNavigate,
  onSignOut,
}: TopNavProps) {
  const { lang, t, toggleLang } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const orgName = lang === 'ar' ? branding.orgNameAr : branding.orgNameEn;
  const initials = (profile.displayName || profile.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const navItems: { id: AppView; label: string; count?: number }[] = [
    { id: 'dashboard', label: t.nav.dashboard },
    { id: 'add-risk', label: t.nav.addRisk },
    ...(profile.role === 'admin'
      ? [{ id: 'admin' as AppView, label: t.nav.admin, count: pendingApprovalCount }]
      : []),
  ];

  function handleNav(view: AppView) {
    onNavigate(view);
    setMobileMenuOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Custom Logo + HazardWatch App Title */}
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 min-w-0 text-start cursor-pointer"
        >
          <BrandLogo logoUrl={branding.logoDataUrl} orgName={orgName} size="sm" />
          <div className="min-w-0 leading-tight">
            <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {t.appName}
            </div>
            {orgName && !orgName.toLowerCase().includes('hazardwatch') ? (
              <div className="text-[11px] text-slate-500 truncate max-w-[190px] sm:max-w-[260px]">
                {orgName.replace(/\s*[—-]\s*HSE\b/i, '')}
              </div>
            ) : orgName && orgName.toLowerCase() !== 'hazardwatch' ? (
              <div className="text-[11px] text-slate-500 truncate max-w-[190px] sm:max-w-[260px]">
                {orgName.replace(/^HazardWatch\s*[—-]\s*/i, '')}
              </div>
            ) : null}
          </div>
        </button>

        {/* Zone 2: Clean Typography Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-6 h-full" aria-label="Primary">
          {navItems.map((item) => {
            const isActive =
              activeView === item.id ||
              (activeView === 'risk-detail' && item.id === 'dashboard');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative h-full inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-slate-900'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span>{item.label}</span>
                {item.count != null && item.count > 0 && (
                  <span className="font-mono-tabular text-xs font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                    {item.count}
                  </span>
                )}
                {isActive && (
                  <span className="absolute bottom-0 inset-x-0 h-0.5 bg-slate-900" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language Switcher, User Profile & Sign Out */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-slate-600" />
            <span>{t.switchLanguage}</span>
          </button>

          <div className="h-5 w-px bg-slate-200" aria-hidden="true" />

          <div className="flex items-center gap-2.5">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
            )}
            <div className="leading-tight max-w-[140px]">
              <div className="text-xs font-semibold text-slate-900 truncate">
                {profile.displayName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {t.roles[profile.role]}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            aria-label={t.nav.signOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t.nav.signOut}</span>
          </button>
        </div>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleLang}
            className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg whitespace-nowrap cursor-pointer"
          >
            {t.switchLanguage}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          {navItems.map((item) => {
            const isActive =
              activeView === item.id ||
              (activeView === 'risk-detail' && item.id === 'dashboard');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-semibold rounded-lg cursor-pointer ${
                  isActive ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{item.label}</span>
                {item.count != null && item.count > 0 && (
                  <span className="font-mono-tabular text-xs font-bold bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
          <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between">
            <div className="text-xs">
              <div className="font-semibold text-slate-900">{profile.displayName}</div>
              <div className="text-slate-500">
                {t.roles[profile.role]} · {profile.email}
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 rounded-lg cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t.nav.signOut}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

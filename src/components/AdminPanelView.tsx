import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { BrandingSettings, UserProfile, UserRole } from '../types/risk';
import { compressImageFile } from '../utils/imageCompression';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from './BrandLogo';

interface AdminPanelViewProps {
  branding: BrandingSettings;
  currentUser: UserProfile;
  users: UserProfile[];
  onUpdateUser: (
    uid: string,
    updates: Partial<Pick<UserProfile, 'approved' | 'role' | 'department'>>
  ) => Promise<void>;
  onSaveBranding: (settings: Omit<BrandingSettings, 'updatedAt'>) => Promise<void>;
}

type AdminTab = 'users' | 'branding';

export function AdminPanelView({
  branding,
  currentUser,
  users,
  onUpdateUser,
  onSaveBranding,
}: AdminPanelViewProps) {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  // Branding local form state
  const [orgNameEn, setOrgNameEn] = useState(branding.orgNameEn);
  const [orgNameAr, setOrgNameAr] = useState(branding.orgNameAr);
  const [logoDataUrl, setLogoDataUrl] = useState(branding.logoDataUrl);
  const [autoApproveUsers, setAutoApproveUsers] = useState(branding.autoApproveUsers);
  const [departments, setDepartments] = useState<string[]>(branding.departments);
  const [newDepartment, setNewDepartment] = useState('');
  const [logoError, setLogoError] = useState('');
  const [savingBranding, setSavingBranding] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setOrgNameEn(branding.orgNameEn);
    setOrgNameAr(branding.orgNameAr);
    setLogoDataUrl(branding.logoDataUrl);
    setAutoApproveUsers(branding.autoApproveUsers);
    setDepartments(branding.departments);
  }, [branding]);

  const pendingCount = users.filter((u) => !u.approved).length;
  const previewOrgName = lang === 'ar' ? orgNameAr || branding.orgNameAr : orgNameEn || branding.orgNameEn;

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError('');
    try {
      const compressed = await compressImageFile(file, {
        maxBytes: 195 * 1024,
        maxDimension: 512,
        allowSvg: true,
      });
      setLogoDataUrl(compressed);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setLogoError(
        code === 'UNSUPPORTED_FORMAT'
          ? t.addRisk.photoErrorFormat
          : t.addRisk.photoErrorSize
      );
    }
    e.target.value = '';
  }

  function handleAddDepartment() {
    const trimmed = newDepartment.trim();
    if (!trimmed) return;
    if (departments.includes(trimmed) || departments.length >= 40) return;
    setDepartments((prev) => [...prev, trimmed]);
    setNewDepartment('');
  }

  function handleRemoveDepartment(dept: string) {
    if (departments.length <= 1) return;
    setDepartments((prev) => prev.filter((d) => d !== dept));
  }

  async function handleSaveBrandingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingBranding(true);
    setSavedNotice(false);
    try {
      await onSaveBranding({
        orgNameEn: orgNameEn.trim() || branding.orgNameEn,
        orgNameAr: orgNameAr.trim() || branding.orgNameAr,
        logoDataUrl,
        autoApproveUsers,
        departments,
      });
      setSavedNotice(true);
    } finally {
      setSavingBranding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t.admin.title}</h1>
        <p className="text-sm text-slate-500 mt-1">{t.admin.subtitle}</p>
      </div>

      {/* Tab Switcher */}
      <div
        className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'users'}
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'users'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>{t.admin.tabUsers}</span>
          {pendingCount > 0 && (
            <span className="font-mono-tabular text-xs font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
              {pendingCount} {t.admin.pendingBadge}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'branding'}
          onClick={() => setActiveTab('branding')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'branding'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Shield className="h-4 w-4" />
          <span>{t.admin.tabBranding}</span>
        </button>
      </div>

      {/* Tab 1: Users & Approvals */}
      {activeTab === 'users' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">{t.admin.usersTitle}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.admin.usersSubtitle}</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 text-start">{t.admin.colUser}</th>
                  <th className="py-3 px-4 text-start">{t.admin.colDepartment}</th>
                  <th className="py-3 px-4 text-start">{t.admin.colRole}</th>
                  <th className="py-3 px-4 text-start">{t.admin.colApproval}</th>
                  <th className="py-3 px-4 text-end">{t.admin.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {users.map((u) => {
                  const isSelf = u.uid === currentUser.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {u.displayName}{' '}
                          {isSelf && (
                            <span className="text-xs font-normal text-slate-500">
                              ({t.admin.youLabel})
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs sm:text-sm text-slate-700">
                        {u.department || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Role for ${u.displayName}`}
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) =>
                            void onUpdateUser(u.uid, { role: e.target.value as UserRole })
                          }
                          className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                        >
                          <option value="reporter">{t.roles.reporter}</option>
                          <option value="reviewer">{t.roles.reviewer}</option>
                          <option value="admin">{t.roles.admin}</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            u.approved ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {u.approved ? t.admin.approved : t.admin.pending}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-end whitespace-nowrap">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void onUpdateUser(u.uid, { approved: !u.approved })}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                              u.approved
                                ? 'text-red-700 bg-red-50 hover:bg-red-100 border border-red-200'
                                : 'text-white bg-emerald-600 hover:bg-emerald-700'
                            }`}
                          >
                            {u.approved ? t.admin.revokeBtn : t.admin.approveBtn}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 2: Branding, Logo & Departments */}
      {activeTab === 'branding' && (
        <form onSubmit={handleSaveBrandingSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div className="pb-3 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900">{t.admin.brandingTitle}</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {t.admin.brandingSubtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="brand-en" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.admin.orgNameEn}
                  </label>
                  <input
                    id="brand-en"
                    type="text"
                    required
                    maxLength={120}
                    value={orgNameEn}
                    onChange={(e) => setOrgNameEn(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <div>
                  <label htmlFor="brand-ar" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t.admin.orgNameAr}
                  </label>
                  <input
                    id="brand-ar"
                    type="text"
                    required
                    dir="rtl"
                    maxLength={120}
                    value={orgNameAr}
                    onChange={(e) => setOrgNameAr(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>

              {/* Custom Logo Upload */}
              <div className="pt-2">
                <div className="text-xs font-semibold text-slate-700">{t.admin.logoSection}</div>
                <p className="text-xs text-slate-500 mt-0.5 mb-3">{t.admin.logoHint}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t.admin.uploadLogo}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      onChange={handleLogoUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl('')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{t.admin.resetLogo}</span>
                  </button>
                </div>
                {logoError && <p className="mt-2 text-xs text-red-700">{logoError}</p>}
              </div>

              {/* Auto-Approve Toggle */}
              <div className="pt-4 border-t border-slate-100 flex items-start justify-between gap-4">
                <div>
                  <label htmlFor="auto-approve-toggle" className="text-sm font-semibold text-slate-900">
                    {t.admin.autoApproveLabel}
                  </label>
                  <p className="text-xs text-slate-500 mt-0.5">{t.admin.autoApproveHint}</p>
                </div>
                <input
                  id="auto-approve-toggle"
                  type="checkbox"
                  checked={autoApproveUsers}
                  onChange={(e) => setAutoApproveUsers(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-slate-900 focus:ring-sky-600 cursor-pointer shrink-0 mt-0.5"
                />
              </div>
            </section>

            {/* Managed Departments */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="pb-3 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900">{t.admin.departmentsTitle}</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {t.admin.departmentsHint}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDepartment();
                    }
                  }}
                  placeholder={t.admin.addDepartmentPlaceholder}
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
                <button
                  type="button"
                  onClick={handleAddDepartment}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t.admin.addDepartmentBtn}</span>
                </button>
              </div>

              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {departments.map((dept) => (
                  <li
                    key={dept}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm text-slate-800"
                  >
                    <span>{dept}</span>
                    <button
                      type="button"
                      disabled={departments.length <= 1}
                      onClick={() => handleRemoveDepartment(dept)}
                      aria-label={`Remove ${dept}`}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Live Brand Preview & Save Sidebar */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="text-xs font-semibold text-slate-500">Live Brand Preview</div>

              {/* Header Mock */}
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-3">
                <BrandLogo logoUrl={logoDataUrl} orgName={previewOrgName} size="md" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{orgNameEn}</div>
                  <div className="text-xs text-slate-600 truncate" dir="rtl">
                    {orgNameAr}
                  </div>
                </div>
              </div>

              {savedNotice && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{t.admin.savedSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingBranding}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {savingBranding ? t.common.loading : t.admin.saveBrandingBtn}
              </button>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}

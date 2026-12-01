/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { CheckCircle2, X } from 'lucide-react';
import { auth } from './services/firebase';
import {
  addMitigationAction,
  createRiskWithInitialEval,
  DEFAULT_BRANDING,
  deleteRiskWithSubcollections,
  ensureUserProfile,
  logRiskReEvaluation,
  renumberDuplicateRiskCodes,
  saveBrandingSettings,
  seedSampleRisksToFirestore,
  submitTeamRating,
  subscribeAllUsers,
  subscribeBranding,
  subscribeRiskActions,
  subscribeRiskEvaluations,
  subscribeRiskRatings,
  subscribeRisks,
  subscribeUserProfile,
  updateMitigationAction,
  updateRiskDetails,
  updateRiskStatus,
  updateUserAccess,
  type CreateRiskInput,
} from './services/riskService';
import type {
  ActionStatus,
  AppView,
  BrandingSettings,
  ControlType,
  MitigationAction,
  RiskCategory,
  RiskEvaluation,
  RiskRating,
  RiskRecord,
  RiskStatus,
  ScaleScore,
  UserProfile,
} from './types/risk';
import {
  calculateEvaluation,
  computeAverageEvaluation,
  DEFAULT_LOGO_PATH,
  generateNextRiskCode,
  type DuplicateRiskCodeFix,
} from './utils/riskScoring';
import { updateDocumentFavicon } from './utils/imageCompression';
import { buildLocalSandboxData } from './data/sampleRisks';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { PendingApprovalScreen } from './components/PendingApprovalScreen';
import { TopNav } from './components/TopNav';
import { DashboardView } from './components/DashboardView';
import { AddRiskView } from './components/AddRiskView';
import { RiskDetailView } from './components/RiskDetailView';
import { AdminPanelView } from './components/AdminPanelView';

function detectDevSandboxMode(): 'admin' | 'pending' | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') return 'admin';
  if (params.get('autostart') === 'pending') return 'pending';
  return null;
}

function RiskAppContent() {
  const { lang, t } = useLanguage();
  const sandboxMode = useMemo(() => detectDevSandboxMode(), []);

  const [branding, setBranding] = useState<BrandingSettings>(DEFAULT_BRANDING);
  const [authReady, setAuthReady] = useState(Boolean(sandboxMode));
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    if (sandboxMode === 'admin') {
      return {
        uid: 'dev_admin_1',
        displayName: 'Dr. Hany El-Masry',
        email: 'hse.director@eda.gov.eg',
        photoURL: '',
        role: 'admin',
        approved: true,
        department: 'HSE & Emergency Response',
        createdAt: new Date(),
      };
    }
    if (sandboxMode === 'pending') {
      return {
        uid: 'dev_pending_1',
        displayName: 'Eng. Omar Farid',
        email: 'omar.farid@eda.gov.eg',
        photoURL: '',
        role: 'reporter',
        approved: false,
        department: 'Quality Control Lab',
        createdAt: new Date(),
      };
    }
    return null;
  });

  const [profileLoading, setProfileLoading] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedRiskId, setSelectedRiskId] = useState<string | null>(null);

  // Live data collections
  const [risks, setRisks] = useState<RiskRecord[]>([]);
  const [risksLoading, setRisksLoading] = useState(false);
  const [risksLoadError, setRisksLoadError] = useState<string | null>(null);
  const [evaluations, setEvaluations] = useState<RiskEvaluation[]>([]);
  const [actions, setActions] = useState<MitigationAction[]>([]);
  const [ratings, setRatings] = useState<RiskRating[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Dev-only isolated local sandbox state (never touches real Firestore)
  const [sandboxEvalsMap, setSandboxEvalsMap] = useState<Record<string, RiskEvaluation[]>>({});
  const [sandboxActionsMap, setSandboxActionsMap] = useState<Record<string, MitigationAction[]>>({});
  const [sandboxRatingsMap, setSandboxRatingsMap] = useState<Record<string, RiskRating[]>>({});

  // Registration hint for Email/Password signup flow
  const registrationHintRef = useRef<{ displayName: string; department: string } | null>(null);

  function showToast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === message ? null : curr));
    }, 4500);
  }

  // Initialize isolated local sandbox fixtures if in DEV ?autostart=1 mode
  useEffect(() => {
    if (sandboxMode !== 'admin') return;
    const fixtures = buildLocalSandboxData('dev_admin_1', 'Dr. Hany El-Masry');
    setRisks(fixtures.risks);
    setSandboxEvalsMap(fixtures.evaluationsByRisk);
    setSandboxActionsMap(fixtures.actionsByRisk);
    setSandboxRatingsMap(fixtures.ratingsByRisk);
    setAllUsers([
      {
        uid: 'dev_admin_1',
        displayName: 'Dr. Hany El-Masry',
        email: 'hse.director@eda.gov.eg',
        photoURL: '',
        role: 'admin',
        approved: true,
        department: 'HSE & Emergency Response',
        createdAt: new Date(),
      },
      {
        uid: 'dev_rev_1',
        displayName: 'Dr. Mona Abdelrahman',
        email: 'mona.qc@eda.gov.eg',
        photoURL: '',
        role: 'reviewer',
        approved: true,
        department: 'Quality Control Lab',
        createdAt: new Date(),
      },
      {
        uid: 'dev_pending_2',
        displayName: 'Eng. Youssef Khaled',
        email: 'youssef.k@eda.gov.eg',
        photoURL: '',
        role: 'reporter',
        approved: false,
        department: 'Facilities & Maintenance',
        createdAt: new Date(),
      },
    ]);
  }, [sandboxMode]);

  // Dynamic favicon + document title sync with HazardWatch & Branding
  useEffect(() => {
    document.title = t.dashboard.title;
    if (branding.logoDataUrl) {
      updateDocumentFavicon(branding.logoDataUrl);
    } else {
      updateDocumentFavicon(DEFAULT_LOGO_PATH);
    }
  }, [branding, lang, t.dashboard.title]);

  // Publicly readable branding listener (runs before sign-in so Login renders org logo/name)
  useEffect(() => {
    if (sandboxMode) return;
    const unsub = subscribeBranding((next) => setBranding(next));
    return unsub;
  }, [sandboxMode]);

  // Firebase Authentication state listener
  useEffect(() => {
    if (sandboxMode) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setRisks([]);
        setEvaluations([]);
        setActions([]);
        setRatings([]);
        setAllUsers([]);
        setSelectedRiskId(null);
        setActiveView('dashboard');
      }
    });
    return unsub;
  }, [sandboxMode]);

  // User profile sync & live subscription once authenticated
  useEffect(() => {
    if (sandboxMode || !firebaseUser) return;
    let active = true;
    let unsubProfile: (() => void) | null = null;
    setProfileLoading(true);

    const hint = registrationHintRef.current || undefined;
    registrationHintRef.current = null;

    ensureUserProfile(firebaseUser, hint)
      .then((ensured) => {
        if (!active) return;
        setProfile(ensured);
        setProfileLoading(false);
        unsubProfile = subscribeUserProfile(firebaseUser.uid, (liveProfile) => {
          if (liveProfile) {
            setProfile(liveProfile);
          }
        });
      })
      .catch((err) => {
        console.error('Failed to ensure user profile:', err);
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
      if (unsubProfile) unsubProfile();
    };
  }, [firebaseUser, sandboxMode]);

  // Risks listener — ONLY attached when user is authenticated AND approved!
  useEffect(() => {
    if (sandboxMode) return;
    if (!firebaseUser || !profile?.approved) {
      setRisks([]);
      return;
    }
    setRisksLoading(true);
    setRisksLoadError(null);
    const unsub = subscribeRisks(
      (nextRisks) => {
        setRisks(nextRisks);
        setRisksLoading(false);
        setRisksLoadError(null);
      },
      (err) => {
        console.error('Failed to load risks:', err);
        setRisksLoading(false);
        setRisksLoadError(t.detail.loadErrorBanner);
      }
    );
    return unsub;
  }, [firebaseUser, profile?.approved, sandboxMode, t.detail.loadErrorBanner]);

  // Selected risk subcollections listener
  useEffect(() => {
    if (!selectedRiskId) {
      setEvaluations([]);
      setActions([]);
      setRatings([]);
      return;
    }
    if (sandboxMode === 'admin') {
      setEvaluations(sandboxEvalsMap[selectedRiskId] || []);
      setActions(sandboxActionsMap[selectedRiskId] || []);
      setRatings(sandboxRatingsMap[selectedRiskId] || []);
      return;
    }
    if (!firebaseUser || !profile?.approved) return;

    const onSubError = (err: Error) => {
      console.error('Subcollection subscription error:', err);
    };

    const unsubEvals = subscribeRiskEvaluations(selectedRiskId, setEvaluations, onSubError);
    const unsubActions = subscribeRiskActions(selectedRiskId, setActions, onSubError);
    const unsubRatings = subscribeRiskRatings(selectedRiskId, setRatings, onSubError);
    return () => {
      unsubEvals();
      unsubActions();
      unsubRatings();
    };
  }, [
    selectedRiskId,
    firebaseUser,
    profile?.approved,
    sandboxMode,
    sandboxEvalsMap,
    sandboxActionsMap,
    sandboxRatingsMap,
  ]);

  // Admin all-users listener — ONLY attached when user is an approved Admin
  useEffect(() => {
    if (sandboxMode) return;
    if (!firebaseUser || !profile?.approved || profile.role !== 'admin') {
      setAllUsers([]);
      return;
    }
    const unsub = subscribeAllUsers(setAllUsers);
    return unsub;
  }, [firebaseUser, profile?.approved, profile?.role, sandboxMode]);

  const selectedRisk = useMemo(
    () => risks.find((r) => r.id === selectedRiskId) || null,
    [risks, selectedRiskId]
  );

  const pendingApprovalCount = useMemo(
    () => allUsers.filter((u) => !u.approved).length,
    [allUsers]
  );

  const nextRiskCode = useMemo(() => generateNextRiskCode(risks), [risks]);

  async function handleSignOut() {
    if (sandboxMode) {
      window.location.href = '/';
      return;
    }
    await signOut(auth);
  }

  async function handleCreateRisk(input: CreateRiskInput) {
    if (!profile) return;
    if (sandboxMode === 'admin') {
      const id = `sandbox_${Date.now()}`;
      const now = new Date();
      const calc = calculateEvaluation(
        input.severityPeople,
        input.severityProperty,
        input.likelihood
      );
      const avgCalc = computeAverageEvaluation([calc]);
      const newRisk: RiskRecord = {
        id,
        riskCode: input.riskCode,
        title: input.title,
        description: input.description,
        department: input.department,
        location: input.location,
        category: input.category,
        status: 'open',
        photoDataUrl: input.photoDataUrl,
        nextReviewDate: input.nextReviewDate,
        createdByUid: profile.uid,
        createdByName: profile.displayName,
        createdAt: now,
        updatedAt: now,
        initialEval: { ...calc, evaluatedAt: now },
        currentEval: { ...calc, evaluatedAt: now },
        averageEval: { ...avgCalc, updatedAt: now },
      };
      setRisks((prev) => [newRisk, ...prev]);
      setSandboxRatingsMap((prev) => ({
        ...prev,
        [id]: [
          {
            id: profile.uid,
            uid: profile.uid,
            evaluatorName: profile.displayName,
            evaluatorDepartment: profile.department,
            ...calc,
            notes: input.initialNotes,
            createdAt: now,
            updatedAt: now,
          },
        ],
      }));
      setSandboxEvalsMap((prev) => ({
        ...prev,
        [id]: [
          {
            id: `${id}_e1`,
            stage: 'initial',
            ...calc,
            notes: input.initialNotes,
            nextReviewDate: input.nextReviewDate,
            evaluatedByUid: profile.uid,
            evaluatedByName: profile.displayName,
            evaluatedAt: now,
          },
        ],
      }));
      if (input.initialAction) {
        setSandboxActionsMap((prev) => ({
          ...prev,
          [id]: [
            {
              id: `${id}_a1`,
              controlMeasure: input.initialAction!.controlMeasure,
              controlType: input.initialAction!.controlType,
              assignedToName: input.initialAction!.assignedToName,
              dueDate: input.initialAction!.dueDate,
              status: 'pending',
              evidencePhotoDataUrl: '',
              completedAt: null,
              createdByUid: profile.uid,
              createdAt: now,
            },
          ],
        }));
      }
      setSelectedRiskId(id);
      setActiveView('risk-detail');
      showToast(t.detail.riskCreatedToast);
      return;
    }

    const createdRisk = await createRiskWithInitialEval(input, profile);
    // Insert optimistically so RiskDetailView renders immediately without waiting for snapshot latency
    setRisks((prev) => [createdRisk, ...prev.filter((r) => r.id !== createdRisk.id)]);
    setSelectedRiskId(createdRisk.id);
    setActiveView('risk-detail');
    showToast(t.detail.riskCreatedToast);
  }

  async function handleSubmitRating(input: {
    severityPeople: ScaleScore;
    severityProperty: ScaleScore;
    likelihood: ScaleScore;
    notes: string;
  }) {
    if (!selectedRiskId || !profile) return;
    if (sandboxMode === 'admin') {
      const calc = calculateEvaluation(
        input.severityPeople,
        input.severityProperty,
        input.likelihood
      );
      const now = new Date();
      const existingList = sandboxRatingsMap[selectedRiskId] || [];
      const prevMine = existingList.find((r) => r.uid === profile.uid);
      const updatedMine: RiskRating = {
        id: profile.uid,
        uid: profile.uid,
        evaluatorName: profile.displayName,
        evaluatorDepartment: profile.department,
        ...calc,
        notes: input.notes,
        createdAt: prevMine?.createdAt ?? now,
        updatedAt: now,
      };
      const nextRatings = [
        updatedMine,
        ...existingList.filter((r) => r.uid !== profile.uid),
      ];
      const avgCalc = computeAverageEvaluation(nextRatings);

      setSandboxRatingsMap((prev) => ({
        ...prev,
        [selectedRiskId]: nextRatings,
      }));
      setRisks((prev) =>
        prev.map((r) =>
          r.id === selectedRiskId
            ? {
                ...r,
                updatedAt: now,
                averageEval: { ...avgCalc, updatedAt: now },
              }
            : r
        )
      );
      showToast(t.detail.ratingSavedToast);
      return;
    }

    const { rating, averageEval } = await submitTeamRating(selectedRiskId, input, profile);
    setRatings((prev) => [rating, ...prev.filter((r) => r.uid !== rating.uid)]);
    setRisks((prev) =>
      prev.map((r) =>
        r.id === selectedRiskId
          ? {
              ...r,
              updatedAt: new Date(),
              averageEval,
            }
          : r
      )
    );
    showToast(t.detail.ratingSavedToast);
  }

  async function handleSeedSamples() {
    if (!profile) return;
    if (sandboxMode === 'admin') return;
    await seedSampleRisksToFirestore(profile);
  }

  async function handleFixDuplicateCodes(fixes: DuplicateRiskCodeFix[]) {
    if (!profile || profile.role !== 'admin' || fixes.length === 0) return;
    if (sandboxMode === 'admin') {
      const fixMap = new Map(fixes.map((f) => [f.id, f.newCode]));
      setRisks((prev) =>
        prev.map((r) => (fixMap.has(r.id) ? { ...r, riskCode: fixMap.get(r.id)! } : r))
      );
      showToast(t.dashboard.duplicateCodesFixedToast);
      return;
    }
    await renumberDuplicateRiskCodes(fixes);
    showToast(t.dashboard.duplicateCodesFixedToast);
  }

  async function handleUpdateRiskStatus(status: RiskStatus) {
    if (!selectedRiskId) return;
    if (sandboxMode === 'admin') {
      setRisks((prev) =>
        prev.map((r) => (r.id === selectedRiskId ? { ...r, status, updatedAt: new Date() } : r))
      );
      return;
    }
    await updateRiskStatus(selectedRiskId, status);
  }

  async function handleUpdateRiskDetails(updates: {
    title: string;
    description: string;
    department: string;
    location: string;
    category: RiskCategory;
    nextReviewDate: string;
    photoDataUrl: string;
  }) {
    if (!selectedRiskId) return;
    if (sandboxMode === 'admin') {
      setRisks((prev) =>
        prev.map((r) =>
          r.id === selectedRiskId ? { ...r, ...updates, updatedAt: new Date() } : r
        )
      );
      return;
    }
    await updateRiskDetails(selectedRiskId, updates);
  }

  async function handleDeleteRisk() {
    if (!selectedRiskId) return;
    if (sandboxMode === 'admin') {
      setRisks((prev) => prev.filter((r) => r.id !== selectedRiskId));
      setSelectedRiskId(null);
      setActiveView('dashboard');
      return;
    }
    await deleteRiskWithSubcollections(selectedRiskId);
    setSelectedRiskId(null);
    setActiveView('dashboard');
  }

  async function handleAddAction(input: {
    controlMeasure: string;
    controlType?: ControlType;
    assignedToName: string;
    dueDate: string;
  }) {
    if (!selectedRiskId || !profile) return;
    if (sandboxMode === 'admin') {
      const newAct: MitigationAction = {
        id: `act_${Date.now()}`,
        controlMeasure: input.controlMeasure,
        controlType: input.controlType,
        assignedToName: input.assignedToName,
        dueDate: input.dueDate,
        status: 'pending',
        evidencePhotoDataUrl: '',
        completedAt: null,
        createdByUid: profile.uid,
        createdAt: new Date(),
      };
      setSandboxActionsMap((prev) => ({
        ...prev,
        [selectedRiskId]: [...(prev[selectedRiskId] || []), newAct],
      }));
      return;
    }
    await addMitigationAction(selectedRiskId, input, profile);
  }

  async function handleUpdateAction(
    actionId: string,
    updates: {
      controlMeasure?: string;
      controlType?: ControlType;
      assignedToName?: string;
      dueDate?: string;
      status?: ActionStatus;
      evidencePhotoDataUrl?: string;
    }
  ) {
    if (!selectedRiskId) return;
    if (sandboxMode === 'admin') {
      setSandboxActionsMap((prev) => ({
        ...prev,
        [selectedRiskId]: (prev[selectedRiskId] || []).map((a) =>
          a.id === actionId
            ? {
                ...a,
                ...updates,
                completedAt:
                  updates.status === 'completed'
                    ? new Date()
                    : updates.status
                      ? null
                      : a.completedAt,
              }
            : a
        ),
      }));
      return;
    }
    await updateMitigationAction(selectedRiskId, actionId, updates);
  }

  async function handleLogReEval(input: {
    stage: 'followup' | 'residual';
    severityPeople: ScaleScore;
    severityProperty: ScaleScore;
    likelihood: ScaleScore;
    notes: string;
    nextReviewDate: string;
    nextStatus?: RiskStatus;
  }) {
    if (!selectedRiskId || !profile) return;
    if (sandboxMode === 'admin') {
      const calc = calculateEvaluation(
        input.severityPeople,
        input.severityProperty,
        input.likelihood
      );
      const now = new Date();
      const newEv: RiskEvaluation = {
        id: `ev_${Date.now()}`,
        stage: input.stage,
        ...calc,
        notes: input.notes,
        nextReviewDate: input.nextReviewDate,
        evaluatedByUid: profile.uid,
        evaluatedByName: profile.displayName,
        evaluatedAt: now,
      };
      setSandboxEvalsMap((prev) => ({
        ...prev,
        [selectedRiskId]: [newEv, ...(prev[selectedRiskId] || [])],
      }));
      setRisks((prev) =>
        prev.map((r) =>
          r.id === selectedRiskId
            ? {
                ...r,
                nextReviewDate: input.nextReviewDate,
                ...(input.nextStatus ? { status: input.nextStatus } : {}),
                updatedAt: now,
                currentEval: { ...calc, evaluatedAt: now },
              }
            : r
        )
      );
      showToast(t.detail.reEvalSavedToast);
      return;
    }
    await logRiskReEvaluation(selectedRiskId, input, profile);
    showToast(t.detail.reEvalSavedToast);
  }

  async function handleAdminUpdateUser(
    uid: string,
    updates: Partial<Pick<UserProfile, 'approved' | 'role' | 'department'>>
  ) {
    if (sandboxMode === 'admin') {
      setAllUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, ...updates } : u)));
      return;
    }
    await updateUserAccess(uid, updates);
  }

  async function handleAdminSaveBranding(settings: Omit<BrandingSettings, 'updatedAt'>) {
    if (sandboxMode === 'admin') {
      setBranding({ ...settings, updatedAt: new Date() });
      return;
    }
    await saveBrandingSettings(settings);
  }

  // Initial auth loading screen
  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div className="h-8 w-8 rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin" />
          <span className="text-sm font-medium">{t.common.loading}</span>
        </div>
      </div>
    );
  }

  // STRICT LOGIN GATE: Unauthenticated users NEVER see any risk data
  if (!sandboxMode && !firebaseUser) {
    return (
      <AuthScreen
        branding={branding}
        onRegistrationProfileHint={(info) => {
          registrationHintRef.current = info;
        }}
      />
    );
  }

  // STRICT APPROVAL GATE: Unapproved users NEVER see any risk data
  if (!profile || !profile.approved) {
    return (
      <PendingApprovalScreen
        branding={branding}
        profile={
          profile || {
            uid: firebaseUser?.uid || '',
            displayName: firebaseUser?.displayName || '',
            email: firebaseUser?.email || '',
            photoURL: '',
            role: 'reporter',
            approved: false,
            department: '',
          }
        }
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopNav
        branding={branding}
        profile={profile}
        activeView={activeView}
        pendingApprovalCount={pendingApprovalCount}
        onNavigate={(view) => {
          if (view === 'admin' && profile.role !== 'admin') return;
          setActiveView(view);
          if (view !== 'risk-detail') {
            setSelectedRiskId(null);
          }
        }}
        onSignOut={() => void handleSignOut()}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {toastMessage && (
          <div
            role="status"
            data-testid="app-toast"
            className="mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center justify-between gap-3 no-print"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label={t.common.close}
              className="p-1 text-emerald-700 hover:bg-emerald-100 rounded cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {activeView === 'dashboard' && (
          <DashboardView
            branding={branding}
            profile={profile}
            risks={risks}
            loading={risksLoading}
            loadError={risksLoadError}
            onOpenRisk={(id) => {
              setSelectedRiskId(id);
              setActiveView('risk-detail');
            }}
            onAddRisk={() => setActiveView('add-risk')}
            onSeedSampleRisks={handleSeedSamples}
            onFixDuplicateCodes={handleFixDuplicateCodes}
          />
        )}

        {activeView === 'add-risk' && (
          <AddRiskView
            branding={branding}
            nextRiskCode={nextRiskCode}
            onSubmit={handleCreateRisk}
            onCancel={() => setActiveView('dashboard')}
          />
        )}

        {activeView === 'risk-detail' && selectedRisk && (
          <RiskDetailView
            branding={branding}
            profile={profile}
            risk={selectedRisk}
            evaluations={evaluations}
            actions={actions}
            ratings={ratings}
            onBack={() => {
              setSelectedRiskId(null);
              setActiveView('dashboard');
            }}
            onUpdateStatus={handleUpdateRiskStatus}
            onUpdateDetails={handleUpdateRiskDetails}
            onDeleteRisk={handleDeleteRisk}
            onAddAction={handleAddAction}
            onUpdateAction={handleUpdateAction}
            onLogReEvaluation={handleLogReEval}
            onSubmitRating={handleSubmitRating}
          />
        )}

        {activeView === 'risk-detail' && !selectedRisk && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-md mx-auto space-y-4">
            <div className="text-sm font-semibold text-slate-700">{t.detail.riskNotFoundTitle}</div>
            <button
              type="button"
              onClick={() => {
                setSelectedRiskId(null);
                setActiveView('dashboard');
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {t.detail.backToDashboard}
            </button>
          </div>
        )}

        {activeView === 'admin' && profile.role === 'admin' && (
          <AdminPanelView
            branding={branding}
            currentUser={profile}
            users={allUsers}
            onUpdateUser={handleAdminUpdateUser}
            onSaveBranding={handleAdminSaveBranding}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <RiskAppContent />
      </LanguageProvider>
    </ErrorBoundary>
  );
}

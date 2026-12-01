import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ActionStatus,
  AverageEvalSummary,
  BrandingSettings,
  ControlType,
  EvalStage,
  MitigationAction,
  RiskCategory,
  RiskEvaluation,
  RiskRating,
  RiskRecord,
  RiskStatus,
  RiskTier,
  ScaleScore,
  UserProfile,
  UserRole,
} from '../types/risk';
import {
  calculateEvaluation,
  computeAverageEvaluation,
  DEFAULT_DEPARTMENTS,
  DEFAULT_LOGO_PATH,
  getMaxRiskCodeNumber,
  parseRiskCodeNumber,
  type DuplicateRiskCodeFix,
} from '../utils/riskScoring';
import { DEFAULT_ORG_NAME_AR, DEFAULT_ORG_NAME_EN } from '../i18n/translations';
import { getSampleRiskSeeds } from '../data/sampleRisks';

const ALL_RISK_STATUSES: RiskStatus[] = ['open', 'in_progress', 'monitoring', 'closed'];
const ALL_EVAL_STAGES: EvalStage[] = ['initial', 'followup', 'residual'];
const ALL_ACTION_STATUSES: ActionStatus[] = ['pending', 'in_progress', 'completed'];
const ALL_RISK_TIERS: RiskTier[] = ['acceptable', 'review', 'high', 'critical'];

export const DEFAULT_BRANDING: BrandingSettings = {
  orgNameEn: DEFAULT_ORG_NAME_EN,
  orgNameAr: DEFAULT_ORG_NAME_AR,
  logoDataUrl: DEFAULT_LOGO_PATH,
  autoApproveUsers: false,
  departments: [...DEFAULT_DEPARTMENTS],
  updatedAt: null,
};

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function subscribeBranding(
  onUpdate: (branding: BrandingSettings) => void
): Unsubscribe {
  const ref = doc(db, 'settings', 'branding');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_BRANDING);
        return;
      }
      const d = snap.data();
      onUpdate({
        orgNameEn: typeof d.orgNameEn === 'string' && d.orgNameEn.trim() ? d.orgNameEn : DEFAULT_ORG_NAME_EN,
        orgNameAr: typeof d.orgNameAr === 'string' && d.orgNameAr.trim() ? d.orgNameAr : DEFAULT_ORG_NAME_AR,
        logoDataUrl: typeof d.logoDataUrl === 'string' ? d.logoDataUrl : DEFAULT_LOGO_PATH,
        autoApproveUsers: Boolean(d.autoApproveUsers),
        departments:
          Array.isArray(d.departments) && d.departments.length > 0
            ? d.departments.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            : [...DEFAULT_DEPARTMENTS],
        updatedAt: toDate(d.updatedAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, 'settings/branding');
    }
  );
}

export async function saveBrandingSettings(
  settings: Omit<BrandingSettings, 'updatedAt'>
): Promise<void> {
  const path = 'settings/branding';
  const cleanedDepartments = settings.departments
    .map((d) => d.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 40);

  if (cleanedDepartments.length === 0) {
    cleanedDepartments.push(DEFAULT_DEPARTMENTS[0]);
  }

  try {
    await setDoc(doc(db, 'settings', 'branding'), {
      orgNameEn: settings.orgNameEn.trim().slice(0, 120) || DEFAULT_ORG_NAME_EN,
      orgNameAr: settings.orgNameAr.trim().slice(0, 120) || DEFAULT_ORG_NAME_AR,
      logoDataUrl: (settings.logoDataUrl || '').slice(0, 300000),
      autoApproveUsers: Boolean(settings.autoApproveUsers),
      departments: cleanedDepartments,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function ensureUserProfile(
  firebaseUser: User,
  registrationInfo?: { displayName?: string; department?: string }
): Promise<UserProfile> {
  const userPath = `users/${firebaseUser.uid}`;
  const userRef = doc(db, 'users', firebaseUser.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const d = existingSnap.data();
    return {
      uid: d.uid,
      displayName: d.displayName,
      email: d.email,
      photoURL: d.photoURL || '',
      role: d.role as UserRole,
      approved: Boolean(d.approved),
      department: d.department || '',
      createdAt: toDate(d.createdAt),
    };
  }

  // Check if this is the very first user in an empty database
  let bootstrapExists = false;
  try {
    const bootstrapSnap = await getDoc(doc(db, 'settings', 'bootstrap'));
    bootstrapExists = bootstrapSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/bootstrap');
  }

  let autoApprove = false;
  try {
    const brandingSnap = await getDoc(doc(db, 'settings', 'branding'));
    if (brandingSnap.exists()) {
      autoApprove = Boolean(brandingSnap.data().autoApproveUsers);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/branding');
  }

  const email = (firebaseUser.email || 'user@example.com').slice(0, 254);
  const fallbackName = email.split('@')[0] || 'User';
  const displayName = (
    registrationInfo?.displayName ||
    firebaseUser.displayName ||
    fallbackName
  )
    .trim()
    .slice(0, 120);
  const department = (registrationInfo?.department || '').trim().slice(0, 120);
  const photoURL = (firebaseUser.photoURL || '').slice(0, 1000);

  const isRuntimeOwner =
    email.toLowerCase() === 'rm3.lab.kafr.gabal@gmail.com' && firebaseUser.emailVerified;

  if (!bootstrapExists) {
    // Atomic first-admin bootstrap
    const batch = writeBatch(db);
    const profilePayload = {
      uid: firebaseUser.uid,
      displayName,
      email,
      photoURL,
      role: 'admin' as UserRole,
      approved: true,
      department,
      createdAt: serverTimestamp(),
    };
    batch.set(userRef, profilePayload);
    batch.set(doc(db, 'settings', 'bootstrap'), {
      initialized: true,
      firstAdminUid: firebaseUser.uid,
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      return { ...profilePayload, createdAt: new Date() };
    } catch (error) {
      // If race condition happened and bootstrap was created simultaneously, fall back to standard creation
      const checkAgain = await getDoc(doc(db, 'settings', 'bootstrap'));
      if (!checkAgain.exists()) {
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
    }
  }

  const role: UserRole = isRuntimeOwner ? 'admin' : 'reporter';
  const approved: boolean = isRuntimeOwner ? true : autoApprove;

  const profilePayload = {
    uid: firebaseUser.uid,
    displayName,
    email,
    photoURL,
    role,
    approved,
    department,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, profilePayload);
    return { ...profilePayload, createdAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }
}

export function subscribeUserProfile(
  uid: string,
  onUpdate: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const d = snap.data();
      onUpdate({
        uid: d.uid,
        displayName: d.displayName,
        email: d.email,
        photoURL: d.photoURL || '',
        role: d.role as UserRole,
        approved: Boolean(d.approved),
        department: d.department || '',
        createdAt: toDate(d.createdAt),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAllUsers(onUpdate: (users: UserProfile[]) => void): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items: UserProfile[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: d.uid,
          displayName: d.displayName,
          email: d.email,
          photoURL: d.photoURL || '',
          role: d.role as UserRole,
          approved: Boolean(d.approved),
          department: d.department || '',
          createdAt: toDate(d.createdAt),
        };
      });
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function updateUserAccess(
  uid: string,
  updates: Partial<Pick<UserProfile, 'approved' | 'role' | 'department'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeRisks(
  onUpdate: (risks: RiskRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = 'risks';
  // Filter matches firestore.rules list rule; sorting happens client-side to avoid composite index requirements
  const q = query(collection(db, 'risks'), where('status', 'in', ALL_RISK_STATUSES));
  return onSnapshot(
    q,
    (snap) => {
      const items: RiskRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          riskCode: d.riskCode,
          title: d.title,
          description: d.description || '',
          department: d.department,
          location: d.location,
          category: d.category as RiskCategory,
          status: d.status as RiskStatus,
          photoDataUrl: d.photoDataUrl || '',
          nextReviewDate: d.nextReviewDate,
          createdByUid: d.createdByUid,
          createdByName: d.createdByName,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
          initialEval: {
            ...d.initialEval,
            evaluatedAt: toDate(d.initialEval?.evaluatedAt),
          },
          currentEval: {
            ...d.currentEval,
            evaluatedAt: toDate(d.currentEval?.evaluatedAt),
          },
          averageEval: d.averageEval
            ? {
                ...d.averageEval,
                updatedAt: toDate(d.averageEval.updatedAt),
              }
            : undefined,
        };
      });
      items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeRiskEvaluations(
  riskId: string,
  onUpdate: (evaluations: RiskEvaluation[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `risks/${riskId}/evaluations`;
  const q = query(
    collection(db, 'risks', riskId, 'evaluations'),
    where('stage', 'in', ALL_EVAL_STAGES)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: RiskEvaluation[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          stage: d.stage as EvalStage,
          severityPeople: d.severityPeople as ScaleScore,
          severityProperty: d.severityProperty as ScaleScore,
          severityFinal: d.severityFinal as ScaleScore,
          likelihood: d.likelihood as ScaleScore,
          score: d.score,
          tier: d.tier,
          notes: d.notes || '',
          nextReviewDate: d.nextReviewDate,
          evaluatedByUid: d.evaluatedByUid,
          evaluatedByName: d.evaluatedByName,
          evaluatedAt: toDate(d.evaluatedAt),
        };
      });
      items.sort((a, b) => (b.evaluatedAt?.getTime() ?? 0) - (a.evaluatedAt?.getTime() ?? 0));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeRiskActions(
  riskId: string,
  onUpdate: (actions: MitigationAction[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `risks/${riskId}/actions`;
  const q = query(
    collection(db, 'risks', riskId, 'actions'),
    where('status', 'in', ALL_ACTION_STATUSES)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: MitigationAction[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          controlMeasure: d.controlMeasure,
          controlType: d.controlType as ControlType | undefined,
          assignedToName: d.assignedToName,
          dueDate: d.dueDate,
          status: d.status as ActionStatus,
          evidencePhotoDataUrl: d.evidencePhotoDataUrl || '',
          completedAt: toDate(d.completedAt),
          createdByUid: d.createdByUid,
          createdAt: toDate(d.createdAt),
        };
      });
      items.sort((a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeRiskRatings(
  riskId: string,
  onUpdate: (ratings: RiskRating[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = `risks/${riskId}/ratings`;
  const q = query(
    collection(db, 'risks', riskId, 'ratings'),
    where('tier', 'in', ALL_RISK_TIERS)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: RiskRating[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          uid: d.uid,
          evaluatorName: d.evaluatorName,
          evaluatorDepartment: d.evaluatorDepartment || '',
          severityPeople: d.severityPeople as ScaleScore,
          severityProperty: d.severityProperty as ScaleScore,
          severityFinal: d.severityFinal as ScaleScore,
          likelihood: d.likelihood as ScaleScore,
          score: d.score,
          tier: d.tier as RiskTier,
          notes: d.notes || '',
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });
      items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export interface CreateRiskInput {
  riskCode: string;
  title: string;
  description: string;
  department: string;
  location: string;
  category: RiskCategory;
  nextReviewDate: string;
  photoDataUrl: string;
  severityPeople: ScaleScore;
  severityProperty: ScaleScore;
  likelihood: ScaleScore;
  initialNotes: string;
  initialAction?: {
    controlMeasure: string;
    controlType?: ControlType;
    assignedToName: string;
    dueDate: string;
  } | null;
}

export async function createRiskWithInitialEval(
  input: CreateRiskInput,
  actor: UserProfile
): Promise<RiskRecord> {
  const riskId = generateDocId('risk');
  const evalId = generateDocId('eval');
  const path = `risks/${riskId}`;

  const evalCalc = calculateEvaluation(
    input.severityPeople,
    input.severityProperty,
    input.likelihood
  );
  const avgCalc = computeAverageEvaluation([evalCalc]);
  const nowTs = serverTimestamp();
  const localNow = new Date();

  const evalSummaryPayload = {
    ...evalCalc,
    evaluatedAt: nowTs,
  };

  const averageEvalPayload = {
    ...avgCalc,
    updatedAt: nowTs,
  };

  const title = input.title.trim().slice(0, 200);
  const description = input.description.trim().slice(0, 3000);
  const department = input.department.trim().slice(0, 120);
  const location = input.location.trim().slice(0, 200);
  const photoDataUrl = (input.photoDataUrl || '').slice(0, 360000);
  const actorName = actor.displayName.slice(0, 120);
  const actorDept = (actor.department || '').slice(0, 120);
  const notes = input.initialNotes.trim().slice(0, 2000);

  // Read current max code from server so counter always starts strictly above existing risks
  let existingMaxNum = 1000;
  try {
    const existingRisksSnap = await getDocs(
      query(collection(db, 'risks'), where('status', 'in', ALL_RISK_STATUSES))
    );
    const existingCodes = existingRisksSnap.docs.map((d) => ({
      riskCode: String(d.data().riskCode || ''),
    }));
    existingMaxNum = getMaxRiskCodeNumber(existingCodes);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'risks');
  }

  const counterRef = doc(db, 'settings', 'counters');

  try {
    const allocatedCode = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const currentCounter =
        counterSnap.exists() && typeof counterSnap.data().lastRiskNumber === 'number'
          ? counterSnap.data().lastRiskNumber
          : 1000;
      const nextNum = Math.max(currentCounter, existingMaxNum, 1000) + 1;
      const nextCode = `RSK-${nextNum}`;

      tx.set(counterRef, {
        lastRiskNumber: nextNum,
        updatedAt: nowTs,
      });

      tx.set(doc(db, 'risks', riskId), {
        riskCode: nextCode,
        title,
        description,
        department,
        location,
        category: input.category,
        status: 'open' as RiskStatus,
        photoDataUrl,
        nextReviewDate: input.nextReviewDate,
        createdByUid: actor.uid,
        createdByName: actorName,
        createdAt: nowTs,
        updatedAt: nowTs,
        initialEval: evalSummaryPayload,
        currentEval: evalSummaryPayload,
        averageEval: averageEvalPayload,
      });

      // Record creator's initial rating inside the team ratings subcollection for consensus averaging
      tx.set(doc(db, 'risks', riskId, 'ratings', actor.uid), {
        uid: actor.uid,
        evaluatorName: actorName,
        evaluatorDepartment: actorDept,
        ...evalCalc,
        notes,
        createdAt: nowTs,
        updatedAt: nowTs,
      });

      tx.set(doc(db, 'risks', riskId, 'evaluations', evalId), {
        stage: 'initial' as EvalStage,
        ...evalCalc,
        notes,
        nextReviewDate: input.nextReviewDate,
        evaluatedByUid: actor.uid,
        evaluatedByName: actorName,
        evaluatedAt: nowTs,
      });

      if (
        input.initialAction &&
        input.initialAction.controlMeasure.trim() &&
        input.initialAction.assignedToName.trim() &&
        input.initialAction.dueDate
      ) {
        const actionId = generateDocId('act');
        tx.set(doc(db, 'risks', riskId, 'actions', actionId), {
          controlMeasure: input.initialAction.controlMeasure.trim().slice(0, 500),
          ...(input.initialAction.controlType
            ? { controlType: input.initialAction.controlType }
            : {}),
          assignedToName: input.initialAction.assignedToName.trim().slice(0, 120),
          dueDate: input.initialAction.dueDate,
          status: 'pending' as ActionStatus,
          evidencePhotoDataUrl: '',
          completedAt: null,
          createdByUid: actor.uid,
          createdAt: nowTs,
        });
      }

      return nextCode;
    });

    return {
      id: riskId,
      riskCode: allocatedCode,
      title,
      description,
      department,
      location,
      category: input.category,
      status: 'open',
      photoDataUrl,
      nextReviewDate: input.nextReviewDate,
      createdByUid: actor.uid,
      createdByName: actorName,
      createdAt: localNow,
      updatedAt: localNow,
      initialEval: { ...evalCalc, evaluatedAt: localNow },
      currentEval: { ...evalCalc, evaluatedAt: localNow },
      averageEval: { ...avgCalc, updatedAt: localNow },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitTeamRating(
  riskId: string,
  input: {
    severityPeople: ScaleScore;
    severityProperty: ScaleScore;
    likelihood: ScaleScore;
    notes: string;
  },
  actor: UserProfile
): Promise<{ rating: RiskRating; averageEval: AverageEvalSummary }> {
  const path = `risks/${riskId}/ratings/${actor.uid}`;
  const ratingsCol = collection(db, 'risks', riskId, 'ratings');
  const ratingRef = doc(db, 'risks', riskId, 'ratings', actor.uid);

  const calc = calculateEvaluation(
    input.severityPeople,
    input.severityProperty,
    input.likelihood
  );
  const nowTs = serverTimestamp();
  const localNow = new Date();
  const evaluatorName = actor.displayName.slice(0, 120);
  const evaluatorDepartment = (actor.department || '').slice(0, 120);
  const notes = input.notes.trim().slice(0, 2000);

  let existingSnap;
  try {
    existingSnap = await getDocs(query(ratingsCol, where('tier', 'in', ALL_RISK_TIERS)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `risks/${riskId}/ratings`);
  }

  let hasExistingSelf = false;
  let existingCreatedAt: Date | null = null;
  const mergedForAvg: Pick<
    RiskRating,
    'severityPeople' | 'severityProperty' | 'severityFinal' | 'likelihood' | 'score'
  >[] = [];

  existingSnap.docs.forEach((docSnap) => {
    const d = docSnap.data();
    if (docSnap.id === actor.uid) {
      hasExistingSelf = true;
      existingCreatedAt = toDate(d.createdAt);
      return;
    }
    mergedForAvg.push({
      severityPeople: d.severityPeople as ScaleScore,
      severityProperty: d.severityProperty as ScaleScore,
      severityFinal: d.severityFinal as ScaleScore,
      likelihood: d.likelihood as ScaleScore,
      score: d.score,
    });
  });

  mergedForAvg.push(calc);
  const avgCalc = computeAverageEvaluation(mergedForAvg);

  const batch = writeBatch(db);
  if (hasExistingSelf) {
    batch.update(ratingRef, {
      evaluatorName,
      evaluatorDepartment,
      ...calc,
      notes,
      updatedAt: nowTs,
    });
  } else {
    batch.set(ratingRef, {
      uid: actor.uid,
      evaluatorName,
      evaluatorDepartment,
      ...calc,
      notes,
      createdAt: nowTs,
      updatedAt: nowTs,
    });
  }

  batch.update(doc(db, 'risks', riskId), {
    averageEval: {
      ...avgCalc,
      updatedAt: nowTs,
    },
    updatedAt: nowTs,
  });

  try {
    await batch.commit();
    return {
      rating: {
        id: actor.uid,
        uid: actor.uid,
        evaluatorName,
        evaluatorDepartment,
        ...calc,
        notes,
        createdAt: existingCreatedAt ?? localNow,
        updatedAt: localNow,
      },
      averageEval: {
        ...avgCalc,
        updatedAt: localNow,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function logRiskReEvaluation(
  riskId: string,
  input: {
    stage: 'followup' | 'residual';
    severityPeople: ScaleScore;
    severityProperty: ScaleScore;
    likelihood: ScaleScore;
    notes: string;
    nextReviewDate: string;
    nextStatus?: RiskStatus;
  },
  actor: UserProfile
): Promise<void> {
  const evalId = generateDocId('eval');
  const path = `risks/${riskId}/evaluations/${evalId}`;
  const evalCalc = calculateEvaluation(
    input.severityPeople,
    input.severityProperty,
    input.likelihood
  );
  const nowTs = serverTimestamp();

  const batch = writeBatch(db);
  batch.set(doc(db, 'risks', riskId, 'evaluations', evalId), {
    stage: input.stage,
    ...evalCalc,
    notes: input.notes.trim().slice(0, 2000),
    nextReviewDate: input.nextReviewDate,
    evaluatedByUid: actor.uid,
    evaluatedByName: actor.displayName.slice(0, 120),
    evaluatedAt: nowTs,
  });

  const riskUpdate: Record<string, unknown> = {
    currentEval: {
      ...evalCalc,
      evaluatedAt: nowTs,
    },
    nextReviewDate: input.nextReviewDate,
    updatedAt: nowTs,
  };
  if (input.nextStatus) {
    riskUpdate.status = input.nextStatus;
  }

  batch.update(doc(db, 'risks', riskId), riskUpdate);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateRiskStatus(riskId: string, status: RiskStatus): Promise<void> {
  const path = `risks/${riskId}`;
  try {
    await updateDoc(doc(db, 'risks', riskId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRiskDetails(
  riskId: string,
  updates: {
    title: string;
    description: string;
    department: string;
    location: string;
    category: RiskCategory;
    nextReviewDate: string;
    photoDataUrl: string;
  }
): Promise<void> {
  const path = `risks/${riskId}`;
  try {
    await updateDoc(doc(db, 'risks', riskId), {
      title: updates.title.trim().slice(0, 200),
      description: updates.description.trim().slice(0, 3000),
      department: updates.department.trim().slice(0, 120),
      location: updates.location.trim().slice(0, 200),
      category: updates.category,
      nextReviewDate: updates.nextReviewDate,
      photoDataUrl: (updates.photoDataUrl || '').slice(0, 360000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addMitigationAction(
  riskId: string,
  input: {
    controlMeasure: string;
    controlType?: ControlType;
    assignedToName: string;
    dueDate: string;
  },
  actor: UserProfile
): Promise<void> {
  const actionId = generateDocId('act');
  const path = `risks/${riskId}/actions/${actionId}`;
  try {
    await setDoc(doc(db, 'risks', riskId, 'actions', actionId), {
      controlMeasure: input.controlMeasure.trim().slice(0, 500),
      ...(input.controlType ? { controlType: input.controlType } : {}),
      assignedToName: input.assignedToName.trim().slice(0, 120),
      dueDate: input.dueDate,
      status: 'pending' as ActionStatus,
      evidencePhotoDataUrl: '',
      completedAt: null,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMitigationAction(
  riskId: string,
  actionId: string,
  updates: {
    controlMeasure?: string;
    controlType?: ControlType;
    assignedToName?: string;
    dueDate?: string;
    status?: ActionStatus;
    evidencePhotoDataUrl?: string;
  }
): Promise<void> {
  const path = `risks/${riskId}/actions/${actionId}`;
  const payload: Record<string, unknown> = {};
  if (updates.controlMeasure !== undefined) {
    payload.controlMeasure = updates.controlMeasure.trim().slice(0, 500);
  }
  if (updates.controlType !== undefined) {
    payload.controlType = updates.controlType;
  }
  if (updates.assignedToName !== undefined) {
    payload.assignedToName = updates.assignedToName.trim().slice(0, 120);
  }
  if (updates.dueDate !== undefined) {
    payload.dueDate = updates.dueDate;
  }
  if (updates.evidencePhotoDataUrl !== undefined) {
    payload.evidencePhotoDataUrl = updates.evidencePhotoDataUrl.slice(0, 360000);
  }
  if (updates.status !== undefined) {
    payload.status = updates.status;
    payload.completedAt = updates.status === 'completed' ? serverTimestamp() : null;
  }

  try {
    await updateDoc(doc(db, 'risks', riskId, 'actions', actionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renumberDuplicateRiskCodes(
  fixes: DuplicateRiskCodeFix[]
): Promise<void> {
  if (fixes.length === 0) return;
  const nowTs = serverTimestamp();
  const batch = writeBatch(db);
  let highestNewNum = 1000;

  for (const fix of fixes) {
    batch.update(doc(db, 'risks', fix.id), {
      riskCode: fix.newCode,
      updatedAt: nowTs,
    });
    const parsed = parseRiskCodeNumber(fix.newCode);
    if (parsed !== null && parsed > highestNewNum) {
      highestNewNum = parsed;
    }
  }

  try {
    const counterRef = doc(db, 'settings', 'counters');
    const counterSnap = await getDoc(counterRef);
    const currentCounter =
      counterSnap.exists() && typeof counterSnap.data().lastRiskNumber === 'number'
        ? counterSnap.data().lastRiskNumber
        : 0;
    if (highestNewNum > currentCounter) {
      batch.set(counterRef, {
        lastRiskNumber: highestNewNum,
        updatedAt: nowTs,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'risks');
  }
}

export async function deleteRiskWithSubcollections(riskId: string): Promise<void> {
  const path = `risks/${riskId}`;
  try {
    const [evalSnap, actionSnap, ratingSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'risks', riskId, 'evaluations'), where('stage', 'in', ALL_EVAL_STAGES))
      ),
      getDocs(
        query(collection(db, 'risks', riskId, 'actions'), where('status', 'in', ALL_ACTION_STATUSES))
      ),
      getDocs(
        query(collection(db, 'risks', riskId, 'ratings'), where('tier', 'in', ALL_RISK_TIERS))
      ),
    ]);

    const batch = writeBatch(db);
    evalSnap.docs.forEach((d) => batch.delete(d.ref));
    actionSnap.docs.forEach((d) => batch.delete(d.ref));
    ratingSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'risks', riskId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleRisksToFirestore(actor: UserProfile): Promise<void> {
  const seeds = getSampleRiskSeeds();
  const nowTs = serverTimestamp();

  // Compute starting sequence strictly above all existing risks & counter so seeding never duplicates RSK-1001
  let seqNum = 1000;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'risks'), where('status', 'in', ALL_RISK_STATUSES))
    );
    const existingMax = getMaxRiskCodeNumber(
      existingSnap.docs.map((d) => ({ riskCode: String(d.data().riskCode || '') }))
    );
    const counterSnap = await getDoc(doc(db, 'settings', 'counters'));
    const counterVal =
      counterSnap.exists() && typeof counterSnap.data().lastRiskNumber === 'number'
        ? counterSnap.data().lastRiskNumber
        : 1000;
    seqNum = Math.max(existingMax, counterVal, 1000);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'risks');
  }

  for (const seed of seeds) {
    seqNum += 1;
    const allocatedCode = `RSK-${seqNum}`;
    const riskId = generateDocId('risk');
    const initialCalc = calculateEvaluation(
      seed.initial.severityPeople,
      seed.initial.severityProperty,
      seed.initial.likelihood
    );
    const currentCalc = seed.followup
      ? calculateEvaluation(
          seed.followup.severityPeople,
          seed.followup.severityProperty,
          seed.followup.likelihood
        )
      : initialCalc;
    const avgCalc = computeAverageEvaluation([currentCalc]);

    const batch = writeBatch(db);

    batch.set(doc(db, 'risks', riskId), {
      riskCode: allocatedCode,
      title: seed.title,
      description: seed.description,
      department: seed.department,
      location: seed.location,
      category: seed.category,
      status: seed.status,
      photoDataUrl: '',
      nextReviewDate: seed.nextReviewDate,
      createdByUid: actor.uid,
      createdByName: actor.displayName.slice(0, 120),
      createdAt: nowTs,
      updatedAt: nowTs,
      initialEval: { ...initialCalc, evaluatedAt: nowTs },
      currentEval: { ...currentCalc, evaluatedAt: nowTs },
      averageEval: { ...avgCalc, updatedAt: nowTs },
    });

    batch.set(doc(db, 'risks', riskId, 'ratings', actor.uid), {
      uid: actor.uid,
      evaluatorName: actor.displayName.slice(0, 120),
      evaluatorDepartment: (actor.department || '').slice(0, 120),
      ...currentCalc,
      notes: seed.followup ? seed.followup.notes : seed.initial.notes,
      createdAt: nowTs,
      updatedAt: nowTs,
    });

    batch.set(doc(db, 'risks', riskId, 'evaluations', generateDocId('eval')), {
      stage: 'initial' as EvalStage,
      ...initialCalc,
      notes: seed.initial.notes,
      nextReviewDate: seed.nextReviewDate,
      evaluatedByUid: actor.uid,
      evaluatedByName: actor.displayName.slice(0, 120),
      evaluatedAt: nowTs,
    });

    if (seed.followup) {
      batch.set(doc(db, 'risks', riskId, 'evaluations', generateDocId('eval')), {
        stage: seed.followup.stage,
        ...currentCalc,
        notes: seed.followup.notes,
        nextReviewDate: seed.nextReviewDate,
        evaluatedByUid: actor.uid,
        evaluatedByName: actor.displayName.slice(0, 120),
        evaluatedAt: nowTs,
      });
    }

    for (const act of seed.actions) {
      batch.set(doc(db, 'risks', riskId, 'actions', generateDocId('act')), {
        controlMeasure: act.controlMeasure,
        assignedToName: act.assignedToName,
        dueDate: act.dueDate,
        status: act.status,
        evidencePhotoDataUrl: '',
        completedAt: act.status === 'completed' ? nowTs : null,
        createdByUid: actor.uid,
        createdAt: nowTs,
      });
    }

    batch.set(doc(db, 'settings', 'counters'), {
      lastRiskNumber: seqNum,
      updatedAt: nowTs,
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `risks/${riskId}`);
    }
  }
}

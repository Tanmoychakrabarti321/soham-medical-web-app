import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isOfflineFirestoreError,
  OperationType,
  resetFirestoreNetwork,
} from './firebase';
import {
  computeAgeGroup,
  deriveSpecimenTypes,
  scanOrderFlags,
} from './hematologyEngine';
import {
  DEPARTMENT_ID,
  getOrderServiceCategory,
  hasFirstVerification,
  hasFullAccessRole,
  isConsultantRole,
  normalizeStaffRole,
  requiresDualConsultantSignOff,
  SERVICE_META,
  STAFF_ROLE_META,
  type AgeUnit,
  type AuditLog,
  type CriticalAlert,
  type LabOrder,
  type OrderPriority,
  type OrderResults,
  type OrderStatus,
  type PanelKey,
  type Patient,
  type PatientSex,
  type ServiceCategory,
  type StaffProfile,
  type StaffRole,
  type WorkflowMeta,
} from '../types/lis';

function getAuthUid(fallbackUid: string): string {
  return auth.currentUser?.uid || fallbackUid;
}

function hydrateStaffProfile(raw: Record<string, unknown>): StaffProfile {
  const role = normalizeStaffRole(raw.role);
  const meta = STAFF_ROLE_META[role];
  return {
    uid: String(raw.uid ?? ''),
    departmentId: DEPARTMENT_ID,
    displayName: String(raw.displayName ?? 'Lab Staff'),
    role,
    designation: String(raw.designation ?? meta.defaultDesignation),
    employeeId: String(raw.employeeId ?? ''),
    medicalRegNo: String(raw.medicalRegNo ?? ''),
    unitSection: String(raw.unitSection ?? meta.defaultSection),
    shift: String(raw.shift ?? 'Day Duty (08:00–16:00)'),
    contactExtension: String(raw.contactExtension ?? ''),
    isManagedProfile: Boolean(raw.isManagedProfile),
    active: raw.active !== false,
    createdAt: (raw.createdAt as Timestamp) ?? Timestamp.now(),
    updatedAt: (raw.updatedAt as Timestamp) ?? Timestamp.now(),
  };
}

function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${stamp}${rand}`;
}

export function generateAccessionId(
  serviceCategory: ServiceCategory = 'hematology',
  requestedPanels: PanelKey[] = [],
): string {
  const yr = new Date().getFullYear().toString();
  const yrShort = yr.slice(-2);
  const num = Math.floor(100 + Math.random() * 899);
  if (serviceCategory === 'histopathology' || requestedPanels.includes('bmb')) {
    return `H-${num}-${yr}`;
  }
  if (requestedPanels.includes('bma')) {
    return `BM-${num}-${yr}`;
  }
  if (serviceCategory === 'cytopathology') {
    return `CYT-${yrShort}-${Math.floor(1000 + Math.random() * 8999)}`;
  }
  if (serviceCategory === 'clinical_pathology') {
    return `CP-${yrShort}-${Math.floor(1000 + Math.random() * 8999)}`;
  }
  return `HEM-${yrShort}-${Math.floor(10000 + Math.random() * 89999)}`;
}

export function generateUhid(): string {
  const yr = new Date().getFullYear().toString().slice(-2);
  const num = Math.floor(10000 + Math.random() * 89999);
  return `PGICH-${yr}-${num}`;
}

export function generateVerificationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'PGV-';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// -----------------------------------------------------------------------------
// Staff Profile & 4-Role RBAC Operations
// -----------------------------------------------------------------------------
async function getDocWithRetry(ref: ReturnType<typeof doc>) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await getDoc(ref);
    } catch (err) {
      lastError = err;
      if (isOfflineFirestoreError(err) && attempt < 2) {
        await resetFirestoreNetwork();
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

export async function fetchExistingStaffProfile(
  user: User,
): Promise<StaffProfile | null> {
  const profilePath = `staffProfiles/${user.uid}`;
  const profileRef = doc(db, 'staffProfiles', user.uid);
  const privateRef = doc(db, 'staffProfiles', user.uid, 'private', 'info');

  try {
    const snap = await getDocWithRetry(profileRef);
    if (!snap.exists()) {
      return null;
    }

    const raw = snap.data() as Record<string, unknown>;
    let hydrated = hydrateStaffProfile(raw);

    const isSohamAccount =
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() ||
      hydrated.displayName.toLowerCase().includes('soham das');

    if (isSohamAccount && raw.roleSetToJrV1 !== true) {
      const nextName =
        hydrated.displayName.toLowerCase().includes('soham')
          ? 'Dr. Soham Das'
          : hydrated.displayName;
      const nextEmpId =
        hydrated.employeeId && !hydrated.employeeId.startsWith('PGICH-CON')
          ? hydrated.employeeId
          : 'PGICH-JR-001';
      await updateDoc(profileRef, {
        displayName: nextName,
        role: 'junior_resident',
        designation: STAFF_ROLE_META.junior_resident.defaultDesignation,
        employeeId: nextEmpId,
        unitSection: STAFF_ROLE_META.junior_resident.defaultSection,
        roleSetToJrV1: true,
        updatedAt: serverTimestamp(),
      });
      hydrated = {
        ...hydrated,
        displayName: nextName,
        role: 'junior_resident',
        designation: STAFF_ROLE_META.junior_resident.defaultDesignation,
        employeeId: nextEmpId,
        unitSection: STAFF_ROLE_META.junior_resident.defaultSection,
      };
    } else if (raw.role !== hydrated.role) {
      await updateDoc(profileRef, {
        role: hydrated.role,
        updatedAt: serverTimestamp(),
      });
    }

    if (user.email || user.phoneNumber) {
      const privatePayload: Record<string, unknown> = {
        uid: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (user.email) {
        privatePayload.email = sanitizeStr(user.email, 200);
      }
      if (user.phoneNumber) {
        privatePayload.phoneNumber = sanitizeStr(user.phoneNumber, 32);
      }
      await setDoc(privateRef, privatePayload, { merge: true });
    }

    return hydrated;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }
}

export async function completeStaffSignup(
  user: User,
  input: {
    displayName: string;
    role: StaffRole;
    designation: string;
    employeeId: string;
    medicalRegNo: string;
    unitSection: string;
    shift: string;
    contactExtension: string;
  },
  existingProfile: StaffProfile | null = null,
): Promise<StaffProfile> {
  const profilePath = `staffProfiles/${user.uid}`;
  const profileRef = doc(db, 'staffProfiles', user.uid);
  const privateRef = doc(db, 'staffProfiles', user.uid, 'private', 'info');
  const meta = STAFF_ROLE_META[input.role];

  const cleanDisplayName = sanitizeStr(input.displayName, 120);
  const cleanDesignation = sanitizeStr(input.designation || meta.defaultDesignation, 120);
  const cleanEmployeeId = sanitizeStr(input.employeeId, 48);
  const cleanMedicalRegNo = sanitizeStr(input.medicalRegNo, 64);
  const cleanUnitSection = sanitizeStr(input.unitSection || meta.defaultSection, 80);
  const cleanShift = sanitizeStr(input.shift || 'Day Duty (08:00–16:00)', 40);
  const cleanContactExtension = sanitizeStr(input.contactExtension, 32);

  try {
    let exists = Boolean(existingProfile);
    if (!existingProfile) {
      const existingSnap = await getDocWithRetry(profileRef);
      exists = existingSnap.exists();
    }

    const commitProfile = async () => {
      const batch = writeBatch(db);

      if (exists) {
        batch.update(profileRef, {
          displayName: cleanDisplayName,
          role: input.role,
          designation: cleanDesignation,
          employeeId: cleanEmployeeId,
          medicalRegNo: cleanMedicalRegNo,
          unitSection: cleanUnitSection,
          shift: cleanShift,
          contactExtension: cleanContactExtension,
          roleSetToJrV1: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(profileRef, {
          uid: user.uid,
          departmentId: DEPARTMENT_ID,
          displayName: cleanDisplayName,
          role: input.role,
          designation: cleanDesignation,
          employeeId: cleanEmployeeId,
          medicalRegNo: cleanMedicalRegNo,
          unitSection: cleanUnitSection,
          shift: cleanShift,
          contactExtension: cleanContactExtension,
          isManagedProfile: false,
          roleSetToJrV1: true,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const privatePayload: Record<string, unknown> = {
        uid: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (user.email) {
        privatePayload.email = sanitizeStr(user.email, 200);
      }
      if (user.phoneNumber) {
        privatePayload.phoneNumber = sanitizeStr(user.phoneNumber, 32);
      }
      batch.set(privateRef, privatePayload, { merge: true });

      await batch.commit();
    };

    try {
      await commitProfile();
    } catch (err) {
      if (isOfflineFirestoreError(err)) {
        await resetFirestoreNetwork();
        await new Promise((resolve) => setTimeout(resolve, 700));
        await commitProfile();
      } else {
        throw err;
      }
    }

    const now = Timestamp.now();
    return {
      uid: user.uid,
      departmentId: DEPARTMENT_ID,
      displayName: cleanDisplayName,
      role: input.role,
      designation: cleanDesignation,
      employeeId: cleanEmployeeId,
      medicalRegNo: cleanMedicalRegNo,
      unitSection: cleanUnitSection,
      shift: cleanShift,
      contactExtension: cleanContactExtension,
      isManagedProfile: existingProfile?.isManagedProfile ?? false,
      active: existingProfile?.active ?? true,
      createdAt: existingProfile?.createdAt ?? now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function updateOwnStaffDetails(
  uid: string,
  updates: {
    displayName: string;
    designation: string;
    medicalRegNo: string;
    employeeId?: string;
    unitSection?: string;
    shift?: string;
    contactExtension?: string;
  },
): Promise<void> {
  const path = `staffProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'staffProfiles', uid), {
      displayName: sanitizeStr(updates.displayName, 120),
      designation: sanitizeStr(updates.designation, 120),
      medicalRegNo: sanitizeStr(updates.medicalRegNo, 64),
      employeeId: sanitizeStr(updates.employeeId ?? '', 48),
      unitSection: sanitizeStr(updates.unitSection ?? '', 80),
      shift: sanitizeStr(updates.shift ?? '', 40),
      contactExtension: sanitizeStr(updates.contactExtension ?? '', 32),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateStaffMember(
  staffUid: string,
  updates: {
    displayName?: string;
    role: StaffRole;
    designation: string;
    medicalRegNo: string;
    employeeId?: string;
    unitSection?: string;
    shift?: string;
    contactExtension?: string;
    active: boolean;
  },
): Promise<void> {
  const path = `staffProfiles/${staffUid}`;
  const payload: Record<string, unknown> = {
    role: updates.role,
    designation: sanitizeStr(updates.designation, 120),
    medicalRegNo: sanitizeStr(updates.medicalRegNo, 64),
    active: updates.active,
    updatedAt: serverTimestamp(),
  };
  if (updates.displayName !== undefined) {
    payload.displayName = sanitizeStr(updates.displayName, 120);
  }
  if (updates.employeeId !== undefined) {
    payload.employeeId = sanitizeStr(updates.employeeId, 48);
  }
  if (updates.unitSection !== undefined) {
    payload.unitSection = sanitizeStr(updates.unitSection, 80);
  }
  if (updates.shift !== undefined) {
    payload.shift = sanitizeStr(updates.shift, 40);
  }
  if (updates.contactExtension !== undefined) {
    payload.contactExtension = sanitizeStr(updates.contactExtension, 32);
  }

  try {
    await updateDoc(doc(db, 'staffProfiles', staffUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createManagedStaffProfile(input: {
  displayName: string;
  role: StaffRole;
  designation: string;
  employeeId: string;
  medicalRegNo: string;
  unitSection: string;
  shift: string;
  contactExtension: string;
}): Promise<StaffProfile> {
  const uid = makeShortId('STF');
  const path = `staffProfiles/${uid}`;
  const meta = STAFF_ROLE_META[input.role];
  const payload = {
    uid,
    departmentId: DEPARTMENT_ID,
    displayName: sanitizeStr(input.displayName, 120),
    role: input.role,
    designation: sanitizeStr(input.designation || meta.defaultDesignation, 120),
    employeeId: sanitizeStr(input.employeeId, 48),
    medicalRegNo: sanitizeStr(input.medicalRegNo, 64),
    unitSection: sanitizeStr(input.unitSection || meta.defaultSection, 80),
    shift: sanitizeStr(input.shift || 'Day Duty (08:00–16:00)', 40),
    contactExtension: sanitizeStr(input.contactExtension, 32),
    isManagedProfile: true,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'staffProfiles', uid), payload);
    return {
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteManagedStaffProfile(staffUid: string): Promise<void> {
  const path = `staffProfiles/${staffUid}`;
  try {
    await deleteDoc(doc(db, 'staffProfiles', staffUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDepartmentStaffProfiles(): Promise<number> {
  const presets: {
    id: string;
    displayName: string;
    role: StaffRole;
    designation: string;
    employeeId: string;
    medicalRegNo: string;
    unitSection: string;
    shift: string;
    contactExtension: string;
  }[] = [
    {
      id: 'STF-PGICH-TECH-01',
      displayName: 'Rakesh Kumar Verma',
      role: 'technician',
      designation: 'Senior Laboratory Technician',
      employeeId: 'PGICH-TEC-104',
      medicalRegNo: 'UPSMF-MLT-8821',
      unitSection: 'Phlebotomy, Sample Collection & Report Dispatch Desk',
      shift: 'Morning (07:30–14:30)',
      contactExtension: 'Ext. 4112',
    },
    {
      id: 'STF-PGICH-JR-01',
      displayName: 'Dr. Ananya Deshmukh',
      role: 'junior_resident',
      designation: 'Junior Resident (MD Pathology)',
      employeeId: 'PGICH-JR-209',
      medicalRegNo: 'UPMC-JR-78214',
      unitSection: 'Automated Hematology & Coagulation Bench',
      shift: 'Day Duty (08:30–16:30)',
      contactExtension: 'Ext. 4118',
    },
    {
      id: 'STF-PGICH-SR-01',
      displayName: 'Dr. Siddharth Kulkarni',
      role: 'senior_resident',
      designation: 'Senior Resident (Hematopathology)',
      employeeId: 'PGICH-SR-315',
      medicalRegNo: 'UPMC-SR-61905',
      unitSection: 'Peripheral Smear Review & Pediatric Hem-Onc Desk',
      shift: 'Day / On-Call Rotation',
      contactExtension: 'Ext. 4124',
    },
    {
      id: 'STF-PGICH-CON-01',
      displayName: 'Dr. Savitri Singh',
      role: 'consultant',
      designation: 'Professor & Consultant Pathologist',
      employeeId: 'PGICH-CON-008',
      medicalRegNo: 'UPMC-CON-34118',
      unitSection: 'Department of Pathology — Final Sign-Out & Quality',
      shift: 'Consultant Duty (09:00–17:00)',
      contactExtension: 'Ext. 4102',
    },
  ];

  const batch = writeBatch(db);
  for (const item of presets) {
    batch.set(
      doc(db, 'staffProfiles', item.id),
      {
        uid: item.id,
        departmentId: DEPARTMENT_ID,
        displayName: item.displayName,
        role: item.role,
        designation: item.designation,
        employeeId: item.employeeId,
        medicalRegNo: item.medicalRegNo,
        unitSection: item.unitSection,
        shift: item.shift,
        contactExtension: item.contactExtension,
        isManagedProfile: true,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  try {
    await batch.commit();
    return presets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'staffProfiles/seed');
  }
}

export function subscribeStaffProfiles(
  onData: (profiles: StaffProfile[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'staffProfiles';
  const q = query(
    collection(db, path),
    where('departmentId', '==', DEPARTMENT_ID),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        hydrateStaffProfile(d.data() as Record<string, unknown>),
      );
      list.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

// -----------------------------------------------------------------------------
// Patient Operations
// -----------------------------------------------------------------------------
export function subscribePatients(
  onData: (patients: Patient[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'patients';
  const q = query(
    collection(db, path),
    where('departmentId', '==', DEPARTMENT_ID),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Patient, 'id'>) }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createPatientRecord(
  actor: StaffProfile,
  input: {
    uhid: string;
    fullName: string;
    ageValue: number;
    ageUnit: AgeUnit;
    sex: PatientSex;
    ward: string;
    referringDoctor: string;
    contactPhone: string;
  },
): Promise<Patient> {
  const id = makeShortId('PAT');
  const path = `patients/${id}`;
  const ageGroup = computeAgeGroup(input.ageValue, input.ageUnit, input.sex);

  const payload = {
    departmentId: DEPARTMENT_ID,
    uhid: sanitizeStr(input.uhid || generateUhid(), 40),
    fullName: sanitizeStr(input.fullName, 120),
    ageValue: Math.max(0, Math.min(150, Number(input.ageValue) || 0)),
    ageUnit: input.ageUnit,
    ageGroup,
    sex: input.sex,
    ward: sanitizeStr(input.ward, 80),
    referringDoctor: sanitizeStr(input.referringDoctor, 120),
    contactPhone: sanitizeStr(input.contactPhone, 24),
    createdByUid: getAuthUid(actor.uid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'patients', id), payload);
    return {
      id,
      ...payload,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePatientRecord(
  patientId: string,
  input: {
    uhid: string;
    fullName: string;
    ageValue: number;
    ageUnit: AgeUnit;
    sex: PatientSex;
    ward: string;
    referringDoctor: string;
    contactPhone: string;
  },
): Promise<void> {
  const path = `patients/${patientId}`;
  const ageGroup = computeAgeGroup(input.ageValue, input.ageUnit, input.sex);
  try {
    await updateDoc(doc(db, 'patients', patientId), {
      uhid: sanitizeStr(input.uhid, 40),
      fullName: sanitizeStr(input.fullName, 120),
      ageValue: Math.max(0, Math.min(150, Number(input.ageValue) || 0)),
      ageUnit: input.ageUnit,
      ageGroup,
      sex: input.sex,
      ward: sanitizeStr(input.ward, 80),
      referringDoctor: sanitizeStr(input.referringDoctor, 120),
      contactPhone: sanitizeStr(input.contactPhone, 24),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePatientRecord(patientId: string): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    await deleteDoc(doc(db, 'patients', patientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Lab Order & Specimen Tracking Operations
// -----------------------------------------------------------------------------
export function subscribeLabOrders(
  onData: (orders: LabOrder[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'labOrders';
  const q = query(
    collection(db, path),
    where('departmentId', '==', DEPARTMENT_ID),
    limit(120),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LabOrder, 'id'>) }));
      list.sort((a, b) => (b.orderedAt?.seconds ?? 0) - (a.orderedAt?.seconds ?? 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAuditLogs(
  onData: (logs: AuditLog[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'auditLogs';
  const q = query(
    collection(db, path),
    where('departmentId', '==', DEPARTMENT_ID),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

async function appendAuditLog(
  actor: StaffProfile,
  orderId: string,
  accessionId: string,
  action: string,
  summary: string,
): Promise<void> {
  const id = makeShortId('AUD');
  const path = `auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      departmentId: DEPARTMENT_ID,
      orderId,
      accessionId: sanitizeStr(accessionId, 40),
      action: sanitizeStr(action, 80),
      summary: sanitizeStr(summary, 300),
      actorUid: getAuthUid(actor.uid),
      actorName: sanitizeStr(actor.displayName, 120),
      actorRole: actor.role,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createLabOrder(
  actor: StaffProfile,
  patient: Patient,
  input: {
    serviceCategory?: ServiceCategory;
    priority: OrderPriority;
    requestedPanels: PanelKey[];
    clinicalHistory: string;
    markCollectedNow: boolean;
    initialResults?: OrderResults;
    workflowMeta?: WorkflowMeta;
  },
): Promise<LabOrder> {
  const id = makeShortId('ORD');
  const serviceCategory: ServiceCategory =
    input.serviceCategory ??
    getOrderServiceCategory({
      serviceCategory: input.serviceCategory,
      requestedPanels: input.requestedPanels,
    });
  const accessionId = generateAccessionId(serviceCategory, input.requestedPanels);
  const verificationCode = generateVerificationCode();
  const specimenTypes = deriveSpecimenTypes(input.requestedPanels);
  const initialStatus: OrderStatus = input.markCollectedNow ? 'collected' : 'registered';
  const path = `labOrders/${id}`;

  const nowTs = Timestamp.now();
  const payload = {
    departmentId: DEPARTMENT_ID,
    serviceCategory,
    accessionId,
    patientId: patient.id,
    patientSnapshot: {
      uhid: patient.uhid,
      fullName: patient.fullName,
      ageValue: patient.ageValue,
      ageUnit: patient.ageUnit,
      ageGroup: patient.ageGroup,
      sex: patient.sex,
      ward: patient.ward,
      referringDoctor: patient.referringDoctor,
    },
    priority: input.priority,
    requestedPanels: input.requestedPanels,
    specimenTypes,
    status: initialStatus,
    rejectionReason: '',
    clinicalHistory: sanitizeStr(input.clinicalHistory, 1000),
    workflowMeta: input.workflowMeta ?? {},
    results: input.initialResults ?? {},
    criticalAlert: {
      hasCritical: false,
      flaggedSummary: '',
      notifiedTo: '',
      notifiedAt: '',
      notes: '',
    },
    verificationCode,
    verifiedByUid: '',
    verifiedByName: '',
    verifiedByDesignation: '',
    verifiedByRegNo: '',
    secondVerifiedByUid: '',
    secondVerifiedByName: '',
    secondVerifiedByDesignation: '',
    secondVerifiedByRegNo: '',
    dispatchedAt: null,
    dispatchedByName: '',
    dispatchedTo: '',
    createdByUid: getAuthUid(actor.uid),
    orderedAt: serverTimestamp(),
    collectedAt: input.markCollectedNow ? nowTs : null,
    receivedAt: null,
    grossedAt: null,
    stainedAt: null,
    completedAt: null,
    verifiedAt: null,
    secondVerifiedAt: null,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'labOrders', id), payload);
    await appendAuditLog(
      actor,
      id,
      accessionId,
      'ORDER_CREATED',
      `Accessioned ${SERVICE_META[serviceCategory].label} (${input.requestedPanels.join(', ').toUpperCase()}) for ${patient.fullName} (${patient.uhid}).`,
    );
    return {
      id,
      ...payload,
      orderedAt: nowTs,
      updatedAt: nowTs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderLifecycleStatus(
  actor: StaffProfile,
  order: LabOrder,
  nextStatus:
    | 'collected'
    | 'received'
    | 'grossing'
    | 'staining'
    | 'in_analysis'
    | 'reporting'
    | 'rejected',
  rejectionReason = '',
  workflowMeta?: WorkflowMeta,
): Promise<void> {
  const path = `labOrders/${order.id}`;
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (nextStatus === 'collected') {
    updatePayload.collectedAt = Timestamp.now();
  } else if (nextStatus === 'received') {
    if (!order.collectedAt) updatePayload.collectedAt = Timestamp.now();
    updatePayload.receivedAt = Timestamp.now();
  } else if (nextStatus === 'grossing') {
    if (!order.collectedAt) updatePayload.collectedAt = Timestamp.now();
    if (!order.receivedAt) updatePayload.receivedAt = Timestamp.now();
    updatePayload.grossedAt = Timestamp.now();
  } else if (nextStatus === 'staining') {
    if (!order.collectedAt) updatePayload.collectedAt = Timestamp.now();
    if (!order.receivedAt) updatePayload.receivedAt = Timestamp.now();
    updatePayload.stainedAt = Timestamp.now();
  } else if (nextStatus === 'in_analysis' || nextStatus === 'reporting') {
    if (!order.collectedAt) updatePayload.collectedAt = Timestamp.now();
    if (!order.receivedAt) updatePayload.receivedAt = Timestamp.now();
  } else if (nextStatus === 'rejected') {
    updatePayload.rejectionReason = sanitizeStr(rejectionReason || 'Sample hemolyzed / clotted', 300);
  }

  if (workflowMeta) {
    updatePayload.workflowMeta = workflowMeta;
  }

  try {
    await updateDoc(doc(db, 'labOrders', order.id), updatePayload);
    await appendAuditLog(
      actor,
      order.id,
      order.accessionId,
      `STATUS_${nextStatus.toUpperCase()}`,
      nextStatus === 'rejected'
        ? `Sample rejected: ${sanitizeStr(rejectionReason, 180)}`
        : `Transitioned sample to ${nextStatus.replace('_', ' ')}.`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveWorkbenchResults(
  actor: StaffProfile,
  order: LabOrder,
  results: OrderResults,
  criticalAlert: CriticalAlert,
  submitForVerification: boolean,
  options?: {
    workflowMeta?: WorkflowMeta;
    nextStatusOverride?: OrderStatus;
    auditSummary?: string;
  },
): Promise<void> {
  const path = `labOrders/${order.id}`;
  const scan = scanOrderFlags(results, order.patientSnapshot.ageGroup);
  const mergedCritical: CriticalAlert = {
    hasCritical: scan.hasCritical,
    flaggedSummary: sanitizeStr(scan.criticalItems.join('; '), 400),
    notifiedTo: sanitizeStr(criticalAlert.notifiedTo, 120),
    notifiedAt: sanitizeStr(criticalAlert.notifiedAt, 64),
    notes: sanitizeStr(criticalAlert.notes, 400),
  };

  const cat = getOrderServiceCategory(order);
  const defaultDraftStatus: OrderStatus =
    cat === 'hematology' ? 'in_analysis' : 'reporting';

  const nextStatus: OrderStatus =
    order.status === 'verified'
      ? 'verified'
      : submitForVerification
        ? 'pending_verification'
        : options?.nextStatusOverride ?? defaultDraftStatus;

  const payload: Record<string, unknown> = {
    results,
    criticalAlert: mergedCritical,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (options?.workflowMeta) {
    payload.workflowMeta = options.workflowMeta;
  }
  if (nextStatus === 'grossing') {
    payload.grossedAt = Timestamp.now();
  }
  if (nextStatus === 'staining') {
    payload.stainedAt = Timestamp.now();
  }
  if (submitForVerification) {
    payload.completedAt = Timestamp.now();
  }

  try {
    await updateDoc(doc(db, 'labOrders', order.id), payload);
    await appendAuditLog(
      actor,
      order.id,
      order.accessionId,
      submitForVerification ? 'SUBMITTED_FOR_VERIFICATION' : 'RESULTS_SAVED',
      options?.auditSummary ??
        (submitForVerification
          ? `Submitted ${SERVICE_META[cat].label} report for sign-off${scan.hasCritical ? ' (CRITICAL VALUES FLAGGED)' : ''}.`
          : `Saved ${SERVICE_META[cat].label} draft (${nextStatus.replace('_', ' ')}).`),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function verifyAndReleaseOrder(
  actor: StaffProfile,
  order: LabOrder,
  results: OrderResults,
  criticalAlert: CriticalAlert,
): Promise<'first_verified' | 'released'> {
  const path = `labOrders/${order.id}`;
  const isDualHisto = requiresDualConsultantSignOff(order);

  if (isDualHisto) {
    if (!isConsultantRole(actor.role)) {
      throw new Error('Only Consultants can verify and sign off Histopathology reports.');
    }
    if (hasFirstVerification(order) && order.verifiedByUid === actor.uid) {
      throw new Error(
        'A second different Consultant Pathologist must provide the 2nd verification and sign-off.',
      );
    }
  }

  const scan = scanOrderFlags(results, order.patientSnapshot.ageGroup);
  const mergedCritical: CriticalAlert = {
    hasCritical: scan.hasCritical,
    flaggedSummary: sanitizeStr(scan.criticalItems.join('; '), 400),
    notifiedTo: sanitizeStr(criticalAlert.notifiedTo, 120),
    notifiedAt: sanitizeStr(criticalAlert.notifiedAt, 64),
    notes: sanitizeStr(criticalAlert.notes, 400),
  };

  try {
    if (isDualHisto && !hasFirstVerification(order)) {
      await updateDoc(doc(db, 'labOrders', order.id), {
        results,
        criticalAlert: mergedCritical,
        status: 'pending_verification',
        completedAt: order.completedAt ?? Timestamp.now(),
        verifiedAt: serverTimestamp(),
        verifiedByUid: actor.uid,
        verifiedByName: sanitizeStr(actor.displayName, 120),
        verifiedByDesignation: sanitizeStr(actor.designation, 120),
        verifiedByRegNo: sanitizeStr(actor.medicalRegNo || 'UPMC-PGICH-REG', 64),
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(
        actor,
        order.id,
        order.accessionId,
        'REPORT_VERIFIED_1',
        'First consultant pathologist verification recorded (1/2). Awaiting 2nd consultant sign-off.',
      );
      return 'first_verified';
    }

    if (isDualHisto && hasFirstVerification(order)) {
      await updateDoc(doc(db, 'labOrders', order.id), {
        results,
        criticalAlert: mergedCritical,
        status: 'verified',
        completedAt: order.completedAt ?? Timestamp.now(),
        secondVerifiedAt: serverTimestamp(),
        secondVerifiedByUid: actor.uid,
        secondVerifiedByName: sanitizeStr(actor.displayName, 120),
        secondVerifiedByDesignation: sanitizeStr(actor.designation, 120),
        secondVerifiedByRegNo: sanitizeStr(actor.medicalRegNo || 'UPMC-PGICH-REG', 64),
        updatedAt: serverTimestamp(),
      });
      await appendAuditLog(
        actor,
        order.id,
        order.accessionId,
        'REPORT_VERIFIED_2',
        `Second consultant pathologist verification completed (2/2). Report released (${order.verificationCode}).`,
      );
      return 'released';
    }

    await updateDoc(doc(db, 'labOrders', order.id), {
      results,
      criticalAlert: mergedCritical,
      status: 'verified',
      completedAt: order.completedAt ?? Timestamp.now(),
      verifiedAt: serverTimestamp(),
      verifiedByUid: actor.uid,
      verifiedByName: sanitizeStr(actor.displayName, 120),
      verifiedByDesignation: sanitizeStr(actor.designation, 120),
      verifiedByRegNo: sanitizeStr(actor.medicalRegNo || 'UPMC-PGICH-REG', 64),
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      actor,
      order.id,
      order.accessionId,
      'REPORT_VERIFIED',
      `Digitally verified and released report (${order.verificationCode}).`,
    );
    return 'released';
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markReportDispatched(
  actor: StaffProfile,
  order: LabOrder,
  dispatchedTo: string,
): Promise<void> {
  const path = `labOrders/${order.id}`;
  const recipient = sanitizeStr(dispatchedTo || 'Ward / Patient Attendant', 120);
  try {
    await updateDoc(doc(db, 'labOrders', order.id), {
      dispatchedAt: Timestamp.now(),
      dispatchedByName: sanitizeStr(actor.displayName, 120),
      dispatchedTo: recipient,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      actor,
      order.id,
      order.accessionId,
      'REPORT_DISPATCHED',
      `Dispatched verified report to ${recipient}.`,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteLabOrder(orderId: string): Promise<void> {
  const path = `labOrders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'labOrders', orderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Guarded One-Click Sample PGICH Cases Seeder (Explicit User Action Only)
// -----------------------------------------------------------------------------
export async function seedSamplePgichCases(actor: StaffProfile): Promise<number> {
  const batch = writeBatch(db);
  const now = Date.now();
  const minAgo = (m: number) => Timestamp.fromMillis(now - m * 60 * 1000);
  const daysAgo = (d: number) => Timestamp.fromMillis(now - d * 24 * 60 * 60 * 1000);

  const sampleCases: {
    uhid: string;
    fullName: string;
    ageValue: number;
    ageUnit: AgeUnit;
    sex: PatientSex;
    ward: string;
    referringDoctor: string;
    contactPhone: string;
    serviceCategory: ServiceCategory;
    accessionId: string;
    priority: OrderPriority;
    panels: PanelKey[];
    status: OrderStatus;
    clinicalHistory: string;
    collectedMinsAgo: number;
    receivedMinsAgo?: number;
    workflowMeta?: WorkflowMeta;
    results: OrderResults;
    notifiedTo?: string;
    notifiedNotes?: string;
  }[] = [
    {
      uhid: 'PGICH-26-40811',
      fullName: 'Aarav Sharma',
      ageValue: 5,
      ageUnit: 'years',
      sex: 'Male',
      ward: 'Pediatric Hematology-Oncology',
      referringDoctor: 'Dr. Nita Radhakrishnan',
      contactPhone: '+91 98112 40811',
      serviceCategory: 'hematology',
      accessionId: 'HEM-26-71001',
      priority: 'stat',
      panels: ['cbc', 'pbs'],
      status: 'pending_verification',
      clinicalHistory: 'Fever x 14 days, generalized lymphadenopathy, petechiae, hepatosplenomegaly. R/O Acute Leukemia.',
      collectedMinsAgo: 74,
      receivedMinsAgo: 62,
      results: {
        cbc: {
          hb: '5.6',
          rbc: '2.10',
          hct: '17.4',
          mcv: '82.9',
          mch: '26.7',
          mchc: '32.2',
          rdw: '16.4',
          wbc: '68.40',
          neutrophils: '12',
          lymphocytes: '82',
          monocytes: '4',
          eosinophils: '2',
          basophils: '0',
          platelets: '16',
          mpv: '9.8',
        },
        pbs: {
          rbcMorphology: 'Normocytic normochromic RBCs with moderate anemia; occasional polychromatophils.',
          wbcMorphology: 'Marked leukocytosis with 64% large lymphoblasts showing high N:C ratio, scant agranular basophilic cytoplasm, and 1–2 prominent nucleoli.',
          plateletMorphology: 'Severe thrombocytopenia confirmed manually on smear; no clumping.',
          blastsPercent: '64',
          nrbcPer100Wbc: '2',
          hemoparasites: 'No hemoparasite seen.',
          impression: 'CRITICAL: Acute Leukemia picture (64% peripheral blasts) with severe anemia and thrombocytopenia. Immediate Bone Marrow Aspirate & Flow Cytometry immunophenotyping advised.',
        },
      },
      notifiedTo: 'Dr. Nita Radhakrishnan (Hem-Onc SR)',
      notifiedNotes: 'Telephonic panic value read-back completed for Hb 5.6, PLT 16k, and 64% blasts.',
    },
    {
      uhid: '981162600094674',
      fullName: 'Ayush Gautam',
      ageValue: 14,
      ageUnit: 'years',
      sex: 'Male',
      ward: 'Pediatric Hematology-Oncology',
      referringDoctor: 'Dr. Nita Radhakrishnan',
      contactPhone: '+91 98116 94674',
      serviceCategory: 'hematology',
      accessionId: 'BM-529-2026',
      priority: 'routine',
      panels: ['bma'],
      status: hasFullAccessRole(actor.role) ? 'verified' : 'pending_verification',
      clinicalHistory: 'K/c/o HR-AML, post haplo HSCT, admitted with cytopenia. Kindly look for blast cells.',
      collectedMinsAgo: 18 * 60,
      receivedMinsAgo: 17 * 60,
      results: {
        bma: {
          opdIpd: 'IPD',
          deptUnit: 'PHO',
          examFindings: ['Pallor'],
          provisionalDiagnosis: 'HR-AML post haplo HSCT with cytopenia',
          cbcHb: '6.4',
          cbcTlc: '400',
          cbcPlatelets: '41,000',
          specimenDesc: 'Received bone marrow aspirate and imprint smears.',
          cellularity: 'Markedly hypocellular',
          microscopicExam:
            'Bone marrow aspirate smears are pauciparticulate and markedly hemodiluted. The particles are markedly hypocellular. Imprint smears are markedly paucicellular. Occasional lymphoid cells, bare nuclei seen and few atypical cells approx. 1-2% seen. No megakaryocytes seen.',
          impression:
            'Hypocellular marrow fragments with 1-2% atypical cells in a diluted marrow, possibility of relapse cannot be ruled out.',
          advice: 'Flow cytometry correlation.',
          note: 'Hemodilution can lead to under representation of blast/atypical cells.',
          typedBy: 'Manish',
        },
      },
    },
    {
      uhid: '981162600364698',
      fullName: 'Kartik',
      ageValue: 6,
      ageUnit: 'years',
      sex: 'Male',
      ward: 'Pediatric Hematology-Oncology',
      referringDoctor: 'Dr. Nita Radhakrishnan',
      contactPhone: '+91 98116 64698',
      serviceCategory: 'hematology',
      accessionId: 'H-502-2026',
      priority: 'routine',
      panels: ['bmb'],
      status: hasFullAccessRole(actor.role) ? 'verified' : 'pending_verification',
      clinicalHistory: 'Cervical lymphadenopathy under evaluation.',
      collectedMinsAgo: 8 * 24 * 60,
      receivedMinsAgo: 8 * 24 * 60 - 60,
      results: {
        bmb: {
          opdIpd: 'IPD',
          deptUnit: 'Ped. Hem-Onc',
          consultantInCharge: 'Dr. Nita Radhakrishnan',
          specimenDesc: 'Bone marrow biopsy.',
          coreLengthCm: '1.1 cm',
          grossExam: 'Received single linear grey brown bone marrow biopsy core measuring 1.1 cm in length.',
          cellularityPercent: '85-90%',
          microscopicExam:
            'Bone marrow biopsy is adequate comprising of cortical and trabecular bone enclosing 5-6 marrow spaces. Marrow is cellular with an approximate cellularity of 85-90% (cellular for age). Trilineage hematopoietic elements are seen. There is mild erythroid hyperplasia with erythroid series cells showing normoblastic maturation with fair number of megaloblasts, seen in interstitial areas. Myeloid series cells are seen in different stages of maturation. Megakaryocytes appear adequate seen in interstitial and perisinusoidal areas with few hypolobated forms. Few interspersed histiocytes are seen. Focal procedural hemorrhage, stromal edema and crush artifact are also seen.\nNo definite increase in blasts, granuloma or hemoparasite seen in the section examined.',
          impression:
            'Cellular reactive marrow with Trilineage hematopoietic elements showing mild erythroid hyperplasia.',
          advice: 'Clinical and bone marrow aspirate (BM-441/26) correlation.',
          correlateBmaRef: 'BM-441/26',
          typedBy: 'Manish',
        },
      },
    },
    {
      uhid: '981162600222923',
      fullName: 'Vihan',
      ageValue: 7,
      ageUnit: 'years',
      sex: 'Male',
      ward: 'Ped. Surgery',
      referringDoctor: 'Dr. Amit Gupta',
      contactPhone: '+91 98116 22923',
      serviceCategory: 'histopathology',
      accessionId: 'H-376-2026',
      priority: 'routine',
      panels: ['histo'],
      status: 'grossing',
      clinicalHistory: 'Cholelithiasis with acute appendicitis',
      collectedMinsAgo: 3 * 24 * 60,
      receivedMinsAgo: 3 * 24 * 60 - 90,
      workflowMeta: {
        grossingCompletedBy: actor.displayName,
        stainsOrdered: ['H&E (Routine)'],
        specialStainRequired: false,
        ihcRequired: false,
      },
      results: {
        histo: {
          opdIpd: 'IPD',
          deptUnit: 'Ped. Surgery',
          consultantInCharge: 'Dr. Amit Gupta',
          specimenList: '1. Gall bladder\n2. Appendix',
          containersCount: '2',
          blocksSubmitted: 'A1, A2 (Gall bladder), A3 (Appendix)',
          grossExam:
            'Received two labelled containers:\nContainer 1: Labelled as gall bladder: Received a specimen of gall bladder measuring 5.0cm in length. Neck, body, fundus identified. Outer surface smooth and glistening. On cutting, mucosa appears velvety. Wall thickness varies from 0.2cm-0.3cm. A tiny black stone identified. No lymph node/growth/hemorrhage/necrosis/atrophy seen.\nContainer 2: Labelled as appendix: Received a specimen of appendix measuring 5.8cm in length. Outer surface was smooth and congested. On cut, patent lumen identified. No growth/fecolith/hemorrhage/perforation identified.',
          microscopicExam:
            'A1, A2: Sections examined from gall bladder show mucosa lined by columnar epithelium with mild erosion. Lamina propria shows mild chronic inflammation comprising of lymphocytes and plasma cells extending transmurally. Serosa is edematous comprising of few dilated and thickened blood vessels, nerve bundles and adipose tissue.\nA3: Section from appendix shows all four layers comprising mucosa, submucosa, muscularis propria and serosa. Mucosa is lined by columnar epithelium with mild erosion. Lamina propria shows moderate mixed inflammatory cells infiltrate comprising neutrophils, lymphocytes, plasma cells and occasional eosinophils extending transmurally. Submucosa is edematous showing lymphoid aggregates and focal giant cell reaction. Ganglion cells are noted in the submucosa and intermuscular plane. Serosa is thickened with inflammation and dilated congested blood vessels.',
          impression:
            '1. Gall bladder: Histomorphological features are suggestive of chronic cholecystitis with cholelithiasis.\n2. Appendix: Histomorphological features are consistent with clinical diagnosis of acute appendicitis with periappendicitis.',
          typedBy: 'Manish',
        },
      },
    },
    {
      uhid: '981162400302191',
      fullName: 'Suraj Kumar',
      ageValue: 18,
      ageUnit: 'years',
      sex: 'Male',
      ward: 'Ped. Surgery',
      referringDoctor: 'Dr. Umesh B. Singh',
      contactPhone: '+91 98116 02191',
      serviceCategory: 'histopathology',
      accessionId: 'H-375-2026',
      priority: 'routine',
      panels: ['histo'],
      status: 'pending_verification',
      clinicalHistory: "Hodgkin's lymphoma stage IV B.",
      collectedMinsAgo: 8 * 24 * 60,
      receivedMinsAgo: 8 * 24 * 60 - 45,
      workflowMeta: {
        stainsOrdered: ['H&E (Routine)'],
        ihcRequired: true,
        ihcMarkersRequested: 'CD20, CD3, PAX-5, CD30, CD15, CD45, ALK, Ki-67, EBV-LMP1',
        ihcInstructions: 'Run classical Hodgkin lymphoma diagnostic panel on block A1.',
      },
      results: {
        histo: {
          opdIpd: 'IPD',
          deptUnit: 'Ped. Surgery',
          consultantInCharge: 'Dr. Umesh B. Singh',
          specimenList: 'Left cervical lymph node.',
          containersCount: '1',
          blocksSubmitted: 'A1',
          grossExam:
            'Received single globular soft tissue piece measuring 1.0cm×1.0cm×1.0cm with two tiny soft tissue fragments altogether measuring 0.8cm×0.8cm. Outer surface of large globular tissue was smooth and encapsulated with attached fibrofatty tissue. Cut surface shows greyish white areas. Two more tiny pieces of lymph node tissue were also present in same container.',
          microscopicExam:
            "Section shows fragments of lymphoid parenchyma surrounded by fibro-fatty tissue. One of the fragments is partially encapsulated. The lymphoid parenchyma shows effaced nodal architecture showing polymorphous inflammatory cells comprising mature lymphocytes and few eosinophils admixed with scattered large atypical mononuclear and binuclear Hodgkin's/Reed Sternberg cells (HRS cells). These cells have prominent nucleoli, vesicular chromatin and amphophilic cytoplasm. The nodal parenchyma is showing nodule formation separated by fibrous septae. There is no granuloma formation.",
          ihcRequired: true,
          ihcRefNo: 'IHC-26/26',
          ihcMarkers: [
            { marker: 'CD20', interpretation: 'Positive in interfollicular and germinal centre B cells, negative in HRS cells' },
            { marker: 'CD3', interpretation: 'Positive in interfollicular T cells, negative in HRS cells' },
            { marker: 'PAX-5', interpretation: 'Positive in background lymphocytes, weak positive in HRS cells' },
            { marker: 'CD30', interpretation: 'Membranous and golgi zone positive in HRS cells' },
            { marker: 'CD15', interpretation: 'Non-contributory' },
            { marker: 'CD45', interpretation: 'Diffuse positive in background B cells, negative in HRS cells' },
            { marker: 'ALK', interpretation: 'Negative' },
            { marker: 'Ki-67', interpretation: '60% positive, including HRS cells' },
            { marker: 'EBV-LMP1', interpretation: 'Negative in HRS cells' },
          ],
          impression:
            "Histomorphological and immunohistochemical features are suggestive of classical Hodgkin's lymphoma.",
          advice: 'Clinical correlation.',
          typedBy: 'Manish',
        },
      },
    },
    {
      uhid: 'PGICH-26-50114',
      fullName: 'Riya Verma',
      ageValue: 10,
      ageUnit: 'years',
      sex: 'Female',
      ward: 'General Pediatrics OPD',
      referringDoctor: 'Dr. D. K. Singh',
      contactPhone: '+91 98188 50114',
      serviceCategory: 'cytopathology',
      accessionId: 'CYT-26-1042',
      priority: 'routine',
      panels: ['cyto'],
      status: 'staining',
      clinicalHistory: 'Persistent right cervical swelling x 3 weeks. R/O reactive vs granulomatous lymphadenitis.',
      collectedMinsAgo: 16 * 60,
      receivedMinsAgo: 15 * 60,
      workflowMeta: {
        stainsOrdered: ['Giemsa / MGG', 'Pap Stain', 'Z-N (AFB)'],
        specialStainRequired: true,
        specialStainInstructions: 'Perform Ziehl-Neelsen stain for AFB on air-dried smear.',
      },
      results: {
        cyto: {
          opdIpd: 'OPD',
          deptUnit: 'General Pediatrics',
          procedureType: 'FNAC',
          specimenSite: 'Right cervical lymph node (1.5 × 1.0 cm)',
          slidesPrepared: '4 smears (2 air-dried, 2 alcohol-fixed)',
          adequacy: 'Satisfactory for evaluation',
          stainingDone: 'MGG, Pap Stain',
          specialStainRequired: true,
          specialStainDetails: 'Z-N stain for AFB ordered',
          grossAspirateDesc: 'Blood-mixed particulate aspirate obtained.',
          microscopicExam:
            'Smears are cellular showing polymorphous population of lymphoid cells with mature lymphocytes, centrocytes, centroblasts, and occasional tingible body macrophages.',
          impression: 'Pending Z-N stain review; favor reactive lymphoid hyperplasia.',
          typedBy: 'Manish',
        },
      },
    },
    {
      uhid: '6342',
      fullName: 'Shaurya Tomar',
      ageValue: 6,
      ageUnit: 'years',
      sex: 'Female',
      ward: 'General Pediatrics OPD',
      referringDoctor: 'OPD Physician',
      contactPhone: '+91 97170 06342',
      serviceCategory: 'clinical_pathology',
      accessionId: 'CP-26-0005',
      priority: 'routine',
      panels: ['urine'],
      status: hasFullAccessRole(actor.role) ? 'verified' : 'pending_verification',
      clinicalHistory: 'Urine Routine Microscopy evaluation.',
      collectedMinsAgo: 4 * 60,
      receivedMinsAgo: 3 * 60,
      results: {
        urine: {
          testName: 'Urine Routine Microscopy',
          labRefNo: '5',
          volume: '—',
          color: 'P. yellow',
          specificGravity: '—',
          transparency: 'Clear',
          deposit: 'Nil',
          reactionPh: 'Acidic',
          protein: 'Nil',
          sugarReducing: '—',
          glucose: 'Nil',
          pusCells: '1-2/hpf',
          epithelialCells: '0-1/hpf',
          rbcs: '0-1/hpf',
          casts: 'Nil',
          crystals: 'Ca-Oxalate (+)',
          others: '—',
          ketoneBodies: '—',
          urobilinogen: '—',
          bileSalts: '—',
          bilePigments: '—',
          benceJonesProtein: '—',
          technicianName: 'Mayank',
        },
      },
    },
  ];

  for (const item of sampleCases) {
    const patId = makeShortId('PAT');
    const ordId = makeShortId('ORD');
    const ageGroup = computeAgeGroup(item.ageValue, item.ageUnit, item.sex);
    const specimenTypes = deriveSpecimenTypes(item.panels);
    const scan = scanOrderFlags(item.results, ageGroup);
    const isVerified = item.status === 'verified';
    const collectedTs =
      item.collectedMinsAgo > 1440
        ? daysAgo(Math.round(item.collectedMinsAgo / 1440))
        : minAgo(item.collectedMinsAgo);

    batch.set(doc(db, 'patients', patId), {
      departmentId: DEPARTMENT_ID,
      uhid: item.uhid,
      fullName: item.fullName,
      ageValue: item.ageValue,
      ageUnit: item.ageUnit,
      ageGroup,
      sex: item.sex,
      ward: item.ward,
      referringDoctor: item.referringDoctor,
      contactPhone: item.contactPhone,
      createdByUid: getAuthUid(actor.uid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'labOrders', ordId), {
      departmentId: DEPARTMENT_ID,
      serviceCategory: item.serviceCategory,
      accessionId: item.accessionId,
      patientId: patId,
      patientSnapshot: {
        uhid: item.uhid,
        fullName: item.fullName,
        ageValue: item.ageValue,
        ageUnit: item.ageUnit,
        ageGroup,
        sex: item.sex,
        ward: item.ward,
        referringDoctor: item.referringDoctor,
      },
      priority: item.priority,
      requestedPanels: item.panels,
      specimenTypes,
      status: item.status,
      rejectionReason: '',
      clinicalHistory: item.clinicalHistory,
      workflowMeta: item.workflowMeta ?? {},
      results: item.results,
      criticalAlert: {
        hasCritical: scan.hasCritical,
        flaggedSummary: scan.criticalItems.join('; '),
        notifiedTo: item.notifiedTo ?? '',
        notifiedAt: item.notifiedTo
          ? new Date(now - 12 * 60 * 1000).toLocaleTimeString('en-IN', { hour12: false })
          : '',
        notes: item.notifiedNotes ?? '',
      },
      verificationCode: generateVerificationCode(),
      verifiedByUid: isVerified ? actor.uid : '',
      verifiedByName: isVerified ? actor.displayName : '',
      verifiedByDesignation: isVerified ? actor.designation : '',
      verifiedByRegNo: isVerified ? actor.medicalRegNo || 'UPMC-PGICH-44102' : '',
      secondVerifiedByUid: '',
      secondVerifiedByName: '',
      secondVerifiedByDesignation: '',
      secondVerifiedByRegNo: '',
      dispatchedAt: null,
      dispatchedByName: '',
      dispatchedTo: '',
      createdByUid: getAuthUid(actor.uid),
      orderedAt: serverTimestamp(),
      collectedAt: collectedTs,
      receivedAt: item.receivedMinsAgo
        ? item.receivedMinsAgo > 1440
          ? daysAgo(Math.round(item.receivedMinsAgo / 1440))
          : minAgo(item.receivedMinsAgo)
        : null,
      grossedAt: item.status === 'grossing' || item.status === 'verified' ? minAgo(120) : null,
      stainedAt: item.status === 'staining' || item.status === 'verified' ? minAgo(90) : null,
      completedAt: item.status === 'pending_verification' || isVerified ? minAgo(20) : null,
      verifiedAt: isVerified ? minAgo(10) : null,
      secondVerifiedAt: null,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return sampleCases.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'labOrders/seed');
  }
}

export function exportOrdersToCsv(orders: LabOrder[]): void {
  const headers = [
    'Service',
    'Accession ID',
    'UHID',
    'Patient Name',
    'Age',
    'Sex',
    'Ward',
    'Priority',
    'Panels',
    'Status',
    'Hb (g/dL)',
    'WBC (x10^3/uL)',
    'PLT (x10^3/uL)',
    'INR',
    'ESR',
    'Summary / Impression',
    'Critical Flag',
    'Verification Code',
    'Verified By',
  ];

  const rows = orders.map((o) => {
    const service = SERVICE_META[getOrderServiceCategory(o)].label;
    const summary =
      o.results.histo?.impression ||
      o.results.cyto?.impression ||
      o.results.bmb?.impression ||
      o.results.bma?.impression ||
      o.results.pbs?.impression ||
      (o.results.urine
        ? `Color: ${o.results.urine.color || '—'}, Protein: ${o.results.urine.protein || '—'}, Pus: ${o.results.urine.pusCells || '—'}, RBC: ${o.results.urine.rbcs || '—'}`
        : '');
    return [
      service,
      o.accessionId,
      o.patientSnapshot.uhid,
      o.patientSnapshot.fullName,
      `${o.patientSnapshot.ageValue} ${o.patientSnapshot.ageUnit}`,
      o.patientSnapshot.sex,
      o.patientSnapshot.ward,
      o.priority.toUpperCase(),
      o.requestedPanels.join('+').toUpperCase(),
      o.status,
      o.results.cbc?.hb ?? '',
      o.results.cbc?.wbc ?? '',
      o.results.cbc?.platelets ?? '',
      o.results.coag?.inr ?? '',
      o.results.special?.esr ?? '',
      summary,
      o.criticalAlert.hasCritical ? o.criticalAlert.flaggedSummary : 'None',
      o.verificationCode,
      o.secondVerifiedByName
        ? `${o.verifiedByName} & ${o.secondVerifiedByName}`
        : o.verifiedByName || 'Pending',
    ];
  });

  const csvContent = [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
        .join(','),
    )
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `PGICH_Pathoz_Register_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

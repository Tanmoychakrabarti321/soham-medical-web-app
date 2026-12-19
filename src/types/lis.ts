import type { Timestamp } from 'firebase/firestore';

export const DEPARTMENT_ID = 'PGICH_PATH_HEM' as const;

export type ServiceCategory =
  | 'hematology'
  | 'histopathology'
  | 'cytopathology'
  | 'clinical_pathology';

export const SERVICE_CATEGORY_LIST: ServiceCategory[] = [
  'hematology',
  'histopathology',
  'cytopathology',
  'clinical_pathology',
];

export const SERVICE_META: Record<
  ServiceCategory,
  {
    label: string;
    shortLabel: string;
    code: string;
    tatLabel: string;
    tatMinutes: number;
    workflowLabel: string;
    description: string;
    accentText: string;
    accentBg: string;
    accentBorder: string;
  }
> = {
  hematology: {
    label: 'Hematology',
    shortLabel: 'Hematology',
    code: 'HEM',
    tatLabel: '24 hrs (BMB: 14 days)',
    tatMinutes: 24 * 60,
    workflowLabel: 'Collection → Lab Entry → Sign-Off → Reports',
    description: 'CBC, PBS, Coagulation, Special Hem, Bone Marrow Aspirate & Biopsy',
    accentText: 'text-teal-800',
    accentBg: 'bg-teal-50',
    accentBorder: 'border-teal-200',
  },
  histopathology: {
    label: 'Histopathology',
    shortLabel: 'Histopath',
    code: 'H',
    tatLabel: '14 days',
    tatMinutes: 14 * 24 * 60,
    workflowLabel: 'Collection → Grossing → Staining / IHC → Reporting → 2× Consultant Sign-Off → Reports',
    description: 'Surgical biopsies, grossing, H&E, special stains & immunohistochemistry',
    accentText: 'text-indigo-800',
    accentBg: 'bg-indigo-50',
    accentBorder: 'border-indigo-200',
  },
  cytopathology: {
    label: 'Cytopathology',
    shortLabel: 'Cytopath',
    code: 'CYT',
    tatLabel: '72 hrs',
    tatMinutes: 72 * 60,
    workflowLabel: 'Collection → Staining / Special → Reporting → Reports',
    description: 'FNAC, body fluids, Pap smears, cytology cell block & special stains',
    accentText: 'text-amber-800',
    accentBg: 'bg-amber-50',
    accentBorder: 'border-amber-200',
  },
  clinical_pathology: {
    label: 'Clinical Pathology',
    shortLabel: 'Clinical Path',
    code: 'CP',
    tatLabel: '12 hrs',
    tatMinutes: 12 * 60,
    workflowLabel: 'Collection → Reporting → Reports',
    description: 'Urine routine microscopy, physical, chemical & special urine tests',
    accentText: 'text-emerald-800',
    accentBg: 'bg-emerald-50',
    accentBorder: 'border-emerald-200',
  },
};

export type StaffRole =
  | 'technician'
  | 'junior_resident'
  | 'senior_resident'
  | 'consultant';

export const STAFF_ROLE_LIST: StaffRole[] = [
  'technician',
  'junior_resident',
  'senior_resident',
  'consultant',
];

export const STAFF_ROLE_META: Record<
  StaffRole,
  {
    label: string;
    shortLabel: string;
    defaultDesignation: string;
    defaultSection: string;
    accessSummary: string;
    hasFullAccess: boolean;
  }
> = {
  technician: {
    label: 'Technician',
    shortLabel: 'Tech',
    defaultDesignation: 'Laboratory Technician',
    defaultSection: 'Sample Collection & Reports Desk',
    accessSummary: 'Sample Collection & A4 Reports only',
    hasFullAccess: false,
  },
  junior_resident: {
    label: 'Junior Resident',
    shortLabel: 'JR',
    defaultDesignation: 'Junior Resident (Pathology)',
    defaultSection: 'Hematology & Clinical Pathology Bench',
    accessSummary: 'Full Access (All 4 Pathology Services, Workflows & Sign-Off)',
    hasFullAccess: true,
  },
  senior_resident: {
    label: 'Senior Resident',
    shortLabel: 'SR',
    defaultDesignation: 'Senior Resident (Pathology)',
    defaultSection: 'Hematopathology, Histopathology & Smear Review',
    accessSummary: 'Full Access (All 4 Pathology Services, Workflows & Sign-Off)',
    hasFullAccess: true,
  },
  consultant: {
    label: 'Consultant',
    shortLabel: 'Consultant',
    defaultDesignation: 'Consultant Pathologist',
    defaultSection: 'Department of Pathology Sign-Out & Administration',
    accessSummary: 'Full Access (All 4 Pathology Services, Workflows & Administration)',
    hasFullAccess: true,
  },
};

export function normalizeStaffRole(rawRole: unknown): StaffRole {
  if (rawRole === 'technician') return 'technician';
  if (rawRole === 'junior_resident') return 'junior_resident';
  if (rawRole === 'senior_resident') return 'senior_resident';
  if (rawRole === 'consultant') return 'consultant';
  if (rawRole === 'admin' || rawRole === 'pathologist') return 'consultant';
  return 'technician';
}

export function hasFullAccessRole(role: StaffRole): boolean {
  return role !== 'technician';
}

export function isConsultantRole(role: StaffRole): boolean {
  return role === 'consultant';
}

export function requiresDualConsultantSignOff(
  order: Pick<LabOrder, 'serviceCategory' | 'requestedPanels'>,
): boolean {
  return getOrderServiceCategory(order) === 'histopathology';
}

export function hasFirstVerification(order: Pick<LabOrder, 'verifiedByUid'>): boolean {
  return Boolean(order.verifiedByUid && order.verifiedByUid.trim().length > 0);
}

export function hasSecondVerification(order: Pick<LabOrder, 'secondVerifiedByUid'>): boolean {
  return Boolean(order.secondVerifiedByUid && order.secondVerifiedByUid.trim().length > 0);
}

export function getOrderServiceCategory(order: Pick<LabOrder, 'serviceCategory' | 'requestedPanels'>): ServiceCategory {
  if (
    order.serviceCategory === 'hematology' ||
    order.serviceCategory === 'histopathology' ||
    order.serviceCategory === 'cytopathology' ||
    order.serviceCategory === 'clinical_pathology'
  ) {
    return order.serviceCategory;
  }
  if (order.requestedPanels?.includes('histo')) return 'histopathology';
  if (order.requestedPanels?.includes('cyto')) return 'cytopathology';
  if (order.requestedPanels?.includes('urine')) return 'clinical_pathology';
  return 'hematology';
}

export type AgeUnit = 'days' | 'months' | 'years';

export type AgeGroup =
  | 'neonate'
  | 'infant'
  | 'child_1_6'
  | 'child_6_12'
  | 'adult_male'
  | 'adult_female';

export type PatientSex = 'Male' | 'Female' | 'Other';

export type OrderPriority = 'routine' | 'stat';

export type PanelKey =
  | 'cbc'
  | 'pbs'
  | 'coag'
  | 'special'
  | 'bma'
  | 'bmb'
  | 'histo'
  | 'cyto'
  | 'urine';

export type SpecimenType =
  | 'EDTA'
  | 'Citrate'
  | 'ESR'
  | 'BM_Aspirate'
  | 'BM_Biopsy'
  | 'Formalin'
  | 'Cyto_Smear'
  | 'Urine';

export type OrderStatus =
  | 'registered'
  | 'collected'
  | 'received'
  | 'grossing'
  | 'staining'
  | 'in_analysis'
  | 'reporting'
  | 'pending_verification'
  | 'verified'
  | 'rejected';

export interface StaffProfile {
  uid: string;
  departmentId: typeof DEPARTMENT_ID;
  displayName: string;
  role: StaffRole;
  designation: string;
  employeeId?: string;
  medicalRegNo: string;
  unitSection?: string;
  shift?: string;
  contactExtension?: string;
  isManagedProfile?: boolean;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Patient {
  id: string;
  departmentId: typeof DEPARTMENT_ID;
  uhid: string;
  fullName: string;
  ageValue: number;
  ageUnit: AgeUnit;
  ageGroup: AgeGroup;
  sex: PatientSex;
  ward: string;
  referringDoctor: string;
  contactPhone: string;
  createdByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PatientSnapshot {
  uhid: string;
  fullName: string;
  ageValue: number;
  ageUnit: AgeUnit;
  ageGroup: AgeGroup;
  sex: PatientSex;
  ward: string;
  referringDoctor: string;
}

export interface CBCResults {
  hb?: string;
  rbc?: string;
  hct?: string;
  mcv?: string;
  mch?: string;
  mchc?: string;
  rdw?: string;
  wbc?: string;
  neutrophils?: string;
  lymphocytes?: string;
  monocytes?: string;
  eosinophils?: string;
  basophils?: string;
  platelets?: string;
  mpv?: string;
}

export interface PBSResults {
  rbcMorphology?: string;
  wbcMorphology?: string;
  plateletMorphology?: string;
  blastsPercent?: string;
  nrbcPer100Wbc?: string;
  hemoparasites?: string;
  impression?: string;
}

export interface CoagResults {
  pt?: string;
  ptControl?: string;
  isi?: string;
  inr?: string;
  aptt?: string;
  apttControl?: string;
  fibrinogen?: string;
  dDimer?: string;
}

export interface SpecialHematologyResults {
  reticPercent?: string;
  absRetic?: string;
  correctedRetic?: string;
  rpi?: string;
  esr?: string;
  sicklingTest?: string;
  g6pdScreen?: string;
  dct?: string;
  ict?: string;
  malariaPanel?: string;
  specialNotes?: string;
}

// Bone Marrow Aspirate (modeled on PGICH BMA Requisition & BM Report)
export interface BMAResults {
  opdIpd?: string;
  deptUnit?: string;
  examFindings?: string[];
  examOther?: string;
  provisionalDiagnosis?: string;
  radiologicalFindings?: string;
  otherInvestigations?: string;
  treatmentHistory?: string;
  prevBmRef?: string;
  cbcHb?: string;
  cbcTlc?: string;
  cbcPlatelets?: string;
  cbcAnc?: string;
  specimenDesc?: string;
  cellularity?: string;
  meRatio?: string;
  erythroidSeries?: string;
  myeloidSeries?: string;
  megakaryocytes?: string;
  microscopicExam?: string;
  impression?: string;
  advice?: string;
  note?: string;
  typedBy?: string;
}

// Bone Marrow Biopsy (modeled on PGICH H-502/2026 Histopathology Report)
export interface BMBResults {
  opdIpd?: string;
  deptUnit?: string;
  consultantInCharge?: string;
  specimenDesc?: string;
  coreLengthCm?: string;
  grossExam?: string;
  cellularityPercent?: string;
  microscopicExam?: string;
  impression?: string;
  advice?: string;
  correlateBmaRef?: string;
  typedBy?: string;
  specialStains?: string;
}

export interface IHCMarkerRow {
  marker: string;
  interpretation: string;
}

// Histopathology (modeled on PGICH H-376/2026 & H-375/2026 IHC Reports)
export interface HistoResults {
  opdIpd?: string;
  deptUnit?: string;
  consultantInCharge?: string;
  specimenList?: string;
  containersCount?: string;
  blocksSubmitted?: string;
  grossExam?: string;
  microscopicExam?: string;
  specialStainUsed?: boolean;
  specialStainDetails?: string;
  ihcRequired?: boolean;
  ihcRefNo?: string;
  ihcMarkers?: IHCMarkerRow[];
  impression?: string;
  advice?: string;
  typedBy?: string;
}

// Cytopathology Report
export interface CytoResults {
  opdIpd?: string;
  deptUnit?: string;
  procedureType?: string;
  specimenSite?: string;
  slidesPrepared?: string;
  adequacy?: string;
  stainingDone?: string;
  specialStainRequired?: boolean;
  specialStainDetails?: string;
  grossAspirateDesc?: string;
  microscopicExam?: string;
  impression?: string;
  advice?: string;
  typedBy?: string;
}

// Clinical Pathology — Urine Routine Microscopy (modeled on PGICH clirep_c5c7642a.jpeg)
export interface ClinicalPathResults {
  testName?: string;
  labRefNo?: string;
  // Physical Examination
  volume?: string;
  color?: string;
  specificGravity?: string;
  transparency?: string;
  deposit?: string;
  // Chemical Examination
  reactionPh?: string;
  protein?: string;
  sugarReducing?: string;
  glucose?: string;
  // Microscopic Examination
  pusCells?: string;
  epithelialCells?: string;
  rbcs?: string;
  casts?: string;
  crystals?: string;
  others?: string;
  // Special Tests for Urine
  ketoneBodies?: string;
  urobilinogen?: string;
  bileSalts?: string;
  bilePigments?: string;
  benceJonesProtein?: string;
  // Extra comments
  remarks?: string;
  technicianName?: string;
}

export interface WorkflowMeta {
  grossingCompletedBy?: string;
  grossingNotes?: string;
  stainsOrdered?: string[];
  specialStainRequired?: boolean;
  specialStainInstructions?: string;
  ihcRequired?: boolean;
  ihcInstructions?: string;
  ihcMarkersRequested?: string;
  stainingCompletedBy?: string;
}

export interface OrderResults {
  cbc?: CBCResults;
  pbs?: PBSResults;
  coag?: CoagResults;
  special?: SpecialHematologyResults;
  bma?: BMAResults;
  bmb?: BMBResults;
  histo?: HistoResults;
  cyto?: CytoResults;
  urine?: ClinicalPathResults;
}

export interface CriticalAlert {
  hasCritical: boolean;
  flaggedSummary: string;
  notifiedTo: string;
  notifiedAt: string;
  notes: string;
}

export interface LabOrder {
  id: string;
  departmentId: typeof DEPARTMENT_ID;
  serviceCategory?: ServiceCategory;
  accessionId: string;
  patientId: string;
  patientSnapshot: PatientSnapshot;
  priority: OrderPriority;
  requestedPanels: PanelKey[];
  specimenTypes: SpecimenType[];
  status: OrderStatus;
  rejectionReason: string;
  clinicalHistory: string;
  workflowMeta?: WorkflowMeta;
  results: OrderResults;
  criticalAlert: CriticalAlert;
  verificationCode: string;
  verifiedByUid: string;
  verifiedByName: string;
  verifiedByDesignation: string;
  verifiedByRegNo: string;
  secondVerifiedByUid?: string;
  secondVerifiedByName?: string;
  secondVerifiedByDesignation?: string;
  secondVerifiedByRegNo?: string;
  dispatchedAt?: Timestamp | null;
  dispatchedByName?: string;
  dispatchedTo?: string;
  createdByUid: string;
  orderedAt: Timestamp;
  collectedAt: Timestamp | null;
  receivedAt: Timestamp | null;
  grossedAt?: Timestamp | null;
  stainedAt?: Timestamp | null;
  completedAt: Timestamp | null;
  verifiedAt: Timestamp | null;
  secondVerifiedAt?: Timestamp | null;
  updatedAt: Timestamp;
}

export interface AuditLog {
  id: string;
  departmentId: typeof DEPARTMENT_ID;
  orderId: string;
  accessionId: string;
  action: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorRole: StaffRole;
  createdAt: Timestamp;
}

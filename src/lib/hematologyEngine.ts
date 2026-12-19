import type {
  AgeGroup,
  AgeUnit,
  CBCResults,
  CoagResults,
  OrderResults,
  PanelKey,
  PatientSex,
  SpecialHematologyResults,
  SpecimenType,
} from '../types/lis';

export interface ParameterRange {
  low: number;
  high: number;
  criticalLow?: number;
  criticalHigh?: number;
}

export interface ParameterSpec {
  key: string;
  panel: 'cbc' | 'coag' | 'special';
  label: string;
  shortLabel: string;
  unit: string;
  decimals: number;
  ranges: Record<AgeGroup, ParameterRange>;
}

export type ValueFlag = 'normal' | 'L' | 'H' | 'LL' | 'HH' | 'none';

export const PGICH_WARDS = [
  'NICU',
  'PICU',
  'Pediatric Hematology-Oncology',
  'Thalassemia & Hemophilia Daycare',
  'BMT Unit',
  'General Pediatrics OPD',
  'General Pediatrics IPD',
  'Emergency / Casualty',
  'External Referral',
] as const;

export const AGE_GROUP_LABELS: Record<AgeGroup, string> = {
  neonate: 'Neonate (0–28 days)',
  infant: 'Infant (1–12 months)',
  child_1_6: 'Child (1–6 years)',
  child_6_12: 'Child (6–12 years)',
  adult_male: 'Adolescent / Adult Male (>12y)',
  adult_female: 'Adolescent / Adult Female (>12y)',
};

export const PANEL_METADATA: Record<
  PanelKey,
  {
    label: string;
    shortLabel: string;
    service: 'hematology' | 'histopathology' | 'cytopathology' | 'clinical_pathology';
    specimen: SpecimenType;
    tubeLabel: string;
    tubeDotClass: string;
  }
> = {
  cbc: {
    label: 'Complete Blood Count (CBC)',
    shortLabel: 'CBC',
    service: 'hematology',
    specimen: 'EDTA',
    tubeLabel: 'EDTA (Lavender Top)',
    tubeDotClass: 'bg-violet-600',
  },
  pbs: {
    label: 'Peripheral Blood Smear (PBS)',
    shortLabel: 'PBS',
    service: 'hematology',
    specimen: 'EDTA',
    tubeLabel: 'EDTA / Slide Smear',
    tubeDotClass: 'bg-violet-600',
  },
  coag: {
    label: 'Coagulation Profile (PT/INR/APTT)',
    shortLabel: 'Coag',
    service: 'hematology',
    specimen: 'Citrate',
    tubeLabel: '3.2% Na Citrate (Light Blue)',
    tubeDotClass: 'bg-sky-500',
  },
  special: {
    label: 'Reticulocyte, ESR & Special Hem',
    shortLabel: 'Retic / ESR',
    service: 'hematology',
    specimen: 'ESR',
    tubeLabel: 'EDTA + ESR (Black/Lavender)',
    tubeDotClass: 'bg-slate-800',
  },
  bma: {
    label: 'Bone Marrow Aspirate (BMA)',
    shortLabel: 'BM Aspirate',
    service: 'hematology',
    specimen: 'BM_Aspirate',
    tubeLabel: 'BM Aspirate + Imprint Slides (24h)',
    tubeDotClass: 'bg-rose-600',
  },
  bmb: {
    label: 'Bone Marrow Biopsy (BMB)',
    shortLabel: 'BM Biopsy',
    service: 'hematology',
    specimen: 'BM_Biopsy',
    tubeLabel: 'Trephine Core in Formalin (14d)',
    tubeDotClass: 'bg-indigo-700',
  },
  histo: {
    label: 'Histopathology Biopsy / Resection',
    shortLabel: 'Histopath',
    service: 'histopathology',
    specimen: 'Formalin',
    tubeLabel: '10% Neutral Buffered Formalin (14d)',
    tubeDotClass: 'bg-indigo-600',
  },
  cyto: {
    label: 'Cytopathology (FNAC / Fluid / Pap)',
    shortLabel: 'Cytopath',
    service: 'cytopathology',
    specimen: 'Cyto_Smear',
    tubeLabel: 'Smear Slides / Fluid Vial (72h)',
    tubeDotClass: 'bg-amber-600',
  },
  urine: {
    label: 'Urine Routine Microscopy',
    shortLabel: 'Urine RM',
    service: 'clinical_pathology',
    specimen: 'Urine',
    tubeLabel: 'Sterile Urine Container (12h)',
    tubeDotClass: 'bg-emerald-600',
  },
};

export function deriveSpecimenTypes(panels: PanelKey[]): SpecimenType[] {
  const set = new Set<SpecimenType>();
  for (const p of panels) {
    if (p === 'cbc' || p === 'pbs') set.add('EDTA');
    if (p === 'coag') set.add('Citrate');
    if (p === 'special') {
      set.add('EDTA');
      set.add('ESR');
    }
    if (p === 'bma') set.add('BM_Aspirate');
    if (p === 'bmb') set.add('BM_Biopsy');
    if (p === 'histo') set.add('Formalin');
    if (p === 'cyto') set.add('Cyto_Smear');
    if (p === 'urine') set.add('Urine');
  }
  return Array.from(set);
}

export const BMA_EXAM_FINDINGS = [
  'Fever',
  'Pallor',
  'Bleeding',
  'Liver',
  'Spleen',
  'LNs',
] as const;

export const SPECIAL_STAIN_OPTIONS = [
  'H&E (Routine)',
  'PAS',
  'Reticulin',
  'Z-N (AFB)',
  'Masson Trichrome',
  'Perl’s Prussian Blue (Iron)',
  'Alcian Blue',
  'Mucicarmine',
  'Giemsa / MGG',
  'Pap Stain',
  'GMS (Fungal)',
  'Congo Red',
] as const;

export const IHC_HODGKIN_PRESET = [
  { marker: 'CD20', interpretation: 'Positive in interfollicular and germinal centre B cells, negative in HRS cells' },
  { marker: 'CD3', interpretation: 'Positive in interfollicular T cells, negative in HRS cells' },
  { marker: 'PAX-5', interpretation: 'Positive in background lymphocytes, weak positive in HRS cells' },
  { marker: 'CD30', interpretation: 'Membranous and golgi zone positive in HRS cells' },
  { marker: 'CD15', interpretation: 'Non-contributory' },
  { marker: 'CD45', interpretation: 'Diffuse positive in background B cells, negative in HRS cells' },
  { marker: 'ALK', interpretation: 'Negative' },
  { marker: 'Ki-67', interpretation: '60% positive, including HRS cells' },
  { marker: 'EBV-LMP1', interpretation: 'Negative in HRS cells' },
];

export const URINE_NORMAL_PRESET = {
  volume: '15 mL',
  color: 'Pale Yellow',
  specificGravity: '1.015',
  transparency: 'Clear',
  deposit: 'Nil',
  reactionPh: 'Acidic (6.0)',
  protein: 'Nil',
  sugarReducing: 'Nil',
  glucose: 'Nil',
  pusCells: '1-2/hpf',
  epithelialCells: '0-1/hpf',
  rbcs: 'Nil',
  casts: 'Nil',
  crystals: 'Nil',
  others: 'Nil',
  ketoneBodies: 'Negative',
  urobilinogen: 'Normal',
  bileSalts: 'Negative',
  bilePigments: 'Negative',
  benceJonesProtein: 'Not Indicated',
};

export function computeAgeGroup(
  ageValue: number,
  ageUnit: AgeUnit,
  sex: PatientSex,
): AgeGroup {
  let ageYears = ageValue;
  if (ageUnit === 'days') {
    if (ageValue <= 28) return 'neonate';
    ageYears = ageValue / 365.25;
  } else if (ageUnit === 'months') {
    if (ageValue < 1) return 'neonate';
    if (ageValue <= 12) return 'infant';
    ageYears = ageValue / 12;
  }

  if (ageYears < 1 / 12) return 'neonate';
  if (ageYears < 1) return 'infant';
  if (ageYears < 6) return 'child_1_6';
  if (ageYears <= 12) return 'child_6_12';
  return sex === 'Female' ? 'adult_female' : 'adult_male';
}

export function formatAgeDisplay(ageValue: number, ageUnit: AgeUnit): string {
  const unitShort = ageUnit === 'days' ? 'd' : ageUnit === 'months' ? 'm' : 'y';
  return `${ageValue}${unitShort}`;
}

function uniformRange(r: ParameterRange): Record<AgeGroup, ParameterRange> {
  return {
    neonate: r,
    infant: r,
    child_1_6: r,
    child_6_12: r,
    adult_male: r,
    adult_female: r,
  };
}

export const HEMATOLOGY_SPECS: ParameterSpec[] = [
  // CBC Parameters
  {
    key: 'hb',
    panel: 'cbc',
    label: 'Hemoglobin (Hb)',
    shortLabel: 'Hb',
    unit: 'g/dL',
    decimals: 1,
    ranges: {
      neonate: { low: 14.5, high: 22.5, criticalLow: 9.0, criticalHigh: 24.0 },
      infant: { low: 10.5, high: 13.5, criticalLow: 6.0, criticalHigh: 20.0 },
      child_1_6: { low: 11.5, high: 13.5, criticalLow: 6.0, criticalHigh: 20.0 },
      child_6_12: { low: 11.5, high: 15.5, criticalLow: 6.0, criticalHigh: 20.0 },
      adult_male: { low: 13.0, high: 17.0, criticalLow: 6.5, criticalHigh: 20.0 },
      adult_female: { low: 12.0, high: 15.5, criticalLow: 6.5, criticalHigh: 20.0 },
    },
  },
  {
    key: 'rbc',
    panel: 'cbc',
    label: 'RBC Count',
    shortLabel: 'RBC',
    unit: '×10⁶/µL',
    decimals: 2,
    ranges: {
      neonate: { low: 4.0, high: 6.6 },
      infant: { low: 3.7, high: 5.3 },
      child_1_6: { low: 3.9, high: 5.3 },
      child_6_12: { low: 4.0, high: 5.2 },
      adult_male: { low: 4.5, high: 5.9 },
      adult_female: { low: 4.1, high: 5.1 },
    },
  },
  {
    key: 'hct',
    panel: 'cbc',
    label: 'Hematocrit (PCV)',
    shortLabel: 'HCT',
    unit: '%',
    decimals: 1,
    ranges: {
      neonate: { low: 45.0, high: 67.0, criticalLow: 28.0, criticalHigh: 72.0 },
      infant: { low: 33.0, high: 41.0, criticalLow: 18.0, criticalHigh: 60.0 },
      child_1_6: { low: 34.0, high: 40.0, criticalLow: 18.0, criticalHigh: 60.0 },
      child_6_12: { low: 35.0, high: 45.0, criticalLow: 18.0, criticalHigh: 60.0 },
      adult_male: { low: 40.0, high: 50.0, criticalLow: 20.0, criticalHigh: 60.0 },
      adult_female: { low: 36.0, high: 46.0, criticalLow: 20.0, criticalHigh: 60.0 },
    },
  },
  {
    key: 'mcv',
    panel: 'cbc',
    label: 'Mean Corpuscular Volume (MCV)',
    shortLabel: 'MCV',
    unit: 'fL',
    decimals: 1,
    ranges: {
      neonate: { low: 95.0, high: 121.0 },
      infant: { low: 70.0, high: 86.0 },
      child_1_6: { low: 75.0, high: 87.0 },
      child_6_12: { low: 77.0, high: 95.0 },
      adult_male: { low: 80.0, high: 100.0 },
      adult_female: { low: 80.0, high: 100.0 },
    },
  },
  {
    key: 'mch',
    panel: 'cbc',
    label: 'Mean Corpuscular Hemoglobin (MCH)',
    shortLabel: 'MCH',
    unit: 'pg',
    decimals: 1,
    ranges: {
      neonate: { low: 31.0, high: 37.0 },
      infant: { low: 23.0, high: 31.0 },
      child_1_6: { low: 24.0, high: 30.0 },
      child_6_12: { low: 25.0, high: 33.0 },
      adult_male: { low: 27.0, high: 32.0 },
      adult_female: { low: 27.0, high: 32.0 },
    },
  },
  {
    key: 'mchc',
    panel: 'cbc',
    label: 'MCHC',
    shortLabel: 'MCHC',
    unit: 'g/dL',
    decimals: 1,
    ranges: uniformRange({ low: 31.5, high: 36.0 }),
  },
  {
    key: 'rdw',
    panel: 'cbc',
    label: 'RDW-CV',
    shortLabel: 'RDW',
    unit: '%',
    decimals: 1,
    ranges: uniformRange({ low: 11.5, high: 14.5 }),
  },
  {
    key: 'wbc',
    panel: 'cbc',
    label: 'Total Leukocyte Count (TLC / WBC)',
    shortLabel: 'WBC',
    unit: '×10³/µL',
    decimals: 2,
    ranges: {
      neonate: { low: 9.0, high: 30.0, criticalLow: 3.0, criticalHigh: 50.0 },
      infant: { low: 6.0, high: 17.5, criticalLow: 2.0, criticalHigh: 40.0 },
      child_1_6: { low: 5.5, high: 15.5, criticalLow: 2.0, criticalHigh: 40.0 },
      child_6_12: { low: 4.5, high: 13.5, criticalLow: 2.0, criticalHigh: 40.0 },
      adult_male: { low: 4.0, high: 11.0, criticalLow: 2.0, criticalHigh: 40.0 },
      adult_female: { low: 4.0, high: 11.0, criticalLow: 2.0, criticalHigh: 40.0 },
    },
  },
  {
    key: 'neutrophils',
    panel: 'cbc',
    label: 'Neutrophils (DLC)',
    shortLabel: 'Neut',
    unit: '%',
    decimals: 0,
    ranges: {
      neonate: { low: 40, high: 75 },
      infant: { low: 20, high: 45 },
      child_1_6: { low: 25, high: 55 },
      child_6_12: { low: 35, high: 65 },
      adult_male: { low: 40, high: 75 },
      adult_female: { low: 40, high: 75 },
    },
  },
  {
    key: 'lymphocytes',
    panel: 'cbc',
    label: 'Lymphocytes (DLC)',
    shortLabel: 'Lymph',
    unit: '%',
    decimals: 0,
    ranges: {
      neonate: { low: 20, high: 45 },
      infant: { low: 45, high: 75 },
      child_1_6: { low: 35, high: 65 },
      child_6_12: { low: 25, high: 55 },
      adult_male: { low: 20, high: 45 },
      adult_female: { low: 20, high: 45 },
    },
  },
  {
    key: 'monocytes',
    panel: 'cbc',
    label: 'Monocytes (DLC)',
    shortLabel: 'Mono',
    unit: '%',
    decimals: 0,
    ranges: uniformRange({ low: 2, high: 10 }),
  },
  {
    key: 'eosinophils',
    panel: 'cbc',
    label: 'Eosinophils (DLC)',
    shortLabel: 'Eos',
    unit: '%',
    decimals: 0,
    ranges: uniformRange({ low: 1, high: 6 }),
  },
  {
    key: 'basophils',
    panel: 'cbc',
    label: 'Basophils (DLC)',
    shortLabel: 'Baso',
    unit: '%',
    decimals: 0,
    ranges: uniformRange({ low: 0, high: 2 }),
  },
  {
    key: 'platelets',
    panel: 'cbc',
    label: 'Platelet Count',
    shortLabel: 'PLT',
    unit: '×10³/µL',
    decimals: 0,
    ranges: {
      neonate: { low: 150, high: 450, criticalLow: 30, criticalHigh: 1000 },
      infant: { low: 150, high: 450, criticalLow: 20, criticalHigh: 1000 },
      child_1_6: { low: 150, high: 450, criticalLow: 20, criticalHigh: 1000 },
      child_6_12: { low: 150, high: 450, criticalLow: 20, criticalHigh: 1000 },
      adult_male: { low: 150, high: 410, criticalLow: 20, criticalHigh: 1000 },
      adult_female: { low: 150, high: 410, criticalLow: 20, criticalHigh: 1000 },
    },
  },
  {
    key: 'mpv',
    panel: 'cbc',
    label: 'Mean Platelet Volume (MPV)',
    shortLabel: 'MPV',
    unit: 'fL',
    decimals: 1,
    ranges: uniformRange({ low: 7.5, high: 11.5 }),
  },

  // Coagulation Parameters
  {
    key: 'pt',
    panel: 'coag',
    label: 'Prothrombin Time (PT)',
    shortLabel: 'PT',
    unit: 'sec',
    decimals: 1,
    ranges: {
      neonate: { low: 11.0, high: 16.0, criticalHigh: 25.0 },
      infant: { low: 10.5, high: 14.0, criticalHigh: 25.0 },
      child_1_6: { low: 10.5, high: 13.8, criticalHigh: 25.0 },
      child_6_12: { low: 10.5, high: 13.8, criticalHigh: 25.0 },
      adult_male: { low: 10.5, high: 13.5, criticalHigh: 25.0 },
      adult_female: { low: 10.5, high: 13.5, criticalHigh: 25.0 },
    },
  },
  {
    key: 'inr',
    panel: 'coag',
    label: 'INR (International Normalized Ratio)',
    shortLabel: 'INR',
    unit: 'ratio',
    decimals: 2,
    ranges: uniformRange({ low: 0.85, high: 1.2, criticalHigh: 4.5 }),
  },
  {
    key: 'aptt',
    panel: 'coag',
    label: 'Activated Partial Thromboplastin Time (APTT)',
    shortLabel: 'APTT',
    unit: 'sec',
    decimals: 1,
    ranges: {
      neonate: { low: 30.0, high: 55.0, criticalHigh: 100.0 },
      infant: { low: 26.0, high: 40.0, criticalHigh: 90.0 },
      child_1_6: { low: 25.0, high: 38.0, criticalHigh: 90.0 },
      child_6_12: { low: 25.0, high: 38.0, criticalHigh: 90.0 },
      adult_male: { low: 25.0, high: 36.0, criticalHigh: 90.0 },
      adult_female: { low: 25.0, high: 36.0, criticalHigh: 90.0 },
    },
  },
  {
    key: 'fibrinogen',
    panel: 'coag',
    label: 'Fibrinogen (Clauss)',
    shortLabel: 'Fib',
    unit: 'mg/dL',
    decimals: 0,
    ranges: {
      neonate: { low: 150, high: 380, criticalLow: 100 },
      infant: { low: 180, high: 400, criticalLow: 100 },
      child_1_6: { low: 200, high: 400, criticalLow: 100 },
      child_6_12: { low: 200, high: 400, criticalLow: 100 },
      adult_male: { low: 200, high: 400, criticalLow: 100 },
      adult_female: { low: 200, high: 400, criticalLow: 100 },
    },
  },
  {
    key: 'dDimer',
    panel: 'coag',
    label: 'D-Dimer (Quantitative FEU)',
    shortLabel: 'D-Dimer',
    unit: 'µg/mL',
    decimals: 2,
    ranges: uniformRange({ low: 0.0, high: 0.5, criticalHigh: 4.0 }),
  },

  // Retic / ESR / Special
  {
    key: 'reticPercent',
    panel: 'special',
    label: 'Reticulocyte Count',
    shortLabel: 'Retic %',
    unit: '%',
    decimals: 2,
    ranges: {
      neonate: { low: 2.0, high: 6.0 },
      infant: { low: 0.5, high: 2.5 },
      child_1_6: { low: 0.5, high: 2.2 },
      child_6_12: { low: 0.5, high: 2.0 },
      adult_male: { low: 0.5, high: 2.0 },
      adult_female: { low: 0.5, high: 2.0 },
    },
  },
  {
    key: 'absRetic',
    panel: 'special',
    label: 'Absolute Reticulocyte Count',
    shortLabel: 'Abs Retic',
    unit: '×10⁹/L',
    decimals: 1,
    ranges: uniformRange({ low: 25.0, high: 100.0 }),
  },
  {
    key: 'correctedRetic',
    panel: 'special',
    label: 'Corrected Reticulocyte Count',
    shortLabel: 'Corr Retic',
    unit: '%',
    decimals: 2,
    ranges: uniformRange({ low: 0.5, high: 2.0 }),
  },
  {
    key: 'rpi',
    panel: 'special',
    label: 'Reticulocyte Production Index (RPI)',
    shortLabel: 'RPI',
    unit: 'index',
    decimals: 2,
    ranges: uniformRange({ low: 1.0, high: 2.5 }),
  },
  {
    key: 'esr',
    panel: 'special',
    label: 'ESR (Westergren)',
    shortLabel: 'ESR',
    unit: 'mm/1st hr',
    decimals: 0,
    ranges: {
      neonate: { low: 0, high: 5 },
      infant: { low: 0, high: 10 },
      child_1_6: { low: 0, high: 10 },
      child_6_12: { low: 0, high: 10 },
      adult_male: { low: 0, high: 15 },
      adult_female: { low: 0, high: 20 },
    },
  },
];

export const SPEC_BY_KEY: Record<string, ParameterSpec> = Object.fromEntries(
  HEMATOLOGY_SPECS.map((s) => [s.key, s]),
);

export function evaluateFlag(
  paramKey: string,
  rawValue: string | undefined,
  ageGroup: AgeGroup,
): ValueFlag {
  if (!rawValue || rawValue.trim() === '') return 'none';
  const num = Number(rawValue);
  if (Number.isNaN(num)) return 'none';
  const spec = SPEC_BY_KEY[paramKey];
  if (!spec) return 'none';
  const range = spec.ranges[ageGroup];
  if (range.criticalLow !== undefined && num <= range.criticalLow) return 'LL';
  if (range.criticalHigh !== undefined && num >= range.criticalHigh) return 'HH';
  if (num < range.low) return 'L';
  if (num > range.high) return 'H';
  return 'normal';
}

export function formatRange(paramKey: string, ageGroup: AgeGroup): string {
  const spec = SPEC_BY_KEY[paramKey];
  if (!spec) return '—';
  const r = spec.ranges[ageGroup];
  return `${r.low.toFixed(spec.decimals)} – ${r.high.toFixed(spec.decimals)}`;
}

export function autoCalculateCBCIndices(cbc: CBCResults): CBCResults {
  const hb = Number(cbc.hb);
  const rbc = Number(cbc.rbc);
  const hct = Number(cbc.hct);
  const next: CBCResults = { ...cbc };
  if (rbc > 0 && hct > 0) {
    next.mcv = ((hct * 10) / rbc).toFixed(1);
  }
  if (rbc > 0 && hb > 0) {
    next.mch = ((hb * 10) / rbc).toFixed(1);
  }
  if (hct > 0 && hb > 0) {
    next.mchc = ((hb * 100) / hct).toFixed(1);
  }
  return next;
}

export function computeDifferentialSum(cbc: CBCResults | undefined): number {
  if (!cbc) return 0;
  const fields = [cbc.neutrophils, cbc.lymphocytes, cbc.monocytes, cbc.eosinophils, cbc.basophils];
  return fields.reduce((acc, v) => {
    const n = Number(v);
    return acc + (Number.isFinite(n) ? n : 0);
  }, 0);
}

export function autoCalculateINR(coag: CoagResults): CoagResults {
  const pt = Number(coag.pt);
  const ctrl = Number(coag.ptControl || '12.0');
  const isi = Number(coag.isi || '1.15');
  if (pt > 0 && ctrl > 0 && isi > 0) {
    return {
      ...coag,
      ptControl: coag.ptControl || '12.0',
      isi: coag.isi || '1.15',
      inr: Math.pow(pt / ctrl, isi).toFixed(2),
    };
  }
  return coag;
}

export function autoCalculateReticIndices(
  special: SpecialHematologyResults,
  cbc: CBCResults | undefined,
  ageGroup: AgeGroup,
): SpecialHematologyResults {
  const reticPct = Number(special.reticPercent);
  const hct = Number(cbc?.hct);
  const rbc = Number(cbc?.rbc);
  const next: SpecialHematologyResults = { ...special };

  if (reticPct > 0 && rbc > 0) {
    next.absRetic = ((reticPct / 100) * rbc * 1000).toFixed(1);
  }
  if (reticPct > 0 && hct > 0) {
    const normalHct = ageGroup === 'neonate' ? 50 : ageGroup === 'adult_male' ? 45 : 40;
    const corrected = reticPct * (hct / normalHct);
    next.correctedRetic = corrected.toFixed(2);
    const maturationFactor = hct >= 40 ? 1.0 : hct >= 30 ? 1.5 : hct >= 20 ? 2.0 : 2.5;
    next.rpi = (corrected / maturationFactor).toFixed(2);
  }
  return next;
}

export function scanOrderFlags(
  results: OrderResults,
  ageGroup: AgeGroup,
): { hasCritical: boolean; criticalItems: string[]; abnormalCount: number } {
  const criticalItems: string[] = [];
  let abnormalCount = 0;

  const checkSection = (section: Record<string, string | undefined> | undefined) => {
    if (!section) return;
    for (const [key, val] of Object.entries(section)) {
      const flag = evaluateFlag(key, val, ageGroup);
      if (flag === 'L' || flag === 'H') {
        abnormalCount += 1;
      } else if (flag === 'LL' || flag === 'HH') {
        abnormalCount += 1;
        const spec = SPEC_BY_KEY[key];
        criticalItems.push(`${spec?.shortLabel ?? key} ${val} ${spec?.unit ?? ''} (${flag})`);
      }
    }
  };

  checkSection(results.cbc as Record<string, string | undefined> | undefined);
  checkSection(results.coag as Record<string, string | undefined> | undefined);
  checkSection(results.special as Record<string, string | undefined> | undefined);

  const blasts = Number(results.pbs?.blastsPercent);
  if (!Number.isNaN(blasts) && blasts >= 5) {
    abnormalCount += 1;
    criticalItems.push(`Peripheral Blasts ${blasts}% (CRITICAL)`);
  }

  return {
    hasCritical: criticalItems.length > 0,
    criticalItems,
    abnormalCount,
  };
}

export const PBS_TEMPLATES: {
  id: string;
  label: string;
  data: {
    rbcMorphology: string;
    wbcMorphology: string;
    plateletMorphology: string;
    hemoparasites: string;
    impression: string;
  };
}[] = [
  {
    id: 'normal',
    label: 'Normocytic Normochromic',
    data: {
      rbcMorphology: 'Normocytic normochromic RBCs. No significant anisopoikilocytosis.',
      wbcMorphology: 'WBC count and morphology within normal limits for age. No immature cells seen.',
      plateletMorphology: 'Platelets adequate on smear; normal morphology.',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'Normocytic normochromic blood picture within age-matched reference limits.',
    },
  },
  {
    id: 'ida',
    label: 'Microcytic Hypochromic (IDA)',
    data: {
      rbcMorphology: 'Predominantly microcytic hypochromic RBCs with moderate anisopoikilocytosis, pencil cells, and few target cells.',
      wbcMorphology: 'WBCs normal in count and distribution.',
      plateletMorphology: 'Platelets adequate to mildly increased (reactive thrombocytosis).',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'Microcytic hypochromic anemia; iron profile & serum ferritin correlation advised.',
    },
  },
  {
    id: 'thalassemia',
    label: 'Thalassemia / Hemolytic',
    data: {
      rbcMorphology: 'Marked microcytosis, hypochromia, numerous target cells, basophilic stippling, polychromasia, and nucleated RBCs noted.',
      wbcMorphology: 'Normal mature myeloid & lymphoid series.',
      plateletMorphology: 'Platelets adequate on smear.',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'Microcytic hypochromic blood picture with prominent target cells & nRBCs; correlate with HPLC / Hemoglobin electrophoresis.',
    },
  },
  {
    id: 'blasts',
    label: 'Acute Leukemia / Blasts Alert',
    data: {
      rbcMorphology: 'Normocytic normochromic to mildly microcytic RBCs; moderate anemia.',
      wbcMorphology: 'Leukocytosis with high N:C ratio blasts showing scant agranular cytoplasm and prominent nucleoli. Urgent flow cytometry advised.',
      plateletMorphology: 'Marked thrombocytopenia confirmed on smear; no platelet clumps seen.',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'CRITICAL: Peripheral blood shows circulating blasts with bicytopenia. Immediate Bone Marrow & Flow Cytometry immunophenotyping recommended.',
    },
  },
  {
    id: 'sepsis',
    label: 'Neonatal / Pediatric Sepsis',
    data: {
      rbcMorphology: 'Normocytic normochromic RBCs with occasional polychromatophils.',
      wbcMorphology: 'Neutrophilic leukocytosis with left shift (band forms, metamyelocytes), prominent toxic granulation, and cytoplasmic vacuolation.',
      plateletMorphology: 'Mildly reduced platelets; occasional giant platelets seen.',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'Neutrophilic leukocytosis with toxic changes and left shift — suggestive of acute bacterial infection / sepsis. Correlate with CRP & blood culture.',
    },
  },
  {
    id: 'thrombocytopenia',
    label: 'Severe Thrombocytopenia / Viral',
    data: {
      rbcMorphology: 'Normocytic normochromic RBCs; hemoconcentration noted.',
      wbcMorphology: 'Leukopenia with reactive / atypical lymphocytes (plasmacytoid forms).',
      plateletMorphology: 'Severe thrombocytopenia confirmed manually on smear without clumping; occasional large platelets.',
      hemoparasites: 'No hemoparasite seen.',
      impression: 'Severe thrombocytopenia with reactive lymphocytosis; correlate clinically with Dengue NS1/IgM serology.',
    },
  },
];

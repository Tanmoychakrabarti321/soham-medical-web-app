import { useMemo, useState } from 'react';
import { Check, Search, UserPlus, X } from 'lucide-react';
import {
  AGE_GROUP_LABELS,
  computeAgeGroup,
  deriveSpecimenTypes,
  formatAgeDisplay,
  PANEL_METADATA,
  PGICH_WARDS,
} from '../lib/hematologyEngine';
import {
  createLabOrder,
  createPatientRecord,
  generateUhid,
} from '../lib/lisService';
import { getSlaLabel } from '../lib/tatEngine';
import {
  hasFullAccessRole,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  type AgeUnit,
  type LabOrder,
  type OrderPriority,
  type PanelKey,
  type Patient,
  type PatientSex,
  type ServiceCategory,
  type StaffProfile,
} from '../types/lis';

interface NewOrderModalProps {
  patients: Patient[];
  preselectedPatient: Patient | null;
  defaultService?: ServiceCategory;
  staffProfile: StaffProfile;
  onClose: () => void;
  onOrderCreated: (order: LabOrder, openTarget: 'barcode' | 'workbench') => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const PANELS_BY_SERVICE: Record<ServiceCategory, PanelKey[]> = {
  hematology: ['cbc', 'pbs', 'coag', 'special', 'bma', 'bmb'],
  histopathology: ['histo'],
  cytopathology: ['cyto'],
  clinical_pathology: ['urine'],
};

const DEFAULT_PANELS_BY_SERVICE: Record<ServiceCategory, PanelKey[]> = {
  hematology: ['cbc', 'pbs'],
  histopathology: ['histo'],
  cytopathology: ['cyto'],
  clinical_pathology: ['urine'],
};

const SPECIMEN_DOT_MAP: Record<string, { label: string; dot: string }> = {
  EDTA: { label: 'EDTA (Lavender)', dot: 'bg-violet-600' },
  Citrate: { label: 'Citrate (Blue)', dot: 'bg-sky-500' },
  ESR: { label: 'ESR (Black)', dot: 'bg-slate-800' },
  BM_Aspirate: { label: 'BM Aspirate Slides', dot: 'bg-rose-600' },
  BM_Biopsy: { label: 'Trephine Core (Formalin)', dot: 'bg-indigo-700' },
  Formalin: { label: '10% Formalin Jar', dot: 'bg-indigo-600' },
  Cyto_Smear: { label: 'Cyto Smears / Fluid', dot: 'bg-amber-600' },
  Urine: { label: 'Sterile Urine Cup', dot: 'bg-emerald-600' },
};

export function NewOrderModal({
  patients,
  preselectedPatient,
  defaultService = 'hematology',
  staffProfile,
  onClose,
  onOrderCreated,
  onToast,
}: NewOrderModalProps) {
  const [mode, setMode] = useState<'existing' | 'new'>(
    preselectedPatient || patients.length > 0 ? 'existing' : 'new',
  );
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    preselectedPatient?.id ?? patients[0]?.id ?? '',
  );

  // Inline new patient fields
  const [newPat, setNewPat] = useState({
    uhid: generateUhid(),
    fullName: '',
    ageValue: '6',
    ageUnit: 'years' as AgeUnit,
    sex: 'Male' as PatientSex,
    ward: PGICH_WARDS[0] as string,
    referringDoctor: 'Dr. ',
    contactPhone: '',
  });

  // Service & Order details
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>(defaultService);
  const [panels, setPanels] = useState<PanelKey[]>(DEFAULT_PANELS_BY_SERVICE[defaultService]);
  const [priority, setPriority] = useState<OrderPriority>('routine');
  const [clinicalHistory, setClinicalHistory] = useState('');
  const [markCollectedNow, setMarkCollectedNow] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const isFullAccess = hasFullAccessRole(staffProfile.role);

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients.slice(0, 20);
    return patients
      .filter(
        (p) =>
          p.uhid.toLowerCase().includes(q) ||
          p.fullName.toLowerCase().includes(q) ||
          p.ward.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [patients, patientSearch]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId],
  );

  const requiredSpecimens = useMemo(() => deriveSpecimenTypes(panels), [panels]);
  const slaLabel = useMemo(
    () => getSlaLabel(serviceCategory, panels, priority),
    [serviceCategory, panels, priority],
  );
  const routineSlaLabel = useMemo(
    () => getSlaLabel(serviceCategory, panels, 'routine'),
    [serviceCategory, panels],
  );
  const supportsStat =
    serviceCategory === 'hematology' && !panels.includes('bmb');

  const handleSelectService = (next: ServiceCategory) => {
    setServiceCategory(next);
    setPanels(DEFAULT_PANELS_BY_SERVICE[next]);
    if (next !== 'hematology' && priority === 'stat') {
      setPriority('routine');
    }
  };

  const togglePanel = (key: PanelKey) => {
    setPanels((prev) => {
      const next = prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key];
      if (next.includes('bmb') && priority === 'stat') {
        setPriority('routine');
      }
      return next;
    });
  };

  const handleSubmit = async (openTarget: 'barcode' | 'workbench') => {
    setSubmitting(true);
    try {
      let targetPatient = selectedPatient;

      if (mode === 'new') {
        if (!newPat.fullName.trim() || !newPat.uhid.trim()) {
          onToast('Please enter patient name and UHID.', 'error');
          setSubmitting(false);
          return;
        }
        targetPatient = await createPatientRecord(staffProfile, {
          uhid: newPat.uhid.trim(),
          fullName: newPat.fullName.trim(),
          ageValue: Number(newPat.ageValue) || 0,
          ageUnit: newPat.ageUnit,
          sex: newPat.sex,
          ward: newPat.ward,
          referringDoctor: newPat.referringDoctor.trim() || 'Duty Medical Officer',
          contactPhone: newPat.contactPhone.trim(),
        });
      }

      if (!targetPatient) {
        onToast('Select a patient or register a new one first.', 'error');
        setSubmitting(false);
        return;
      }

      const created = await createLabOrder(staffProfile, targetPatient, {
        serviceCategory,
        priority: supportsStat ? priority : 'routine',
        requestedPanels: panels,
        clinicalHistory,
        markCollectedNow,
      });

      onToast(
        `Accessioned ${created.accessionId} (${SERVICE_META[serviceCategory].shortLabel}) for ${targetPatient.fullName}.`,
        'success',
      );
      onOrderCreated(created, openTarget);
    } catch {
      onToast('Could not create lab order.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const inlineAgeGroup = computeAgeGroup(
    Number(newPat.ageValue) || 0,
    newPat.ageUnit,
    newPat.sex,
  );

  const serviceMeta = SERVICE_META[serviceCategory];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
      <div className="rounded-2xl w-full max-w-2xl border border-slate-200 bg-white my-8 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              New Pathology Sample &amp; Order
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              PGICH Department of Pathology · Choose service, panels, container labels &amp; priority
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Step 1: Patient Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-slate-900">1. Patient Identification</h3>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('existing')}
                  disabled={patients.length === 0}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                    mode === 'existing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Existing Patient
                </button>
                <button
                  type="button"
                  onClick={() => setMode('new')}
                  className={`rounded-md inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    mode === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  <UserPlus className="w-3 h-3" />
                  <span>New Patient</span>
                </button>
              </div>
            </div>

            {mode === 'existing' ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Filter by UHID, name, or ward..."
                    className="rounded-xl w-full border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="rounded-xl border border-slate-200 max-h-36 overflow-y-auto divide-y divide-slate-100">
                  {filteredPatients.map((p) => {
                    const selected = p.id === selectedPatientId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPatientId(p.id)}
                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between text-xs transition-colors cursor-pointer ${
                          selected ? 'bg-teal-50 text-teal-900' : 'hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="truncate">
                          <span className="font-semibold">{p.fullName}</span>
                          <span className="ml-2 font-mono text-[11px] text-slate-500 tabular-nums">
                            {p.uhid}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            · {formatAgeDisplay(p.ageValue, p.ageUnit)}/{p.sex[0]} · {p.ward}
                          </span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">UHID *</label>
                    <input
                      type="text"
                      value={newPat.uhid}
                      onChange={(e) => setNewPat({ ...newPat, uhid: e.target.value })}
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">
                      Patient Name *
                    </label>
                    <input
                      type="text"
                      value={newPat.fullName}
                      onChange={(e) => setNewPat({ ...newPat, fullName: e.target.value })}
                      placeholder="Full Name"
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Age *</label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={newPat.ageValue}
                      onChange={(e) => setNewPat({ ...newPat, ageValue: e.target.value })}
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Unit</label>
                    <select
                      value={newPat.ageUnit}
                      onChange={(e) =>
                        setNewPat({ ...newPat, ageUnit: e.target.value as AgeUnit })
                      }
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    >
                      <option value="days">Days</option>
                      <option value="months">Months</option>
                      <option value="years">Years</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Sex</label>
                    <select
                      value={newPat.sex}
                      onChange={(e) =>
                        setNewPat({ ...newPat, sex: e.target.value as PatientSex })
                      }
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Ward</label>
                    <select
                      value={newPat.ward}
                      onChange={(e) => setNewPat({ ...newPat, ward: e.target.value })}
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    >
                      {PGICH_WARDS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">
                      Referring Doctor
                    </label>
                    <input
                      type="text"
                      value={newPat.referringDoctor}
                      onChange={(e) => setNewPat({ ...newPat, referringDoctor: e.target.value })}
                      className="rounded-lg mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Reference Bracket:{' '}
                  <span className="font-medium text-slate-800">
                    {AGE_GROUP_LABELS[inlineAgeGroup]}
                  </span>
                </p>
              </div>
            )}
          </div>

          {/* Step 2: Pathology Service Picker */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">2. Pathology Service</h3>
              <span className="text-[11px] text-slate-500">
                {serviceMeta.workflowLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SERVICE_CATEGORY_LIST.map((cat) => {
                const meta = SERVICE_META[cat];
                const active = serviceCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectService(cat)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? `${meta.accentBorder} ${meta.accentBg} ${meta.accentText}`
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{meta.shortLabel}</span>
                      <span className="font-mono text-[10px] opacity-80">{meta.code}</span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] opacity-75">
                      TAT: {cat === 'hematology' ? '24h / 14d' : meta.tatLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Panels for Selected Service */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900">
              3. Select {serviceMeta.label} Panels
            </h3>
            <div
              className={`grid gap-2.5 ${
                PANELS_BY_SERVICE[serviceCategory].length === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-1 sm:grid-cols-2'
              }`}
            >
              {PANELS_BY_SERVICE[serviceCategory].map((key) => {
                const meta = PANEL_METADATA[key];
                const checked = panels.includes(key);
                const canToggleOff = PANELS_BY_SERVICE[serviceCategory].length > 1;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (canToggleOff) togglePanel(key);
                    }}
                    className={`rounded-xl p-3 border text-left transition-colors ${
                      canToggleOff ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      checked
                        ? 'border-teal-600 bg-teal-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">{meta.label}</span>
                      <span
                        className={`rounded w-4 h-4 flex items-center justify-center border text-[10px] shrink-0 ${
                          checked
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span className={`inline-block w-2 h-2 rounded-full ${meta.tubeDotClass}`} />
                      <span>{meta.tubeLabel}</span>
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span>Required containers:</span>
              {requiredSpecimens.map((st) => (
                <span key={st} className="inline-flex items-center gap-1 font-medium text-slate-800">
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${SPECIMEN_DOT_MAP[st]?.dot ?? 'bg-slate-400'}`}
                  />
                  {SPECIMEN_DOT_MAP[st]?.label ?? st}
                </span>
              ))}
            </div>
          </div>

          {/* Step 4: Priority & Clinical Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <h3 className="text-xs font-bold text-slate-900">4. Turnaround &amp; Priority</h3>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriority('routine')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${
                    priority === 'routine' || !supportsStat
                      ? 'border-teal-600 bg-teal-50/60 text-teal-900 font-semibold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div>Routine</div>
                  <div className="font-mono text-[10px] font-normal opacity-80">
                    {routineSlaLabel} SLA
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!supportsStat}
                  onClick={() => setPriority('stat')}
                  className={`rounded-xl border px-3 py-2 text-left text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                    supportsStat && priority === 'stat'
                      ? 'border-rose-600 bg-rose-50 text-rose-900 font-semibold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <div>STAT / Urgent</div>
                  <div className="font-mono text-[10px] font-normal opacity-80">
                    {supportsStat ? '1 hr SLA' : 'Routine only'}
                  </div>
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Active target:{' '}
                <span className="font-mono font-medium text-slate-800">{slaLabel}</span>
              </p>
              <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markCollectedNow}
                  onChange={(e) => setMarkCollectedNow(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>Mark specimen collected now (starts TAT clock)</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900">
                Clinical History / Indication
              </label>
              <textarea
                rows={4}
                value={clinicalHistory}
                onChange={(e) => setClinicalHistory(e.target.value)}
                placeholder={
                  serviceCategory === 'histopathology'
                    ? 'e.g., Right cervical lymph node excision; R/O lymphoma vs granulomatous inflammation...'
                    : serviceCategory === 'cytopathology'
                      ? 'e.g., FNAC left axillary swelling x 3 weeks; R/O reactive lymphadenitis...'
                      : serviceCategory === 'clinical_pathology'
                        ? 'e.g., Fever with dysuria; routine urine microscopy evaluation...'
                        : 'e.g., Persistent fever, pallor, hepatosplenomegaly; R/O acute leukemia or anemia...'
                }
                className="rounded-xl mt-2 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit('barcode')}
              className={`rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                isFullAccess
                  ? 'border border-teal-200 bg-white text-teal-800 hover:bg-teal-50'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              {submitting ? 'Creating...' : 'Create & Print Barcodes'}
            </button>
            {isFullAccess && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit('workbench')}
                className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {submitting
                  ? 'Creating...'
                  : serviceCategory === 'hematology'
                    ? 'Create & Open Hematology'
                    : `Create & Open ${serviceMeta.shortLabel}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

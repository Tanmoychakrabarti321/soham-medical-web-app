import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Calculator,
  CheckCircle2,
  FileText,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  AGE_GROUP_LABELS,
  autoCalculateCBCIndices,
  autoCalculateINR,
  autoCalculateReticIndices,
  BMA_EXAM_FINDINGS,
  computeDifferentialSum,
  evaluateFlag,
  formatAgeDisplay,
  formatRange,
  HEMATOLOGY_SPECS,
  PANEL_METADATA,
  PBS_TEMPLATES,
  scanOrderFlags,
  type ValueFlag,
} from '../lib/hematologyEngine';
import {
  saveWorkbenchResults,
  verifyAndReleaseOrder,
} from '../lib/lisService';
import { computeTatMetrics, ORDER_STATUS_META } from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  hasFullAccessRole,
  STAFF_ROLE_META,
  type BMAResults,
  type BMBResults,
  type CBCResults,
  type CoagResults,
  type CriticalAlert,
  type LabOrder,
  type OrderResults,
  type PanelKey,
  type PBSResults,
  type SpecialHematologyResults,
  type StaffProfile,
} from '../types/lis';

interface HematologyWorkbenchViewProps {
  orders: LabOrder[];
  selectedOrderId: string | null;
  nowMs: number;
  staffProfile: StaffProfile;
  onSelectOrder: (orderId: string) => void;
  onOpenReport: (order: LabOrder) => void;
  onOpenBarcode: (order: LabOrder) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const CBC_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'cbc');
const COAG_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'coag');
const SPECIAL_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'special');

function flagBadgeText(flag: ValueFlag): { text: string; cls: string } {
  switch (flag) {
    case 'LL':
      return { text: 'LL CRITICAL', cls: 'font-semibold text-rose-700' };
    case 'HH':
      return { text: 'HH CRITICAL', cls: 'font-semibold text-rose-700' };
    case 'L':
      return { text: 'L (Low)', cls: 'font-medium text-amber-700' };
    case 'H':
      return { text: 'H (High)', cls: 'font-medium text-amber-700' };
    case 'normal':
      return { text: 'Normal', cls: 'text-emerald-700' };
    default:
      return { text: '—', cls: 'text-slate-400' };
  }
}

export function HematologyWorkbenchView({
  orders,
  selectedOrderId,
  nowMs,
  staffProfile,
  onSelectOrder,
  onOpenReport,
  onOpenBarcode,
  onToast,
}: HematologyWorkbenchViewProps) {
  const worklistOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'rejected' &&
          getOrderServiceCategory(o) === 'hematology',
      ),
    [orders],
  );

  const activeOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = worklistOrders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return (
      worklistOrders.find((o) => o.status !== 'verified') ??
      worklistOrders[0] ??
      null
    );
  }, [worklistOrders, selectedOrderId]);

  const [activePanel, setActivePanel] = useState<PanelKey>('cbc');
  const [draftResults, setDraftResults] = useState<OrderResults>({});
  const [draftCritical, setDraftCritical] = useState<CriticalAlert>({
    hasCritical: false,
    flaggedSummary: '',
    notifiedTo: '',
    notifiedAt: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeOrder) return;
    setDraftResults({
      cbc: { ...(activeOrder.results.cbc ?? {}) },
      pbs: { ...(activeOrder.results.pbs ?? {}) },
      coag: { ...(activeOrder.results.coag ?? {}) },
      special: { ...(activeOrder.results.special ?? {}) },
      bma: {
        ...(activeOrder.results.bma ?? {}),
        examFindings: [...(activeOrder.results.bma?.examFindings ?? [])],
      },
      bmb: { ...(activeOrder.results.bmb ?? {}) },
    });
    setDraftCritical({
      hasCritical: activeOrder.criticalAlert.hasCritical,
      flaggedSummary: activeOrder.criticalAlert.flaggedSummary,
      notifiedTo: activeOrder.criticalAlert.notifiedTo,
      notifiedAt: activeOrder.criticalAlert.notifiedAt,
      notes: activeOrder.criticalAlert.notes,
    });
    const firstPanel = activeOrder.requestedPanels.find((p) =>
      ['cbc', 'pbs', 'coag', 'special', 'bma', 'bmb'].includes(p),
    );
    setActivePanel(firstPanel ?? 'cbc');
  }, [activeOrder?.id]);

  const ageGroup = activeOrder?.patientSnapshot.ageGroup ?? 'child_1_6';
  const liveScan = useMemo(
    () => scanOrderFlags(draftResults, ageGroup),
    [draftResults, ageGroup],
  );
  const diffSum = useMemo(
    () => computeDifferentialSum(draftResults.cbc),
    [draftResults.cbc],
  );

  const canVerify = hasFullAccessRole(staffProfile.role);
  const isReadOnly = !hasFullAccessRole(staffProfile.role);

  const updateCbcField = (key: keyof CBCResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      cbc: { ...(prev.cbc ?? {}), [key]: value },
    }));
  };

  const updatePbsField = (key: keyof PBSResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      pbs: { ...(prev.pbs ?? {}), [key]: value },
    }));
  };

  const updateCoagField = (key: keyof CoagResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      coag: { ...(prev.coag ?? {}), [key]: value },
    }));
  };

  const updateSpecialField = (key: keyof SpecialHematologyResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      special: { ...(prev.special ?? {}), [key]: value },
    }));
  };

  const updateBmaField = (key: keyof BMAResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      bma: { ...(prev.bma ?? {}), [key]: value },
    }));
  };

  const toggleBmaFinding = (finding: string) => {
    setDraftResults((prev) => {
      const current = prev.bma?.examFindings ?? [];
      const next = current.includes(finding)
        ? current.filter((item) => item !== finding)
        : [...current, finding];
      return {
        ...prev,
        bma: { ...(prev.bma ?? {}), examFindings: next },
      };
    });
  };

  const updateBmbField = (key: keyof BMBResults, value: string) => {
    setDraftResults((prev) => ({
      ...prev,
      bmb: { ...(prev.bmb ?? {}), [key]: value },
    }));
  };

  const handleAutoCalcCbc = () => {
    const calculated = autoCalculateCBCIndices(draftResults.cbc ?? {});
    setDraftResults((prev) => ({ ...prev, cbc: calculated }));
    onToast('Calculated MCV, MCH, and MCHC from Hb, RBC, and HCT.', 'info');
  };

  const handleAutoCalcInr = () => {
    const calculated = autoCalculateINR(draftResults.coag ?? {});
    setDraftResults((prev) => ({ ...prev, coag: calculated }));
    onToast('Calculated INR from PT, Control PT, and ISI.', 'info');
  };

  const handleAutoCalcRetic = () => {
    const calculated = autoCalculateReticIndices(
      draftResults.special ?? {},
      draftResults.cbc,
      ageGroup,
    );
    setDraftResults((prev) => ({ ...prev, special: calculated }));
    onToast('Calculated Absolute Reticulocyte Count, Corrected Retic %, and RPI.', 'info');
  };

  const handleSave = async (submitForVerification: boolean) => {
    if (!activeOrder) return;
    setSaving(true);
    try {
      await saveWorkbenchResults(
        staffProfile,
        activeOrder,
        draftResults,
        draftCritical,
        submitForVerification,
      );
      onToast(
        submitForVerification
          ? `${activeOrder.accessionId} submitted to Pathologist Verification Queue.`
          : `Saved draft results for ${activeOrder.accessionId}.`,
        'success',
      );
    } catch {
      onToast('Could not save workbench results.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    if (!activeOrder || !canVerify) return;
    setSaving(true);
    try {
      await verifyAndReleaseOrder(
        staffProfile,
        activeOrder,
        draftResults,
        draftCritical,
      );
      onToast(
        `Verified and released ${activeOrder.accessionId} (${activeOrder.verificationCode}).`,
        'success',
      );
    } catch {
      onToast('Could not verify report. Check Junior Resident, Senior Resident, or Consultant permissions.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!activeOrder) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
        <p className="text-sm font-medium text-slate-900">No active orders in workbench</p>
        <p className="mt-1 text-xs text-slate-500">
          Accession a new order or load sample PGICH cases from Overview to begin entering hematology results.
        </p>
      </div>
    );
  }

  const tat = computeTatMetrics(activeOrder, nowMs);
  const statusMeta = ORDER_STATUS_META[activeOrder.status];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Worklist Rail (3 cols) */}
      <aside className="rounded-2xl xl:col-span-3 border border-slate-200 bg-white">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">Workbench Queue</h2>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {worklistOrders.length} cases
          </span>
        </div>
        <div className="divide-y divide-slate-200 max-h-[72vh] overflow-y-auto">
          {worklistOrders.map((ord) => {
            const selected = ord.id === activeOrder.id;
            const meta = ORDER_STATUS_META[ord.status];
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => onSelectOrder(ord.id)}
                className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                  selected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {ord.accessionId}
                  </span>
                  {ord.priority === 'stat' && (
                    <span className="text-[10px] font-semibold text-rose-700">STAT</span>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-800 truncate">
                  {ord.patientSnapshot.fullName}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className={meta.textClass}>
                    {meta.glyph} {meta.label}
                  </span>
                  {ord.criticalAlert.hasCritical && (
                    <span className="font-semibold text-rose-700">Critical</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Clinical Entry Stage (9 cols) */}
      <div className="xl:col-span-9 space-y-5">
        {/* Patient & Order Header Strip */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {activeOrder.accessionId}
                </span>
                <span className="text-slate-300">·</span>
                <span className={`font-medium ${statusMeta.textClass}`}>
                  {statusMeta.glyph} {statusMeta.label}
                </span>
                <span className="text-slate-300">·</span>
                <span
                  className={
                    activeOrder.priority === 'stat'
                      ? 'font-semibold text-rose-700'
                      : 'text-slate-600'
                  }
                >
                  {activeOrder.priority.toUpperCase()} ({tat.label})
                </span>
              </div>
              <h1 className="mt-1.5 text-lg font-bold text-slate-900">
                {activeOrder.patientSnapshot.fullName}
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">
                <span className="font-mono">{activeOrder.patientSnapshot.uhid}</span>
                {' · '}
                {formatAgeDisplay(
                  activeOrder.patientSnapshot.ageValue,
                  activeOrder.patientSnapshot.ageUnit,
                )}
                /{activeOrder.patientSnapshot.sex}
                {' · '}
                <span className="font-medium text-slate-800">
                  {AGE_GROUP_LABELS[activeOrder.patientSnapshot.ageGroup]}
                </span>
                {' · '}
                {activeOrder.patientSnapshot.ward}
              </p>
              {activeOrder.clinicalHistory && (
                <p className="mt-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-3 py-2">
                  <span className="font-medium text-slate-800">Clinical Indication:</span>{' '}
                  {activeOrder.clinicalHistory}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenBarcode(activeOrder)}
                className="rounded-2xl inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Tube Labels</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenReport(activeOrder)}
                className="rounded-2xl inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {activeOrder.status === 'verified' ? 'Print Official Report' : 'Preview Report'}
                </span>
              </button>
            </div>
          </div>

          {/* Panel Navigation Bar */}
          <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
              {(['cbc', 'pbs', 'coag', 'special', 'bma', 'bmb'] as PanelKey[]).map((key) => {
                const requested = activeOrder.requestedPanels.includes(key);
                const selected = activePanel === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivePanel(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      selected
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : requested
                          ? 'text-slate-700 hover:text-slate-900'
                          : 'text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    {PANEL_METADATA[key].shortLabel}
                    {requested ? '' : ''}
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {liveScan.abnormalCount} abnormal ·{' '}
              <span className={liveScan.hasCritical ? 'font-semibold text-rose-700' : ''}>
                {liveScan.criticalItems.length} critical
              </span>
            </div>
          </div>
        </section>

        {/* Critical Panic Value Escalation Strip */}
        {liveScan.hasCritical && (
          <section className="border border-rose-200 bg-rose-50/70 p-5 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
              <div className="flex-1">
                <h2 className="text-xs font-semibold text-rose-900">
                  Critical Panic Value Alert — Immediate Clinical Call-Back Required
                </h2>
                <p className="mt-1 font-mono text-xs text-rose-800">
                  {liveScan.criticalItems.join('  ·  ')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-rose-900">
                  Notified Clinician / Ward Resident
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftCritical.notifiedTo}
                  onChange={(e) =>
                    setDraftCritical({ ...draftCritical, notifiedTo: e.target.value })
                  }
                  placeholder="Dr. Name (Ward SR)"
                  className="mt-1 w-full border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-rose-900">
                  Call-Back Time (IST)
                </label>
                <div className="mt-1 flex gap-1">
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftCritical.notifiedAt}
                    onChange={(e) =>
                      setDraftCritical({ ...draftCritical, notifiedAt: e.target.value })
                    }
                    placeholder="HH:MM"
                    className="w-full border border-rose-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftCritical({
                          ...draftCritical,
                          notifiedAt: new Date().toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          }),
                        })
                      }
                      className="border border-rose-200 bg-white px-2.5 text-[11px] font-medium text-rose-800 hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                    >
                      Now
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-rose-900">
                  Read-Back Confirmation Notes
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftCritical.notes}
                  onChange={(e) =>
                    setDraftCritical({ ...draftCritical, notes: e.target.value })
                  }
                  placeholder="Read-back verified by clinician"
                  className="mt-1 w-full border border-rose-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>
          </section>
        )}

        {/* Active Panel Content */}
        <section className="rounded-2xl border border-slate-200 bg-white">
          {/* PANEL 1: CBC */}
          {activePanel === 'cbc' && (
            <div>
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Complete Blood Count (CBC) &amp; Differential
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Reference intervals auto-adjusted for {AGE_GROUP_LABELS[ageGroup]}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      diffSum === 100
                        ? 'text-emerald-700 font-medium'
                        : diffSum === 0
                          ? 'text-slate-400'
                          : 'text-amber-700 font-semibold'
                    }`}
                  >
                    DLC Total: {diffSum}%{diffSum > 0 && diffSum !== 100 ? ' (Check = 100%)' : ''}
                  </span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={handleAutoCalcCbc}
                      className="inline-flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Calculator className="w-3.5 h-3.5 text-teal-700" />
                      <span>Auto-Calc Indices</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                      <th className="py-2 pl-5 pr-3">Parameter</th>
                      <th className="py-2 px-3 w-36">Measured Value</th>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Age-Matched Reference</th>
                      <th className="py-2 pl-3 pr-5 text-right">Interpretation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {CBC_SPECS.map((spec) => {
                      const val = (draftResults.cbc?.[spec.key as keyof CBCResults] ?? '') as string;
                      const flag = evaluateFlag(spec.key, val, ageGroup);
                      const f = flagBadgeText(flag);
                      return (
                        <tr
                          key={spec.key}
                          className={
                            flag === 'LL' || flag === 'HH'
                              ? 'bg-rose-50/40'
                              : flag === 'L' || flag === 'H'
                                ? 'bg-amber-50/30'
                                : ''
                          }
                        >
                          <td className="py-2 pl-5 pr-3 font-medium text-slate-800">
                            {spec.label}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              disabled={isReadOnly}
                              value={val}
                              onChange={(e) =>
                                updateCbcField(spec.key as keyof CBCResults, e.target.value)
                              }
                              placeholder="—"
                              className="rounded-2xl w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                            {spec.unit}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-600 tabular-nums">
                            {formatRange(spec.key, ageGroup)}
                          </td>
                          <td className={`py-2 pl-3 pr-5 text-right font-mono text-[11px] ${f.cls}`}>
                            {f.text}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PANEL 2: PERIPHERAL BLOOD SMEAR */}
          {activePanel === 'pbs' && (
            <div className="p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Peripheral Blood Smear (PBS) &amp; Morphology Review
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Leishman / Giemsa stained smear examination · Select a PGICH clinical template or customize
                  </p>
                </div>
              </div>

              {!isReadOnly && (
                <div>
                  <p className="text-[11px] font-medium text-slate-500 mb-2">
                    Quick Clinical Morphology Templates
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {PBS_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          setDraftResults((prev) => ({
                            ...prev,
                            pbs: { ...(prev.pbs ?? {}), ...tpl.data },
                          }))
                        }
                        className="border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50/60 hover:text-teal-800 transition-colors cursor-pointer"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    RBC Morphology
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftResults.pbs?.rbcMorphology ?? ''}
                    onChange={(e) => updatePbsField('rbcMorphology', e.target.value)}
                    placeholder="Normocytic normochromic, microcytosis, target cells, polychromasia..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    WBC Morphology
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftResults.pbs?.wbcMorphology ?? ''}
                    onChange={(e) => updatePbsField('wbcMorphology', e.target.value)}
                    placeholder="Toxic granulation, left shift, atypical lymphocytes, blasts..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Platelet Adequacy &amp; Morphology
                  </label>
                  <textarea
                    rows={2}
                    disabled={isReadOnly}
                    value={draftResults.pbs?.plateletMorphology ?? ''}
                    onChange={(e) => updatePbsField('plateletMorphology', e.target.value)}
                    placeholder="Adequate on smear, giant platelets, clumping absent..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Peripheral Blasts (%)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={draftResults.pbs?.blastsPercent ?? ''}
                      onChange={(e) => updatePbsField('blastsPercent', e.target.value)}
                      placeholder="0"
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">
                      ≥ 5% triggers critical alert
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      nRBCs / 100 WBC
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      disabled={isReadOnly}
                      value={draftResults.pbs?.nrbcPer100Wbc ?? ''}
                      onChange={(e) => updatePbsField('nrbcPer100Wbc', e.target.value)}
                      placeholder="0"
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Hemoparasites
                </label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftResults.pbs?.hemoparasites ?? ''}
                  onChange={(e) => updatePbsField('hemoparasites', e.target.value)}
                  placeholder="No hemoparasite seen."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-900">
                  Pathologist Peripheral Smear Impression &amp; Advice
                </label>
                <textarea
                  rows={3}
                  disabled={isReadOnly}
                  value={draftResults.pbs?.impression ?? ''}
                  onChange={(e) => updatePbsField('impression', e.target.value)}
                  placeholder="Final hematopathology impression and follow-up recommendations..."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>
            </div>
          )}

          {/* PANEL 3: COAGULATION PROFILE */}
          {activePanel === 'coag' && (
            <div>
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Coagulation Profile (3.2% Sodium Citrate)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Automated optical coagulometer · Age-adjusted PT, INR, APTT, Fibrinogen &amp; D-Dimer
                  </p>
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={handleAutoCalcInr}
                    className="inline-flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-teal-700" />
                    <span>Auto-Calc INR</span>
                  </button>
                )}
              </div>

              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500">Mean Normal PT Control (sec)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.coag?.ptControl ?? '12.0'}
                    onChange={(e) => updateCoagField('ptControl', e.target.value)}
                    className="rounded-2xl mt-1 w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">Reagent ISI</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.coag?.isi ?? '1.15'}
                    onChange={(e) => updateCoagField('isi', e.target.value)}
                    className="rounded-2xl mt-1 w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500">APTT Control (sec)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.coag?.apttControl ?? '30.0'}
                    onChange={(e) => updateCoagField('apttControl', e.target.value)}
                    className="rounded-2xl mt-1 w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                      <th className="py-2 pl-5 pr-3">Coagulation Parameter</th>
                      <th className="py-2 px-3 w-36">Measured Value</th>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Reference Interval</th>
                      <th className="py-2 pl-3 pr-5 text-right">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {COAG_SPECS.map((spec) => {
                      const val = (draftResults.coag?.[spec.key as keyof CoagResults] ?? '') as string;
                      const flag = evaluateFlag(spec.key, val, ageGroup);
                      const f = flagBadgeText(flag);
                      return (
                        <tr
                          key={spec.key}
                          className={
                            flag === 'LL' || flag === 'HH'
                              ? 'bg-rose-50/40'
                              : flag === 'L' || flag === 'H'
                                ? 'bg-amber-50/30'
                                : ''
                          }
                        >
                          <td className="py-2.5 pl-5 pr-3 font-medium text-slate-800">
                            {spec.label}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              disabled={isReadOnly}
                              value={val}
                              onChange={(e) =>
                                updateCoagField(spec.key as keyof CoagResults, e.target.value)
                              }
                              placeholder="—"
                              className="rounded-2xl w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                            {spec.unit}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 tabular-nums">
                            {formatRange(spec.key, ageGroup)}
                          </td>
                          <td className={`py-2.5 pl-3 pr-5 text-right font-mono text-[11px] ${f.cls}`}>
                            {f.text}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PANEL 4: RETICULOCYTE, ESR & SPECIAL HEMATOLOGY */}
          {activePanel === 'special' && (
            <div>
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Reticulocyte Count, ESR &amp; Special Hematology
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Reticulocyte indices auto-linked with CBC RBC &amp; HCT · Westergren ESR &amp; hemolytic screens
                  </p>
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={handleAutoCalcRetic}
                    className="inline-flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5 text-teal-700" />
                    <span>Auto-Calc Retic &amp; RPI</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-500">
                      <th className="py-2 pl-5 pr-3">Quantitative Test</th>
                      <th className="py-2 px-3 w-36">Value</th>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Reference Interval</th>
                      <th className="py-2 pl-3 pr-5 text-right">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {SPECIAL_SPECS.map((spec) => {
                      const val = (draftResults.special?.[
                        spec.key as keyof SpecialHematologyResults
                      ] ?? '') as string;
                      const flag = evaluateFlag(spec.key, val, ageGroup);
                      const f = flagBadgeText(flag);
                      return (
                        <tr key={spec.key}>
                          <td className="py-2.5 pl-5 pr-3 font-medium text-slate-800">
                            {spec.label}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              inputMode="decimal"
                              disabled={isReadOnly}
                              value={val}
                              onChange={(e) =>
                                updateSpecialField(
                                  spec.key as keyof SpecialHematologyResults,
                                  e.target.value,
                                )
                              }
                              placeholder="—"
                              className="rounded-2xl w-28 border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 tabular-nums focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                            {spec.unit}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 tabular-nums">
                            {formatRange(spec.key, ageGroup)}
                          </td>
                          <td className={`py-2.5 pl-3 pr-5 text-right font-mono text-[11px] ${f.cls}`}>
                            {f.text}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {[
                  { key: 'sicklingTest', label: 'Sickling Test (2% Metabisulfite)', opts: ['', 'Negative', 'Positive'] },
                  { key: 'g6pdScreen', label: 'G6PD Screening (Fluorescent)', opts: ['', 'Normal (Non-Deficient)', 'Deficient', 'Borderline'] },
                  { key: 'dct', label: 'Direct Coombs Test (DAT)', opts: ['', 'Negative', 'Positive (1+)', 'Positive (2+)', 'Positive (3+)', 'Positive (4+)'] },
                  { key: 'ict', label: 'Indirect Coombs Test (IAT)', opts: ['', 'Negative', 'Positive'] },
                  { key: 'malariaPanel', label: 'Malaria Antigen / Thick Smear', opts: ['', 'Negative (Pf/Pv)', 'Positive — P. vivax', 'Positive — P. falciparum', 'Mixed Pf/Pv'] },
                ].map((item) => (
                  <div key={item.key}>
                    <label className="block text-[11px] font-medium text-slate-700">
                      {item.label}
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={
                        (draftResults.special?.[item.key as keyof SpecialHematologyResults] ??
                          '') as string
                      }
                      onChange={(e) =>
                        updateSpecialField(
                          item.key as keyof SpecialHematologyResults,
                          e.target.value,
                        )
                      }
                      className="rounded-2xl mt-1 w-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                    >
                      {item.opts.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt || 'Not Performed'}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="px-5 pb-5">
                <label className="block text-xs font-medium text-slate-700">
                  Special Hematology Remarks
                </label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={draftResults.special?.specialNotes ?? ''}
                  onChange={(e) => updateSpecialField('specialNotes', e.target.value)}
                  placeholder="Optional hemolytic workup remarks or follow-up HPLC recommendation..."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>
            </div>
          )}

          {/* PANEL 5: BONE MARROW ASPIRATE (BMA) */}
          {activePanel === 'bma' && (
            <div className="p-5 space-y-5">
              <div className="pb-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Bone Marrow Aspirate (BMA) Report
                </h2>
                <p className="text-[11px] text-slate-500">
                  PGICH Bone Marrow Aspiration Requisition &amp; Smear Findings · Target TAT: 24 hrs
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">OPD / IPD</label>
                  <select
                    disabled={isReadOnly}
                    value={draftResults.bma?.opdIpd ?? 'IPD'}
                    onChange={(e) => updateBmaField('opdIpd', e.target.value)}
                    className="rounded-xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  >
                    <option value="IPD">IPD</option>
                    <option value="OPD">OPD</option>
                    <option value="Daycare">Daycare</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Department / Unit</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.deptUnit ?? ''}
                    onChange={(e) => updateBmaField('deptUnit', e.target.value)}
                    placeholder="e.g., PHO"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Previous BM Ref (if any)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.prevBmRef ?? ''}
                    onChange={(e) => updateBmaField('prevBmRef', e.target.value)}
                    placeholder="e.g., BM-441/26"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-medium text-slate-700">
                  Clinical Examination Findings
                </label>
                <div className="flex flex-wrap gap-2">
                  {BMA_EXAM_FINDINGS.map((finding) => {
                    const checked = (draftResults.bma?.examFindings ?? []).includes(finding);
                    return (
                      <button
                        key={finding}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => toggleBmaFinding(finding)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                          checked
                            ? 'border-rose-300 bg-rose-50 text-rose-800 font-semibold'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {checked ? '✓ ' : ''}{finding}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">CBC Hb (g/dL)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.cbcHb ?? ''}
                    onChange={(e) => updateBmaField('cbcHb', e.target.value)}
                    placeholder="e.g., 6.4"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">CBC TLC</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.cbcTlc ?? ''}
                    onChange={(e) => updateBmaField('cbcTlc', e.target.value)}
                    placeholder="e.g., 400"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">CBC Platelets</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.cbcPlatelets ?? ''}
                    onChange={(e) => updateBmaField('cbcPlatelets', e.target.value)}
                    placeholder="e.g., 41,000"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">M:E Ratio</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.meRatio ?? ''}
                    onChange={(e) => updateBmaField('meRatio', e.target.value)}
                    placeholder="e.g., 3:1"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Provisional Diagnosis</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.provisionalDiagnosis ?? ''}
                    onChange={(e) => updateBmaField('provisionalDiagnosis', e.target.value)}
                    placeholder="e.g., HR-AML post haplo HSCT with cytopenia"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Cellularity</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.cellularity ?? ''}
                    onChange={(e) => updateBmaField('cellularity', e.target.value)}
                    placeholder="e.g., Markedly hypocellular / Normocellular / Hypercellular"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">Specimen Description</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftResults.bma?.specimenDesc ?? ''}
                  onChange={(e) => updateBmaField('specimenDesc', e.target.value)}
                  placeholder="Received bone marrow aspirate and imprint smears."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Erythroid Series</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.erythroidSeries ?? ''}
                    onChange={(e) => updateBmaField('erythroidSeries', e.target.value)}
                    placeholder="Normoblastic / Megaloblastic..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Myeloid Series</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.myeloidSeries ?? ''}
                    onChange={(e) => updateBmaField('myeloidSeries', e.target.value)}
                    placeholder="Sequential maturation..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Megakaryocytes</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bma?.megakaryocytes ?? ''}
                    onChange={(e) => updateBmaField('megakaryocytes', e.target.value)}
                    placeholder="Adequate / Reduced / Absent..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Microscopic Examination</label>
                <textarea
                  rows={4}
                  disabled={isReadOnly}
                  value={draftResults.bma?.microscopicExam ?? ''}
                  onChange={(e) => updateBmaField('microscopicExam', e.target.value)}
                  placeholder="Detailed bone marrow aspirate & imprint smear microscopy..."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-xs font-semibold text-slate-900">Impression</label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftResults.bma?.impression ?? ''}
                    onChange={(e) => updateBmaField('impression', e.target.value)}
                    placeholder="Final bone marrow aspirate impression..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Advice / Correlation</label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftResults.bma?.advice ?? ''}
                      onChange={(e) => updateBmaField('advice', e.target.value)}
                      placeholder="e.g., Flow cytometry correlation."
                      className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Note</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bma?.note ?? ''}
                        onChange={(e) => updateBmaField('note', e.target.value)}
                        placeholder="Optional cautionary note..."
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Typed By</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bma?.typedBy ?? ''}
                        onChange={(e) => updateBmaField('typedBy', e.target.value)}
                        placeholder="Typist name"
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANEL 6: BONE MARROW BIOPSY (BMB) */}
          {activePanel === 'bmb' && (
            <div className="p-5 space-y-5">
              <div className="pb-4 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Bone Marrow Biopsy (Trephine Core) Report
                </h2>
                <p className="text-[11px] text-slate-500">
                  Formalin-fixed trephine biopsy histology · Target TAT: 14 days
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">OPD / IPD</label>
                  <select
                    disabled={isReadOnly}
                    value={draftResults.bmb?.opdIpd ?? 'IPD'}
                    onChange={(e) => updateBmbField('opdIpd', e.target.value)}
                    className="rounded-xl mt-1 w-full border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  >
                    <option value="IPD">IPD</option>
                    <option value="OPD">OPD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Department / Unit</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bmb?.deptUnit ?? ''}
                    onChange={(e) => updateBmbField('deptUnit', e.target.value)}
                    placeholder="e.g., Ped. Hem-Onc"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Consultant In-Charge</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bmb?.consultantInCharge ?? ''}
                    onChange={(e) => updateBmbField('consultantInCharge', e.target.value)}
                    placeholder="Dr. Name"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-700">Specimen Description</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bmb?.specimenDesc ?? ''}
                    onChange={(e) => updateBmbField('specimenDesc', e.target.value)}
                    placeholder="Bone marrow biopsy."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Core Length (cm)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bmb?.coreLengthCm ?? ''}
                    onChange={(e) => updateBmbField('coreLengthCm', e.target.value)}
                    placeholder="e.g., 1.1 cm"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700">Cellularity (%)</label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftResults.bmb?.cellularityPercent ?? ''}
                    onChange={(e) => updateBmbField('cellularityPercent', e.target.value)}
                    placeholder="e.g., 85-90%"
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">Gross Examination</label>
                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={draftResults.bmb?.grossExam ?? ''}
                  onChange={(e) => updateBmbField('grossExam', e.target.value)}
                  placeholder="Received single linear grey brown bone marrow biopsy core measuring..."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">Microscopic Examination</label>
                <textarea
                  rows={5}
                  disabled={isReadOnly}
                  value={draftResults.bmb?.microscopicExam ?? ''}
                  onChange={(e) => updateBmbField('microscopicExam', e.target.value)}
                  placeholder="Adequacy, marrow spaces, cellularity, trilineage hematopoiesis, fibrosis/granuloma..."
                  className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-xs font-semibold text-slate-900">Impression</label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftResults.bmb?.impression ?? ''}
                    onChange={(e) => updateBmbField('impression', e.target.value)}
                    placeholder="Final trephine bone marrow biopsy impression..."
                    className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                  />
                </div>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Correlate BMA Ref</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bmb?.correlateBmaRef ?? ''}
                        onChange={(e) => updateBmbField('correlateBmaRef', e.target.value)}
                        placeholder="e.g., BM-441/26"
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 font-mono text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Special Stains</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bmb?.specialStains ?? ''}
                        onChange={(e) => updateBmbField('specialStains', e.target.value)}
                        placeholder="e.g., Reticulin, Iron"
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Advice</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bmb?.advice ?? ''}
                        onChange={(e) => updateBmbField('advice', e.target.value)}
                        placeholder="Clinical & BMA correlation"
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Typed By</label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftResults.bmb?.typedBy ?? ''}
                        onChange={(e) => updateBmbField('typedBy', e.target.value)}
                        placeholder="Typist name"
                        className="rounded-xl mt-1 w-full border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              {activeOrder.status === 'verified' ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                  <CheckCircle2 className="w-4 h-4" />
                  Verified by {activeOrder.verifiedByName} ({activeOrder.verifiedByRegNo})
                </span>
              ) : !canVerify ? (
                <span className="text-slate-500">
                  Signed in as Technician · Result entry &amp; sign-off restricted to Residents &amp; Consultants.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <ShieldCheck className="w-4 h-4 text-teal-700" />
                  Authorized {STAFF_ROLE_META[staffProfile.role].label} ({staffProfile.displayName})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isReadOnly && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="rounded-xl inline-flex items-center gap-1.5 border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{activeOrder.status === 'verified' ? 'Save Amendment' : 'Save Draft'}</span>
                </button>
              )}

              {activeOrder.status !== 'verified' && !isReadOnly && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="rounded-xl inline-flex items-center gap-1.5 border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit for Sign-Off</span>
                </button>
              )}

              {canVerify && activeOrder.status !== 'verified' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleVerify}
                  className="rounded-xl inline-flex items-center gap-1.5 bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verify &amp; Release Report</span>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

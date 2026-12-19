import { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Check,
  CheckCircle2,
  FileText,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatAgeDisplay,
  IHC_HODGKIN_PRESET,
  SPECIAL_STAIN_OPTIONS,
  URINE_NORMAL_PRESET,
} from '../lib/hematologyEngine';
import {
  saveWorkbenchResults,
  updateOrderLifecycleStatus,
  verifyAndReleaseOrder,
} from '../lib/lisService';
import {
  computeTatMetrics,
  getServiceWorkflowStages,
  ORDER_STATUS_META,
} from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  hasFirstVerification,
  hasFullAccessRole,
  hasSecondVerification,
  isConsultantRole,
  SERVICE_META,
  STAFF_ROLE_META,
  type ClinicalPathResults,
  type CriticalAlert,
  type CytoResults,
  type HistoResults,
  type IHCMarkerRow,
  type LabOrder,
  type OrderResults,
  type OrderStatus,
  type ServiceCategory,
  type StaffProfile,
  type WorkflowMeta,
} from '../types/lis';

interface ServiceWorkbenchViewProps {
  orders: LabOrder[];
  selectedOrderId: string | null;
  selectedService: 'ALL' | ServiceCategory;
  nowMs: number;
  staffProfile: StaffProfile;
  onSelectOrder: (orderId: string) => void;
  onOpenReport: (order: LabOrder) => void;
  onOpenBarcode: (order: LabOrder) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const EMPTY_CRITICAL: CriticalAlert = {
  hasCritical: false,
  flaggedSummary: '',
  notifiedTo: '',
  notifiedAt: '',
  notes: '',
};

export function ServiceWorkbenchView({
  orders,
  selectedOrderId,
  selectedService,
  nowMs,
  staffProfile,
  onSelectOrder,
  onOpenReport,
  onOpenBarcode,
  onToast,
}: ServiceWorkbenchViewProps) {
  const worklistOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.status === 'rejected') return false;
      const cat = getOrderServiceCategory(o);
      if (cat === 'hematology') return false;
      if (selectedService !== 'ALL' && selectedService !== 'hematology' && cat !== selectedService) {
        return false;
      }
      return true;
    });
  }, [orders, selectedService]);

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

  const activeCategory: ServiceCategory = activeOrder
    ? getOrderServiceCategory(activeOrder)
    : 'histopathology';

  const [draftHisto, setDraftHisto] = useState<HistoResults>({});
  const [draftCyto, setDraftCyto] = useState<CytoResults>({});
  const [draftUrine, setDraftUrine] = useState<ClinicalPathResults>({});
  const [draftWorkflow, setDraftWorkflow] = useState<WorkflowMeta>({});
  const [histoSection, setHistoSection] = useState<'grossing' | 'staining' | 'reporting'>('grossing');
  const [cytoSection, setCytoSection] = useState<'staining' | 'reporting'>('staining');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeOrder) return;
    setDraftHisto({
      ...(activeOrder.results.histo ?? {}),
      ihcMarkers: activeOrder.results.histo?.ihcMarkers
        ? activeOrder.results.histo.ihcMarkers.map((r) => ({ ...r }))
        : [],
    });
    setDraftCyto({ ...(activeOrder.results.cyto ?? {}) });
    setDraftUrine({ ...(activeOrder.results.urine ?? {}) });
    setDraftWorkflow({
      ...(activeOrder.workflowMeta ?? {}),
      stainsOrdered: [...(activeOrder.workflowMeta?.stainsOrdered ?? [])],
    });

    const cat = getOrderServiceCategory(activeOrder);
    if (cat === 'histopathology') {
      if (activeOrder.status === 'staining') setHistoSection('staining');
      else if (
        activeOrder.status === 'reporting' ||
        activeOrder.status === 'in_analysis' ||
        activeOrder.status === 'pending_verification' ||
        activeOrder.status === 'verified'
      ) {
        setHistoSection('reporting');
      } else {
        setHistoSection('grossing');
      }
    } else if (cat === 'cytopathology') {
      if (
        activeOrder.status === 'reporting' ||
        activeOrder.status === 'in_analysis' ||
        activeOrder.status === 'pending_verification' ||
        activeOrder.status === 'verified'
      ) {
        setCytoSection('reporting');
      } else {
        setCytoSection('staining');
      }
    }
  }, [activeOrder?.id]);

  const isHisto = activeCategory === 'histopathology';
  const isConsultant = isConsultantRole(staffProfile.role);
  const canVerify = isHisto ? isConsultant : hasFullAccessRole(staffProfile.role);
  const isReadOnly = !hasFullAccessRole(staffProfile.role);
  const firstSigned = activeOrder ? hasFirstVerification(activeOrder) : false;
  const secondSigned = activeOrder ? hasSecondVerification(activeOrder) : false;
  const isSameAsFirstSigner = Boolean(
    isHisto && activeOrder && firstSigned && activeOrder.verifiedByUid === staffProfile.uid,
  );

  const toggleStainOption = (stain: string) => {
    setDraftWorkflow((prev) => {
      const current = prev.stainsOrdered ?? [];
      const next = current.includes(stain)
        ? current.filter((s) => s !== stain)
        : [...current, stain];
      return { ...prev, stainsOrdered: next };
    });
  };

  const buildOrderResults = (): OrderResults => {
    if (!activeOrder) return {};
    if (activeCategory === 'histopathology') {
      return {
        ...activeOrder.results,
        histo: {
          ...draftHisto,
          ihcMarkers: (draftHisto.ihcMarkers ?? []).filter(
            (r) => r.marker.trim() !== '' || r.interpretation.trim() !== '',
          ),
        },
      };
    }
    if (activeCategory === 'cytopathology') {
      return {
        ...activeOrder.results,
        cyto: { ...draftCyto },
      };
    }
    return {
      ...activeOrder.results,
      urine: {
        ...draftUrine,
        testName: draftUrine.testName || 'Urine Routine Microscopy',
      },
    };
  };

  const handleSave = async (
    submitForVerification: boolean,
    nextStatusOverride?: OrderStatus,
    auditSummary?: string,
  ) => {
    if (!activeOrder) return;
    setSaving(true);
    try {
      await saveWorkbenchResults(
        staffProfile,
        activeOrder,
        buildOrderResults(),
        activeOrder.criticalAlert ?? EMPTY_CRITICAL,
        submitForVerification,
        {
          workflowMeta: draftWorkflow,
          nextStatusOverride,
          auditSummary,
        },
      );
      if (submitForVerification) {
        onToast(`${activeOrder.accessionId} submitted for sign-off.`, 'success');
      } else if (nextStatusOverride) {
        onToast(
          `${activeOrder.accessionId} saved & moved to ${ORDER_STATUS_META[nextStatusOverride].label}.`,
          'success',
        );
      } else {
        onToast(`Saved draft for ${activeOrder.accessionId}.`, 'success');
      }
    } catch {
      onToast('Could not save case details.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStage = async (
    targetStatus: 'grossing' | 'staining' | 'reporting',
  ) => {
    if (!activeOrder) return;
    setSaving(true);
    try {
      const nextMeta: WorkflowMeta = {
        ...draftWorkflow,
        ...(targetStatus === 'grossing' ? { grossingCompletedBy: staffProfile.displayName } : {}),
        ...(targetStatus === 'staining' ? { stainingCompletedBy: staffProfile.displayName } : {}),
      };
      setDraftWorkflow(nextMeta);
      await saveWorkbenchResults(
        staffProfile,
        activeOrder,
        buildOrderResults(),
        activeOrder.criticalAlert ?? EMPTY_CRITICAL,
        false,
        {
          workflowMeta: nextMeta,
          nextStatusOverride: targetStatus,
          auditSummary: `Updated ${SERVICE_META[activeCategory].label} stage to ${ORDER_STATUS_META[targetStatus].label}.`,
        },
      );
      if (activeCategory === 'histopathology') {
        setHistoSection(targetStatus);
      } else if (activeCategory === 'cytopathology' && targetStatus !== 'grossing') {
        setCytoSection(targetStatus);
      }
      onToast(
        `${activeOrder.accessionId} moved to ${ORDER_STATUS_META[targetStatus].label}.`,
        'success',
      );
    } catch {
      await updateOrderLifecycleStatus(staffProfile, activeOrder, targetStatus, '', draftWorkflow);
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    if (!activeOrder || !canVerify || isSameAsFirstSigner) return;
    setSaving(true);
    try {
      const outcome = await verifyAndReleaseOrder(
        staffProfile,
        activeOrder,
        buildOrderResults(),
        activeOrder.criticalAlert ?? EMPTY_CRITICAL,
      );
      if (outcome === 'first_verified') {
        onToast(
          `1st Consultant sign-off saved for ${activeOrder.accessionId} (1/2). Awaiting 2nd Consultant.`,
          'success',
        );
      } else {
        onToast(
          `Verified & released ${activeOrder.accessionId} (${activeOrder.verificationCode}).`,
          'success',
        );
      }
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Could not verify report.';
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Keep message as-is
      }
      onToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const addIhcRow = () => {
    setDraftHisto((prev) => ({
      ...prev,
      ihcRequired: true,
      ihcMarkers: [...(prev.ihcMarkers ?? []), { marker: '', interpretation: '' }],
    }));
  };

  const updateIhcRow = (idx: number, field: keyof IHCMarkerRow, value: string) => {
    setDraftHisto((prev) => {
      const rows = [...(prev.ihcMarkers ?? [])];
      rows[idx] = { ...rows[idx], [field]: value };
      return { ...prev, ihcMarkers: rows };
    });
  };

  const removeIhcRow = (idx: number) => {
    setDraftHisto((prev) => ({
      ...prev,
      ihcMarkers: (prev.ihcMarkers ?? []).filter((_, i) => i !== idx),
    }));
  };

  const loadHodgkinPreset = () => {
    setDraftHisto((prev) => ({
      ...prev,
      ihcRequired: true,
      ihcRefNo: prev.ihcRefNo || `IHC-${new Date().getFullYear().toString().slice(-2)}/01`,
      ihcMarkers: IHC_HODGKIN_PRESET.map((r) => ({ ...r })),
    }));
    setDraftWorkflow((prev) => ({
      ...prev,
      ihcRequired: true,
      ihcMarkersRequested:
        prev.ihcMarkersRequested ||
        IHC_HODGKIN_PRESET.map((r) => r.marker).join(', '),
    }));
    onToast("Loaded Classical Hodgkin's IHC marker panel.", 'info');
  };

  if (!activeOrder) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
        <p className="text-sm font-semibold text-slate-900">
          No cases in this service queue
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Create a new Histopathology, Cytopathology, or Clinical Pathology order, or load sample PGICH cases from Dashboard.
        </p>
      </div>
    );
  }

  const serviceMeta = SERVICE_META[activeCategory];
  const tat = computeTatMetrics(activeOrder, nowMs);
  const statusMeta = ORDER_STATUS_META[activeOrder.status];
  const stages = getServiceWorkflowStages(activeCategory);
  const currentStageIndex = stages.findIndex((st) =>
    st.statuses.includes(activeOrder.status),
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Worklist Rail */}
      <aside className="rounded-2xl xl:col-span-3 border border-slate-200/90 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-xs font-bold text-slate-900">
            {selectedService === 'ALL' || selectedService === 'hematology'
              ? 'Anatomic & Clinical Queue'
              : `${SERVICE_META[selectedService].label} Queue`}
          </h2>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {worklistOrders.length}
          </span>
        </div>
        <div className="divide-y divide-slate-100 max-h-[72vh] overflow-y-auto">
          {worklistOrders.map((ord) => {
            const selected = ord.id === activeOrder.id;
            const meta = ORDER_STATUS_META[ord.status];
            const cat = getOrderServiceCategory(ord);
            const catMeta = SERVICE_META[cat];
            const ordTat = computeTatMetrics(ord, nowMs);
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
                  <span className={`text-[10px] font-semibold ${catMeta.accentText}`}>
                    {catMeta.shortLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-800 truncate">
                  {ord.patientSnapshot.fullName}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className={meta.textClass}>
                    {meta.glyph} {meta.label}
                  </span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      ordTat.state === 'overdue'
                        ? 'text-rose-700 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {ordTat.slaText}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Service Entry Area */}
      <div className="xl:col-span-9 space-y-5">
        {/* Patient & Workflow Header */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`font-semibold ${serviceMeta.accentText}`}>
                  {serviceMeta.label}
                </span>
                <span className="text-slate-300">·</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {activeOrder.accessionId}
                </span>
                <span className="text-slate-300">·</span>
                <span className={`font-medium ${statusMeta.textClass}`}>
                  {statusMeta.glyph} {statusMeta.label}
                </span>
                <span className="text-slate-300">·</span>
                <span
                  className={`font-mono tabular-nums ${
                    tat.state === 'overdue'
                      ? 'font-semibold text-rose-700'
                      : tat.state === 'due_soon'
                        ? 'font-semibold text-amber-700'
                        : 'text-slate-600'
                  }`}
                >
                  TAT: {tat.label}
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
                {activeOrder.patientSnapshot.ward}
                {' · '}
                Ref: {activeOrder.patientSnapshot.referringDoctor}
              </p>
              {activeOrder.clinicalHistory && (
                <p className="mt-2.5 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Clinical Details:</span>{' '}
                  {activeOrder.clinicalHistory}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenBarcode(activeOrder)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Barcode className="w-3.5 h-3.5" />
                <span>Container Labels</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenReport(activeOrder)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {activeOrder.status === 'verified' ? 'Print Official Report' : 'Preview Report'}
                </span>
              </button>
            </div>
          </div>

          {/* Service-Specific Workflow Stepper */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {stages.map((st, idx) => {
                const isActive = idx === currentStageIndex;
                const isDone =
                  activeOrder.status === 'verified' ||
                  (currentStageIndex >= 0 && idx < currentStageIndex);
                return (
                  <div
                    key={st.key}
                    className={`rounded-xl border px-3 py-2 text-xs transition-colors ${
                      isActive
                        ? 'border-teal-500 bg-teal-50/80 text-teal-900'
                        : isDone
                          ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800'
                          : 'border-slate-200 bg-slate-50/50 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold">
                        0{idx + 1}
                      </span>
                      {isDone && <Check className="w-3.5 h-3.5 text-emerald-700" />}
                    </div>
                    <p className="mt-0.5 font-semibold truncate">{st.shortLabel}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* HISTOPATHOLOGY WORKFLOW */}
        {activeCategory === 'histopathology' && (
          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { key: 'grossing', label: '1. Grossing' },
                    { key: 'staining', label: '2. Staining / Special / IHC' },
                    { key: 'reporting', label: '3. Microscopy & IHC Report' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setHistoSection(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      histoSection === tab.key
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                SLA: 14 days
              </span>
            </div>

            {/* Stage 1: Grossing */}
            {histoSection === 'grossing' && (
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      OPD / IPD
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={draftHisto.opdIpd ?? 'IPD'}
                      onChange={(e) => setDraftHisto({ ...draftHisto, opdIpd: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="OPD">OPD</option>
                      <option value="IPD">IPD</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Dept. / Unit
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.deptUnit ?? activeOrder.patientSnapshot.ward}
                      onChange={(e) => setDraftHisto({ ...draftHisto, deptUnit: e.target.value })}
                      placeholder="e.g., Ped. Surgery"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Consultant in Charge
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.consultantInCharge ?? activeOrder.patientSnapshot.referringDoctor}
                      onChange={(e) =>
                        setDraftHisto({ ...draftHisto, consultantInCharge: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Containers Received
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.containersCount ?? ''}
                      onChange={(e) =>
                        setDraftHisto({ ...draftHisto, containersCount: e.target.value })
                      }
                      placeholder="e.g., 2"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Blocks Submitted (Cassette Labels)
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.blocksSubmitted ?? ''}
                      onChange={(e) =>
                        setDraftHisto({ ...draftHisto, blocksSubmitted: e.target.value })
                      }
                      placeholder="e.g., A1, A2 (Gall bladder), A3 (Appendix)"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Specimen List (Numbered)
                  </label>
                  <textarea
                    rows={2}
                    disabled={isReadOnly}
                    value={draftHisto.specimenList ?? ''}
                    onChange={(e) => setDraftHisto({ ...draftHisto, specimenList: e.target.value })}
                    placeholder="1. Gall bladder&#10;2. Appendix"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Gross Examination Description (Container-wise)
                  </label>
                  <textarea
                    rows={6}
                    disabled={isReadOnly}
                    value={draftHisto.grossExam ?? ''}
                    onChange={(e) => setDraftHisto({ ...draftHisto, grossExam: e.target.value })}
                    placeholder="Received container(s) labelled as... Dimensions, outer surface, cut surface, wall thickness, lymph nodes, stones, growth..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Grossing Bench Notes / Instructions
                  </label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftWorkflow.grossingNotes ?? ''}
                    onChange={(e) =>
                      setDraftWorkflow({ ...draftWorkflow, grossingNotes: e.target.value })
                    }
                    placeholder="e.g., Decalcification required / submit entire lesion / serial sectioning"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>

                {!isReadOnly && (
                  <div className="pt-2 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('grossing')}
                      className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                    >
                      Save Grossing Stage
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('staining')}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Send to Staining / IHC →
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Stage 2: Staining & Special Stain / IHC Instructions */}
            {histoSection === 'staining' && (
              <div className="p-5 space-y-5">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Routine &amp; Special Stains Ordered
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Select stains to instruct the histopathology processing &amp; staining bench.
                  </p>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {SPECIAL_STAIN_OPTIONS.map((stain) => {
                      const checked = (draftWorkflow.stainsOrdered ?? []).includes(stain);
                      return (
                        <button
                          key={stain}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => toggleStainOption(stain)}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-60 ${
                            checked
                              ? 'border-teal-500 bg-teal-50 text-teal-900 font-semibold'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {checked ? '✓ ' : ''}
                          {stain}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={Boolean(draftWorkflow.specialStainRequired || draftHisto.specialStainUsed)}
                      onChange={(e) => {
                        setDraftWorkflow({ ...draftWorkflow, specialStainRequired: e.target.checked });
                        setDraftHisto({ ...draftHisto, specialStainUsed: e.target.checked });
                      }}
                      className="accent-teal-700"
                    />
                    <span>Special Stain Instructions Required</span>
                  </label>
                  {(draftWorkflow.specialStainRequired || draftHisto.specialStainUsed) && (
                    <textarea
                      rows={2}
                      disabled={isReadOnly}
                      value={draftWorkflow.specialStainInstructions ?? draftHisto.specialStainDetails ?? ''}
                      onChange={(e) => {
                        setDraftWorkflow({
                          ...draftWorkflow,
                          specialStainInstructions: e.target.value,
                        });
                        setDraftHisto({ ...draftHisto, specialStainDetails: e.target.value });
                      }}
                      placeholder="Specify block number, stain (e.g., PAS on A1, Reticulin on A2, Z-N for AFB) and reason..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-teal-600 focus:outline-none"
                    />
                  )}
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-indigo-950 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={isReadOnly}
                        checked={Boolean(draftWorkflow.ihcRequired || draftHisto.ihcRequired)}
                        onChange={(e) => {
                          setDraftWorkflow({ ...draftWorkflow, ihcRequired: e.target.checked });
                          setDraftHisto({ ...draftHisto, ihcRequired: e.target.checked });
                        }}
                        className="accent-teal-700"
                      />
                      <span>Immunohistochemistry (IHC) Required</span>
                    </label>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={loadHodgkinPreset}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Load Hodgkin&apos;s Panel</span>
                      </button>
                    )}
                  </div>
                  {(draftWorkflow.ihcRequired || draftHisto.ihcRequired) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-indigo-900">
                          IHC Markers Requested
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={draftWorkflow.ihcMarkersRequested ?? ''}
                          onChange={(e) =>
                            setDraftWorkflow({
                              ...draftWorkflow,
                              ihcMarkersRequested: e.target.value,
                            })
                          }
                          placeholder="e.g., CD20, CD3, PAX-5, CD30, CD15, Ki-67"
                          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-indigo-900">
                          IHC Lab Instructions
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={draftWorkflow.ihcInstructions ?? ''}
                          onChange={(e) =>
                            setDraftWorkflow({
                              ...draftWorkflow,
                              ihcInstructions: e.target.value,
                            })
                          }
                          placeholder="e.g., Cut 4-micron sections from Block A1 on charged slides"
                          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {!isReadOnly && (
                  <div className="pt-2 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('staining')}
                      className="rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-xs font-semibold text-violet-800 hover:bg-violet-100 cursor-pointer"
                    >
                      Save Staining / IHC Orders
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('reporting')}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Proceed to Reporting →
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Stage 3: Reporting + IHC Table */}
            {histoSection === 'reporting' && (
              <div className="p-5 space-y-5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Microscopic Examination (Block-wise, e.g. A1, A2:)
                  </label>
                  <textarea
                    rows={7}
                    disabled={isReadOnly}
                    value={draftHisto.microscopicExam ?? ''}
                    onChange={(e) =>
                      setDraftHisto({ ...draftHisto, microscopicExam: e.target.value })
                    }
                    placeholder="A1, A2: Sections examined show..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed focus:border-teal-600 focus:outline-none"
                  />
                </div>

                {/* Immunohistochemistry Result Table */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={Boolean(draftHisto.ihcRequired || (draftHisto.ihcMarkers?.length ?? 0) > 0)}
                          onChange={(e) =>
                            setDraftHisto({ ...draftHisto, ihcRequired: e.target.checked })
                          }
                          className="accent-teal-700"
                        />
                        <span>Immunohistochemistry (IHC) Table</span>
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draftHisto.ihcRefNo ?? ''}
                        onChange={(e) => setDraftHisto({ ...draftHisto, ihcRefNo: e.target.value })}
                        placeholder="IHC-26/26"
                        className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px]"
                      />
                    </div>
                    {!isReadOnly && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={loadHodgkinPreset}
                          className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50 cursor-pointer"
                        >
                          Hodgkin&apos;s Preset
                        </button>
                        <button
                          type="button"
                          onClick={addIhcRow}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Marker</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {(draftHisto.ihcMarkers?.length ?? 0) > 0 ? (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold text-slate-600">
                          <th className="py-2 pl-4 pr-2 w-40">Marker</th>
                          <th className="py-2 px-2">Interpretation</th>
                          {!isReadOnly && <th className="py-2 pr-4 w-10" />}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(draftHisto.ihcMarkers ?? []).map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-2 pl-4 pr-2">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={row.marker}
                                onChange={(e) => updateIhcRow(idx, 'marker', e.target.value)}
                                placeholder="e.g., CD30"
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1 font-mono text-xs"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={row.interpretation}
                                onChange={(e) =>
                                  updateIhcRow(idx, 'interpretation', e.target.value)
                                }
                                placeholder="Membranous and golgi zone positive in HRS cells"
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                              />
                            </td>
                            {!isReadOnly && (
                              <td className="py-2 pr-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => removeIhcRow(idx)}
                                  className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="px-4 py-3 text-[11px] text-slate-500">
                      No IHC markers added. Click &ldquo;Add Marker&rdquo; or load the Hodgkin&apos;s Panel preset if required.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-900">
                    Final Impression / Diagnosis
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftHisto.impression ?? ''}
                    onChange={(e) => setDraftHisto({ ...draftHisto, impression: e.target.value })}
                    placeholder="Histomorphological (and immunohistochemical) features are suggestive of..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Advice / Clinical Correlation
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.advice ?? ''}
                      onChange={(e) => setDraftHisto({ ...draftHisto, advice: e.target.value })}
                      placeholder="e.g., Clinical correlation."
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Typed By
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftHisto.typedBy ?? ''}
                      onChange={(e) => setDraftHisto({ ...draftHisto, typedBy: e.target.value })}
                      placeholder="Operator / Typist Name"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* CYTOPATHOLOGY WORKFLOW */}
        {activeCategory === 'cytopathology' && (
          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { key: 'staining', label: '1. Staining & Special Stain' },
                    { key: 'reporting', label: '2. Cytology Reporting' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCytoSection(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      cytoSection === tab.key
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                SLA: 72 hrs
              </span>
            </div>

            {cytoSection === 'staining' && (
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Procedure Type
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={draftCyto.procedureType ?? 'FNAC'}
                      onChange={(e) =>
                        setDraftCyto({ ...draftCyto, procedureType: e.target.value })
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="FNAC">FNAC</option>
                      <option value="Body Fluid Cytology">Body Fluid Cytology</option>
                      <option value="CSF Cytology">CSF Cytology</option>
                      <option value="Pap Smear">Pap Smear</option>
                      <option value="Sputum / BAL">Sputum / BAL</option>
                      <option value="Urine Cytology">Urine Cytology</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Specimen Site &amp; Size
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftCyto.specimenSite ?? ''}
                      onChange={(e) =>
                        setDraftCyto({ ...draftCyto, specimenSite: e.target.value })
                      }
                      placeholder="e.g., Right cervical lymph node (1.5 × 1.0 cm)"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Slides Prepared
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftCyto.slidesPrepared ?? ''}
                      onChange={(e) =>
                        setDraftCyto({ ...draftCyto, slidesPrepared: e.target.value })
                      }
                      placeholder="e.g., 4 smears (2 MGG, 2 Pap)"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Staining Done
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftCyto.stainingDone ?? ''}
                      onChange={(e) =>
                        setDraftCyto({ ...draftCyto, stainingDone: e.target.value })
                      }
                      placeholder="e.g., MGG, Pap Stain"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Sample Adequacy
                    </label>
                    <select
                      disabled={isReadOnly}
                      value={draftCyto.adequacy ?? 'Satisfactory for evaluation'}
                      onChange={(e) => setDraftCyto({ ...draftCyto, adequacy: e.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <option value="Satisfactory for evaluation">Satisfactory for evaluation</option>
                      <option value="Limited by low cellularity">Limited by low cellularity</option>
                      <option value="Unsatisfactory / Hemorrhagic">Unsatisfactory / Hemorrhagic</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-2">
                    Routine &amp; Special Stains
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {SPECIAL_STAIN_OPTIONS.slice(0, 8).map((stain) => {
                      const checked = (draftWorkflow.stainsOrdered ?? []).includes(stain);
                      return (
                        <button
                          key={stain}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => toggleStainOption(stain)}
                          className={`rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${
                            checked
                              ? 'border-amber-500 bg-amber-50 text-amber-900 font-semibold'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {checked ? '✓ ' : ''}
                          {stain}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={Boolean(
                        draftWorkflow.specialStainRequired || draftCyto.specialStainRequired,
                      )}
                      onChange={(e) => {
                        setDraftWorkflow({
                          ...draftWorkflow,
                          specialStainRequired: e.target.checked,
                        });
                        setDraftCyto({ ...draftCyto, specialStainRequired: e.target.checked });
                      }}
                      className="accent-teal-700"
                    />
                    <span>Special Stain Required (if applicable)</span>
                  </label>
                  {(draftWorkflow.specialStainRequired || draftCyto.specialStainRequired) && (
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={
                        draftWorkflow.specialStainInstructions ??
                        draftCyto.specialStainDetails ??
                        ''
                      }
                      onChange={(e) => {
                        setDraftWorkflow({
                          ...draftWorkflow,
                          specialStainInstructions: e.target.value,
                        });
                        setDraftCyto({ ...draftCyto, specialStainDetails: e.target.value });
                      }}
                      placeholder="e.g., Perform Z-N stain for AFB / PAS / GMS on extra air-dried smear"
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs"
                    />
                  )}
                </div>

                {!isReadOnly && (
                  <div className="pt-2 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('staining')}
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                    >
                      Save Staining Stage
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleQuickStage('reporting')}
                      className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Proceed to Reporting →
                    </button>
                  </div>
                )}
              </div>
            )}

            {cytoSection === 'reporting' && (
              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Gross / Aspirate Description
                  </label>
                  <input
                    type="text"
                    disabled={isReadOnly}
                    value={draftCyto.grossAspirateDesc ?? ''}
                    onChange={(e) =>
                      setDraftCyto({ ...draftCyto, grossAspirateDesc: e.target.value })
                    }
                    placeholder="e.g., Blood-mixed particulate aspirate / 2 mL straw-colored fluid"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    Microscopic Cytomorphology
                  </label>
                  <textarea
                    rows={6}
                    disabled={isReadOnly}
                    value={draftCyto.microscopicExam ?? ''}
                    onChange={(e) =>
                      setDraftCyto({ ...draftCyto, microscopicExam: e.target.value })
                    }
                    placeholder="Smears are cellular showing..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-900">
                    Cytopathology Impression
                  </label>
                  <textarea
                    rows={3}
                    disabled={isReadOnly}
                    value={draftCyto.impression ?? ''}
                    onChange={(e) => setDraftCyto({ ...draftCyto, impression: e.target.value })}
                    placeholder="e.g., Features suggestive of reactive lymphoid hyperplasia..."
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Advice / Follow-up
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftCyto.advice ?? ''}
                      onChange={(e) => setDraftCyto({ ...draftCyto, advice: e.target.value })}
                      placeholder="e.g., Clinical correlation / repeat biopsy if persists"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Typed By
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={draftCyto.typedBy ?? ''}
                      onChange={(e) => setDraftCyto({ ...draftCyto, typedBy: e.target.value })}
                      placeholder="Operator Name"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* CLINICAL PATHOLOGY — URINE ROUTINE MICROSCOPY */}
        {activeCategory === 'clinical_pathology' && (
          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Urine Routine Microscopy — Clinical Pathology
                </h2>
                <p className="text-[11px] text-slate-500">
                  Structured PGICH 4-section urine examination · TAT SLA: 12 hrs
                </p>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftUrine((prev) => ({
                      ...prev,
                      testName: prev.testName || 'Urine Routine Microscopy',
                      ...URINE_NORMAL_PRESET,
                    }));
                    onToast('Loaded normal Urine Routine Microscopy defaults.', 'info');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Fill Normal Defaults</span>
                </button>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Test Name</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftUrine.testName ?? 'Urine Routine Microscopy'}
                  onChange={(e) => setDraftUrine({ ...draftUrine, testName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Lab Ref. No.</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftUrine.labRefNo ?? ''}
                  onChange={(e) => setDraftUrine({ ...draftUrine, labRefNo: e.target.value })}
                  placeholder="e.g., 5"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Technician</label>
                <input
                  type="text"
                  disabled={isReadOnly}
                  value={draftUrine.technicianName ?? ''}
                  onChange={(e) =>
                    setDraftUrine({ ...draftUrine, technicianName: e.target.value })
                  }
                  placeholder="e.g., Mayank"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {(
                [
                  {
                    heading: 'PHYSICAL EXAMINATION',
                    fields: [
                      { key: 'volume', label: 'Volume', placeholder: 'e.g., 15 mL' },
                      { key: 'color', label: 'Color', placeholder: 'e.g., P. yellow' },
                      { key: 'specificGravity', label: 'Specific gravity', placeholder: 'e.g., 1.015' },
                      { key: 'transparency', label: 'Transparency', placeholder: 'e.g., Clear' },
                      { key: 'deposit', label: 'Deposit', placeholder: 'e.g., Nil' },
                    ],
                  },
                  {
                    heading: 'CHEMICAL EXAMINATION',
                    fields: [
                      { key: 'reactionPh', label: 'Reaction / PH', placeholder: 'e.g., Acidic (6.0)' },
                      { key: 'protein', label: 'Protein', placeholder: 'e.g., Nil' },
                      { key: 'sugarReducing', label: 'Sugar (Reducing substance)', placeholder: 'e.g., Nil' },
                      { key: 'glucose', label: 'Glucose', placeholder: 'e.g., Nil' },
                    ],
                  },
                  {
                    heading: 'MICROSCOPIC EXAMINATION',
                    fields: [
                      { key: 'pusCells', label: 'Pus Cells', placeholder: 'e.g., 1-2/hpf' },
                      { key: 'epithelialCells', label: 'Epithelial cells', placeholder: 'e.g., 0-1/hpf' },
                      { key: 'rbcs', label: 'R.B.C.s', placeholder: 'e.g., 0-1/hpf' },
                      { key: 'casts', label: 'Casts', placeholder: 'e.g., Nil' },
                      { key: 'crystals', label: 'Crystals', placeholder: 'e.g., Ca-Oxalate (+)' },
                      { key: 'others', label: 'Others', placeholder: 'e.g., Nil' },
                    ],
                  },
                  {
                    heading: 'SPECIAL TESTS FOR URINE',
                    fields: [
                      { key: 'ketoneBodies', label: 'Ketone Bodies', placeholder: 'Negative / —' },
                      { key: 'urobilinogen', label: 'Urobilinogen', placeholder: 'Normal / —' },
                      { key: 'bileSalts', label: 'Bile Salts', placeholder: 'Negative / —' },
                      { key: 'bilePigments', label: 'Bile-Pigments', placeholder: 'Negative / —' },
                      { key: 'benceJonesProtein', label: "Bence Jones Protein's", placeholder: 'Not Indicated / —' },
                    ],
                  },
                ] as const
              ).map((group) => (
                <div key={group.heading} className="p-5">
                  <h3 className="text-[11px] font-bold tracking-wider text-slate-700 mb-3">
                    {group.heading}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {group.fields.map((f) => (
                      <div key={f.key}>
                        <label className="block text-[11px] font-medium text-slate-600">
                          {f.label}
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={(draftUrine[f.key] ?? '') as string}
                          onChange={(e) =>
                            setDraftUrine({ ...draftUrine, [f.key]: e.target.value })
                          }
                          placeholder={f.placeholder}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none disabled:bg-slate-50"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 pb-5">
              <label className="block text-[11px] font-semibold text-slate-700">Remarks</label>
              <input
                type="text"
                disabled={isReadOnly}
                value={draftUrine.remarks ?? ''}
                onChange={(e) => setDraftUrine({ ...draftUrine, remarks: e.target.value })}
                placeholder="Optional remarks..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </section>
        )}

        {/* Action Footer */}
        <section className="rounded-2xl border border-slate-200/90 bg-slate-50 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 space-y-1">
            {activeOrder.status === 'verified' ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {isHisto && secondSigned
                  ? `Verified 2/2 by ${activeOrder.verifiedByName} & ${activeOrder.secondVerifiedByName}`
                  : `Verified by ${activeOrder.verifiedByName} (${activeOrder.verifiedByRegNo})`}
              </span>
            ) : isReadOnly ? (
              <span className="text-slate-500">
                Signed in as Technician · Result entry &amp; sign-off restricted to Residents &amp; Consultants.
              </span>
            ) : isHisto && !isConsultant ? (
              <span className="text-amber-800 font-medium">
                {firstSigned
                  ? `1/2 signed by ${activeOrder.verifiedByName} · Only Consultants can complete Histopathology sign-off (2/2).`
                  : 'Histopathology requires 2 Consultant Pathologist sign-offs to release. You can save drafts and submit for sign-off.'}
              </span>
            ) : isHisto && firstSigned ? (
              <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
                <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                {isSameAsFirstSigner
                  ? `Signed 1/2 by you (${activeOrder.verifiedByName}). A second different Consultant must complete 2/2.`
                  : `Signed 1/2 by ${activeOrder.verifiedByName} (${activeOrder.verifiedByRegNo}) · Ready for 2nd Consultant (${staffProfile.displayName}).`}
              </span>
            ) : isHisto ? (
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                Consultant Pathologist ({staffProfile.displayName}) · 0/2 sign-offs recorded.
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit for Sign-Off</span>
              </button>
            )}

            {canVerify && activeOrder.status !== 'verified' && (
              <button
                type="button"
                disabled={saving || isSameAsFirstSigner}
                onClick={handleVerify}
                title={
                  isSameAsFirstSigner
                    ? 'A second different Consultant must complete the 2nd sign-off'
                    : undefined
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isHisto && !firstSigned
                    ? 'Verify (1/2)'
                    : 'Verify & Release Report'}
                </span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

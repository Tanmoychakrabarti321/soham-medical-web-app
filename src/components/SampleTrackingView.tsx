import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  FileText,
  FlaskConical,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { computeTatMetrics, ORDER_STATUS_META } from '../lib/tatEngine';
import { formatAgeDisplay } from '../lib/hematologyEngine';
import { updateOrderLifecycleStatus } from '../lib/lisService';
import {
  getOrderServiceCategory,
  hasFullAccessRole,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  type LabOrder,
  type OrderPriority,
  type OrderStatus,
  type ServiceCategory,
  type StaffProfile,
} from '../types/lis';

interface SampleTrackingViewProps {
  orders: LabOrder[];
  selectedService: 'ALL' | ServiceCategory;
  onChangeService: (service: 'ALL' | ServiceCategory) => void;
  nowMs: number;
  staffProfile: StaffProfile;
  loading: boolean;
  onOpenNewOrder: () => void;
  onOpenWorkbench: (order: LabOrder) => void;
  onOpenBarcode: (order: LabOrder) => void;
  onOpenReport: (order: LabOrder) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const STATUS_TABS: { key: 'ALL' | OrderStatus; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'registered', label: 'Registered' },
  { key: 'collected', label: 'Collected' },
  { key: 'received', label: 'Received' },
  { key: 'grossing', label: 'Grossing' },
  { key: 'staining', label: 'Staining / IHC' },
  { key: 'in_analysis', label: 'In Analysis' },
  { key: 'reporting', label: 'Reporting' },
  { key: 'pending_verification', label: 'Sign-Off' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
];

const REJECTION_PRESETS = [
  'Sample clotted in EDTA vacutainer',
  'Gross hemolysis observed after centrifugation',
  'Quantity Not Sufficient (QNS) / Underfilled Citrate tube',
  'Mislabeled or unlabeled specimen container',
  'Unfixed / leaking Formalin biopsy container',
  'Delayed transport (>6h at ambient temperature)',
];

const TUBE_COLOR_MAP: Record<string, { label: string; dot: string }> = {
  EDTA: { label: 'EDTA', dot: 'bg-violet-600' },
  Citrate: { label: 'Citrate', dot: 'bg-sky-500' },
  ESR: { label: 'ESR', dot: 'bg-slate-800' },
  BM_Aspirate: { label: 'BM Aspirate', dot: 'bg-rose-600' },
  BM_Biopsy: { label: 'BM Biopsy', dot: 'bg-indigo-700' },
  Formalin: { label: 'Formalin', dot: 'bg-indigo-600' },
  Cyto_Smear: { label: 'Cyto Smear', dot: 'bg-amber-600' },
  Urine: { label: 'Urine', dot: 'bg-emerald-600' },
};

export function SampleTrackingView({
  orders,
  selectedService,
  onChangeService,
  nowMs,
  staffProfile,
  loading,
  onOpenNewOrder,
  onOpenWorkbench,
  onOpenBarcode,
  onOpenReport,
  onToast,
}: SampleTrackingViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | OrderPriority>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LabOrder | null>(null);
  const [rejectReason, setRejectReason] = useState(REJECTION_PRESETS[0]);
  const isFullAccess = hasFullAccessRole(staffProfile.role);

  const serviceScoped = useMemo(
    () =>
      selectedService === 'ALL'
        ? orders
        : orders.filter((o) => getOrderServiceCategory(o) === selectedService),
    [orders, selectedService],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return serviceScoped.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (priorityFilter !== 'ALL' && o.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        o.accessionId.toLowerCase().includes(q) ||
        o.patientSnapshot.uhid.toLowerCase().includes(q) ||
        o.patientSnapshot.fullName.toLowerCase().includes(q) ||
        o.patientSnapshot.ward.toLowerCase().includes(q)
      );
    });
  }, [serviceScoped, statusFilter, priorityFilter, search]);

  const handleAdvance = async (
    order: LabOrder,
    nextStatus: 'collected' | 'received' | 'in_analysis',
  ) => {
    setBusyId(order.id);
    try {
      await updateOrderLifecycleStatus(staffProfile, order, nextStatus);
      onToast(
        `${order.accessionId} moved to ${ORDER_STATUS_META[nextStatus].label}.`,
        'success',
      );
    } catch {
      onToast('Failed to update sample stage.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    try {
      await updateOrderLifecycleStatus(staffProfile, rejectTarget, 'rejected', rejectReason);
      onToast(`${rejectTarget.accessionId} marked rejected.`, 'info');
      setRejectTarget(null);
    } catch {
      onToast('Unable to reject sample.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sample Collection
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Register samples, print barcode labels, mark collected, and receive in the lab.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewOrder}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Sample</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onChangeService('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedService === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            All Services <span className="font-mono text-[11px] opacity-80 tabular-nums">({orders.length})</span>
          </button>
          {SERVICE_CATEGORY_LIST.map((cat) => {
            const meta = SERVICE_META[cat];
            const active = selectedService === cat;
            const count = orders.filter((o) => getOrderServiceCategory(o) === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onChangeService(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? `${meta.accentBg} border ${meta.accentBorder} ${meta.accentText}`
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {meta.shortLabel} <span className="font-mono text-[11px] opacity-75 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === 'ALL'
                ? serviceScoped.length
                : serviceScoped.filter((o) => o.status === tab.key).length;
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white font-semibold'
                    : 'bg-slate-50 border border-slate-200/80 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}{' '}
                <span className="font-mono text-[11px] opacity-80 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Scan barcode or search patient name, UHID, ward..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 shrink-0">
            {(['ALL', 'stat', 'routine'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  priorityFilter === p
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p === 'ALL' ? 'All' : p === 'stat' ? 'STAT' : 'Routine'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Worklist Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-x-auto">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No samples found
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust filters or click New Sample to collect a specimen.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3 pl-5 pr-3">Sample ID</th>
                <th className="py-3 px-3">Patient &amp; Ward</th>
                <th className="py-3 px-3">Tubes &amp; Tests</th>
                <th className="py-3 px-3">Stage</th>
                <th className="py-3 px-3">Turnaround</th>
                <th className="py-3 pl-3 pr-5 text-right">Next Step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.map((order) => {
                const meta = ORDER_STATUS_META[order.status];
                const tat = computeTatMetrics(order, nowMs);
                const isBusy = busyId === order.id;

                return (
                  <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pl-5 pr-3 align-top">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {order.accessionId}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                        <span
                          className={`font-medium ${SERVICE_META[getOrderServiceCategory(order)].accentText}`}
                        >
                          {SERVICE_META[getOrderServiceCategory(order)].code}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={
                            order.priority === 'stat'
                              ? 'font-semibold text-rose-700'
                              : 'text-slate-500'
                          }
                        >
                          {order.priority.toUpperCase()}
                        </span>
                        {order.criticalAlert.hasCritical && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-rose-700">
                              <AlertTriangle className="w-3 h-3" />
                              Critical
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <div className="font-semibold text-slate-900">
                        {order.patientSnapshot.fullName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        <span className="font-mono tabular-nums">
                          {order.patientSnapshot.uhid}
                        </span>
                        {' · '}
                        {formatAgeDisplay(
                          order.patientSnapshot.ageValue,
                          order.patientSnapshot.ageUnit,
                        )}
                        /{order.patientSnapshot.sex[0]} · {order.patientSnapshot.ward}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <div className="flex items-center gap-2 text-[11px] text-slate-700">
                        {order.specimenTypes.map((st) => (
                          <span key={st} className="inline-flex items-center gap-1">
                            <span
                              className={`inline-block w-2 h-2 rounded-full ${TUBE_COLOR_MAP[st]?.dot ?? 'bg-slate-400'}`}
                            />
                            {TUBE_COLOR_MAP[st]?.label ?? st}
                          </span>
                        ))}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {order.requestedPanels.map((p) => p.toUpperCase()).join(' · ')}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <div className={`font-medium whitespace-nowrap ${meta.textClass}`}>
                        {meta.glyph} {meta.label}
                      </div>
                      {order.status === 'rejected' && order.rejectionReason && (
                        <div className="mt-0.5 text-[11px] text-rose-700 max-w-xs truncate">
                          {order.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 align-top">
                      <div
                        className={`font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${
                          tat.state === 'overdue'
                            ? 'text-rose-700'
                            : tat.state === 'due_soon'
                              ? 'text-amber-700'
                              : tat.state === 'completed'
                                ? 'text-emerald-700'
                                : 'text-slate-700'
                        }`}
                      >
                        {tat.label}
                      </div>
                      {order.status !== 'rejected' && (
                        <div className="mt-1.5 h-1.5 w-24 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              tat.state === 'overdue'
                                ? 'bg-rose-600'
                                : tat.state === 'due_soon'
                                  ? 'bg-amber-500'
                                  : tat.state === 'completed'
                                    ? 'bg-emerald-600'
                                    : 'bg-teal-600'
                            }`}
                            style={{ width: `${tat.percentUsed}%` }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenBarcode(order)}
                          title="Barcode Tube Labels"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                        </button>

                        {order.status === 'registered' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAdvance(order, 'collected')}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            Mark Collected
                          </button>
                        )}
                        {order.status === 'collected' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAdvance(order, 'received')}
                            className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                          >
                            Receive in Lab
                          </button>
                        )}
                        {isFullAccess &&
                          order.status === 'received' &&
                          getOrderServiceCategory(order) === 'hematology' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdvance(order, 'in_analysis')}
                              className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 cursor-pointer"
                            >
                              Start Analysis
                            </button>
                          )}
                        {isFullAccess &&
                          (order.status === 'in_analysis' ||
                            order.status === 'grossing' ||
                            order.status === 'staining' ||
                            order.status === 'reporting' ||
                            order.status === 'pending_verification' ||
                            order.status === 'received') && (
                            <button
                              type="button"
                              onClick={() => onOpenWorkbench(order)}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 cursor-pointer"
                            >
                              <FlaskConical className="w-3 h-3" />
                              <span>
                                {order.status === 'pending_verification'
                                  ? 'Sign Off'
                                  : order.status === 'grossing'
                                    ? 'Open Grossing'
                                    : order.status === 'staining'
                                      ? 'Open Staining'
                                      : order.status === 'reporting'
                                        ? 'Open Reporting'
                                        : 'Enter Results'}
                              </span>
                            </button>
                          )}
                        {!isFullAccess &&
                          (order.status === 'received' ||
                            order.status === 'grossing' ||
                            order.status === 'staining' ||
                            order.status === 'in_analysis' ||
                            order.status === 'reporting' ||
                            order.status === 'pending_verification') && (
                            <span className="text-[11px] text-slate-400 px-2">
                              In Lab Processing
                            </span>
                          )}
                        {order.status === 'verified' && (
                          <button
                            type="button"
                            onClick={() => onOpenReport(order)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Print Report</span>
                          </button>
                        )}
                        {(isFullAccess
                          ? order.status !== 'verified' && order.status !== 'rejected'
                          : order.status === 'registered' || order.status === 'collected') && (
                          <button
                            type="button"
                            title="Reject Sample"
                            onClick={() => {
                              setRejectTarget(order);
                              setRejectReason(REJECTION_PRESETS[0]);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Rejection Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Reject Sample — {rejectTarget.accessionId}
              </h2>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                Select a reason for rejecting{' '}
                <span className="font-semibold text-slate-900">
                  {rejectTarget.patientSnapshot.fullName}
                </span>
                &apos;s sample.
              </p>
              <div className="space-y-1.5">
                {REJECTION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRejectReason(preset)}
                    className={`w-full rounded-xl text-left px-3.5 py-2 text-xs border transition-colors cursor-pointer ${
                      rejectReason === preset
                        ? 'border-rose-300 bg-rose-50 text-rose-900 font-semibold'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReject}
                  className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

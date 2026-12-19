import {
  getOrderServiceCategory,
  type LabOrder,
  type OrderStatus,
  type ServiceCategory,
} from '../types/lis';

export const SERVICE_TAT_MINUTES = {
  hematology_stat: 60,        // 1 hr emergency STAT CBC/PBS/Coag
  hematology_routine: 24 * 60, // 24 hours
  bone_marrow_biopsy: 14 * 24 * 60, // 14 days
  histopathology: 14 * 24 * 60,     // 14 days
  cytopathology: 72 * 60,           // 72 hours
  clinical_pathology: 12 * 60,      // 12 hours
} as const;

export type TatState = 'on_track' | 'due_soon' | 'overdue' | 'completed' | 'rejected';

export interface TatMetrics {
  elapsedMinutes: number;
  slaMinutes: number;
  remainingMinutes: number;
  percentUsed: number;
  state: TatState;
  label: string;
  slaText: string;
}

export function computeOrderSlaMinutes(
  order: Pick<LabOrder, 'serviceCategory' | 'requestedPanels' | 'priority'>,
): number {
  const cat = getOrderServiceCategory(order);
  const isBmb = order.requestedPanels?.includes('bmb');
  if (isBmb) return SERVICE_TAT_MINUTES.bone_marrow_biopsy;
  if (cat === 'histopathology') return SERVICE_TAT_MINUTES.histopathology;
  if (cat === 'cytopathology') return SERVICE_TAT_MINUTES.cytopathology;
  if (cat === 'clinical_pathology') return SERVICE_TAT_MINUTES.clinical_pathology;
  if (order.priority === 'stat') return SERVICE_TAT_MINUTES.hematology_stat;
  return SERVICE_TAT_MINUTES.hematology_routine;
}

export function getSlaLabel(
  serviceCategory: ServiceCategory,
  requestedPanels: string[],
  priority: 'routine' | 'stat',
): string {
  if (requestedPanels.includes('bmb')) return '14 days';
  if (serviceCategory === 'histopathology') return '14 days';
  if (serviceCategory === 'cytopathology') return '72 hrs';
  if (serviceCategory === 'clinical_pathology') return '12 hrs';
  return priority === 'stat' ? '1 hr STAT' : '24 hrs';
}

export function getTimestampMs(
  ts: { toMillis?: () => number; seconds?: number } | null | undefined,
): number | null {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return null;
}

export function computeTatMetrics(order: LabOrder, nowMs: number): TatMetrics {
  const slaMinutes = computeOrderSlaMinutes(order);
  const slaText = formatDuration(slaMinutes);
  const startMs = getTimestampMs(order.collectedAt) ?? getTimestampMs(order.orderedAt) ?? nowMs;

  if (order.status === 'rejected') {
    return {
      elapsedMinutes: 0,
      slaMinutes,
      remainingMinutes: 0,
      percentUsed: 0,
      state: 'rejected',
      label: 'Rejected',
      slaText,
    };
  }

  if (order.status === 'verified') {
    const endMs = getTimestampMs(order.verifiedAt) ?? getTimestampMs(order.updatedAt) ?? nowMs;
    const elapsedMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    return {
      elapsedMinutes,
      slaMinutes,
      remainingMinutes: slaMinutes - elapsedMinutes,
      percentUsed: Math.min(100, Math.round((elapsedMinutes / slaMinutes) * 100)),
      state: 'completed',
      label: `Done in ${formatDuration(elapsedMinutes)}`,
      slaText,
    };
  }

  const elapsedMinutes = Math.max(0, Math.round((nowMs - startMs) / 60000));
  const remainingMinutes = slaMinutes - elapsedMinutes;
  const percentUsed = Math.min(100, Math.round((elapsedMinutes / slaMinutes) * 100));

  if (remainingMinutes < 0) {
    return {
      elapsedMinutes,
      slaMinutes,
      remainingMinutes,
      percentUsed: 100,
      state: 'overdue',
      label: `Overdue +${formatDuration(Math.abs(remainingMinutes))}`,
      slaText,
    };
  }

  if (percentUsed >= 75) {
    return {
      elapsedMinutes,
      slaMinutes,
      remainingMinutes,
      percentUsed,
      state: 'due_soon',
      label: `${formatDuration(remainingMinutes)} left`,
      slaText,
    };
  }

  return {
    elapsedMinutes,
    slaMinutes,
    remainingMinutes,
    percentUsed,
    state: 'on_track',
    label: `${formatDuration(elapsedMinutes)} / ${slaText}`,
    slaText,
  };
}

export function formatDuration(mins: number): string {
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  const d = Math.floor(mins / 1440);
  const remH = Math.floor((mins % 1440) / 60);
  return remH === 0 ? `${d}d` : `${d}d ${remH}h`;
}

export function formatMinutes(mins: number): string {
  return formatDuration(mins);
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; stepIndex: number; textClass: string; glyph: string }
> = {
  registered: { label: 'Registered', stepIndex: 0, textClass: 'text-slate-600', glyph: '○' },
  collected: { label: 'Collected', stepIndex: 1, textClass: 'text-teal-700', glyph: '◔' },
  received: { label: 'Received in Lab', stepIndex: 2, textClass: 'text-teal-700', glyph: '◑' },
  grossing: { label: 'Grossing', stepIndex: 3, textClass: 'text-indigo-700', glyph: '◈' },
  staining: { label: 'Staining / IHC', stepIndex: 4, textClass: 'text-violet-700', glyph: '◆' },
  in_analysis: { label: 'In Analysis', stepIndex: 3, textClass: 'text-amber-700', glyph: '◕' },
  reporting: { label: 'Reporting', stepIndex: 5, textClass: 'text-amber-700', glyph: '✎' },
  pending_verification: { label: 'Pending Sign-Off', stepIndex: 6, textClass: 'text-amber-700', glyph: '▲' },
  verified: { label: 'Verified & Released', stepIndex: 7, textClass: 'text-emerald-700', glyph: '●' },
  rejected: { label: 'Rejected', stepIndex: -1, textClass: 'text-rose-700', glyph: '✖' },
};

export interface WorkflowStageDef {
  key: string;
  label: string;
  shortLabel: string;
  statuses: OrderStatus[];
}

export function getServiceWorkflowStages(category: ServiceCategory): WorkflowStageDef[] {
  switch (category) {
    case 'histopathology':
      return [
        { key: 'collection', label: 'Specimen Collection', shortLabel: 'Collection', statuses: ['registered', 'collected', 'received'] },
        { key: 'grossing', label: 'Grossing', shortLabel: 'Grossing', statuses: ['grossing'] },
        { key: 'staining', label: 'Staining / IHC', shortLabel: 'Staining', statuses: ['staining'] },
        { key: 'reporting', label: 'Reporting', shortLabel: 'Reporting', statuses: ['in_analysis', 'reporting', 'pending_verification'] },
        { key: 'dispatch', label: 'Report Dispatch', shortLabel: 'Dispatch', statuses: ['verified'] },
      ];
    case 'cytopathology':
      return [
        { key: 'collection', label: 'Sample Collection', shortLabel: 'Collection', statuses: ['registered', 'collected', 'received'] },
        { key: 'staining', label: 'Staining / Special', shortLabel: 'Staining', statuses: ['staining'] },
        { key: 'reporting', label: 'Reporting', shortLabel: 'Reporting', statuses: ['in_analysis', 'reporting', 'pending_verification'] },
        { key: 'dispatch', label: 'Report Dispatch', shortLabel: 'Dispatch', statuses: ['verified'] },
      ];
    case 'clinical_pathology':
      return [
        { key: 'collection', label: 'Sample Collection', shortLabel: 'Collection', statuses: ['registered', 'collected', 'received'] },
        { key: 'reporting', label: 'Reporting', shortLabel: 'Reporting', statuses: ['in_analysis', 'reporting', 'pending_verification'] },
        { key: 'dispatch', label: 'Report Dispatch', shortLabel: 'Dispatch', statuses: ['verified'] },
      ];
    default:
      return [
        { key: 'collection', label: 'Sample Collection', shortLabel: 'Collection', statuses: ['registered', 'collected', 'received'] },
        { key: 'lab_entry', label: 'Lab Entry', shortLabel: 'Lab Entry', statuses: ['in_analysis', 'grossing', 'staining', 'reporting'] },
        { key: 'signoff', label: 'Doctor Sign-Off', shortLabel: 'Sign-Off', statuses: ['pending_verification'] },
        { key: 'dispatch', label: 'Report Dispatch', shortLabel: 'Dispatch', statuses: ['verified'] },
      ];
  }
}

export function formatDateTime(ts: { toDate?: () => Date; seconds?: number } | null | undefined): string {
  if (!ts) return '—';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : typeof ts.seconds === 'number' ? new Date(ts.seconds * 1000) : null;
  if (!date) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateOnly(ts: { toDate?: () => Date; seconds?: number } | null | undefined): string {
  if (!ts) return '—';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : typeof ts.seconds === 'number' ? new Date(ts.seconds * 1000) : null;
  if (!date) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

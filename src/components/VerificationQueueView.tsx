import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { formatAgeDisplay, scanOrderFlags } from '../lib/hematologyEngine';
import { computeTatMetrics } from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  hasFirstVerification,
  hasFullAccessRole,
  isConsultantRole,
  requiresDualConsultantSignOff,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  type LabOrder,
  type ServiceCategory,
  type StaffProfile,
} from '../types/lis';

interface VerificationQueueViewProps {
  orders: LabOrder[];
  selectedService: 'ALL' | ServiceCategory;
  onChangeService: (service: 'ALL' | ServiceCategory) => void;
  nowMs: number;
  staffProfile: StaffProfile;
  onReviewOrder: (order: LabOrder) => void;
}

function getClinicalPreview(order: LabOrder): { label: string; text: string } | null {
  if (order.results.histo?.impression) {
    const ihcSuffix = order.results.histo.ihcRefNo
      ? ` (IHC Ref: ${order.results.histo.ihcRefNo})`
      : '';
    return { label: 'Histopath Impression', text: `${order.results.histo.impression}${ihcSuffix}` };
  }
  if (order.results.cyto?.impression) {
    return { label: 'Cytology Impression', text: order.results.cyto.impression };
  }
  if (order.results.bmb?.impression) {
    return { label: 'BM Biopsy Impression', text: order.results.bmb.impression };
  }
  if (order.results.bma?.impression) {
    return { label: 'BM Aspirate Impression', text: order.results.bma.impression };
  }
  if (order.results.pbs?.impression) {
    return { label: 'Smear Impression', text: order.results.pbs.impression };
  }
  if (order.results.urine) {
    const u = order.results.urine;
    return {
      label: 'Urine RM',
      text: `Colour: ${u.color || '—'} · Protein: ${u.protein || '—'} · Pus: ${u.pusCells || '—'} · RBC: ${u.rbcs || '—'}`,
    };
  }
  return null;
}

export function VerificationQueueView({
  orders,
  selectedService,
  onChangeService,
  nowMs,
  staffProfile,
  onReviewOrder,
}: VerificationQueueViewProps) {
  const canVerify = hasFullAccessRole(staffProfile.role);
  const isConsultant = isConsultantRole(staffProfile.role);

  const allPending = useMemo(
    () => orders.filter((o) => o.status === 'pending_verification'),
    [orders],
  );

  const pendingOrders = useMemo(() => {
    const scoped =
      selectedService === 'ALL'
        ? allPending
        : allPending.filter((o) => getOrderServiceCategory(o) === selectedService);

    return scoped
      .map((order) => ({
        order,
        tat: computeTatMetrics(order, nowMs),
        scan: scanOrderFlags(order.results, order.patientSnapshot.ageGroup),
        preview: getClinicalPreview(order),
        serviceMeta: SERVICE_META[getOrderServiceCategory(order)],
      }))
      .sort((a, b) => {
        const score = (x: typeof a) =>
          (x.scan.hasCritical ? 1000 : 0) +
          (x.order.priority === 'stat' ? 300 : 0) +
          x.tat.percentUsed;
        return score(b) - score(a);
      });
  }, [allPending, selectedService, nowMs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Doctor Sign-Off
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {pendingOrders.length} completed sample(s) ready for review and digital verification.
          </p>
        </div>
        <div className="text-xs text-slate-600">
          {canVerify ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
              {isConsultant
                ? `Consultant Authority Active · ${staffProfile.displayName} (Includes Histopathology 2× Sign-Off)`
                : `Resident Authority Active · ${staffProfile.displayName} (Histopathology requires 2× Consultant Sign-Off)`}
            </span>
          ) : (
            <span className="text-amber-700 font-medium">
              Read-Only Queue · Resident or Consultant role required
            </span>
          )}
        </div>
      </div>

      {/* 4-Service Filter Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => onChangeService('ALL')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedService === 'ALL'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
          }`}
        >
          All Services <span className="font-mono text-[11px] opacity-80 tabular-nums">({allPending.length})</span>
        </button>
        {SERVICE_CATEGORY_LIST.map((cat) => {
          const meta = SERVICE_META[cat];
          const active = selectedService === cat;
          const count = allPending.filter((o) => getOrderServiceCategory(o) === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onChangeService(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? `${meta.accentBg} border ${meta.accentBorder} ${meta.accentText}`
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {meta.shortLabel} <span className="font-mono text-[11px] opacity-75 tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {pendingOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white px-6 py-16 text-center">
          <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            All submitted reports in this view are signed off
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Completed results from Hematology, Histopathology, Cytopathology, and Clinical Pathology appear here.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/90 bg-white divide-y divide-slate-100 overflow-hidden">
          {pendingOrders.map(({ order, tat, scan, preview, serviceMeta }) => {
            const isHisto = requiresDualConsultantSignOff(order);
            const firstSigned = hasFirstVerification(order);
            const canSignThisOrder = isHisto ? isConsultant : canVerify;
            return (
            <div
              key={order.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {order.accessionId}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className={`font-semibold ${serviceMeta.accentText}`}>
                    {serviceMeta.label}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span
                    className={
                      order.priority === 'stat'
                        ? 'font-semibold text-rose-700'
                        : 'text-slate-600'
                    }
                  >
                    {order.priority.toUpperCase()} ({tat.label})
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono text-slate-600">
                    {order.requestedPanels.map((p) => p.toUpperCase()).join(' / ')}
                  </span>
                  {isHisto && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-indigo-700">
                        {firstSigned
                          ? `1/2 Consultant Signed (${order.verifiedByName})`
                          : '0/2 Consultant Sign-Offs'}
                      </span>
                    </>
                  )}
                  {scan.hasCritical && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        CRITICAL VALUE
                      </span>
                    </>
                  )}
                </div>

                <p className="text-sm font-semibold text-slate-900">
                  {order.patientSnapshot.fullName}{' '}
                  <span className="font-normal text-xs text-slate-500">
                    ({order.patientSnapshot.uhid} ·{' '}
                    {formatAgeDisplay(
                      order.patientSnapshot.ageValue,
                      order.patientSnapshot.ageUnit,
                    )}
                    /{order.patientSnapshot.sex} · {order.patientSnapshot.ward})
                  </span>
                </p>

                {scan.hasCritical && (
                  <p className="font-mono text-xs text-rose-700">
                    {scan.criticalItems.join(' · ')}
                    {order.criticalAlert.notifiedTo
                      ? ` — Notified: ${order.criticalAlert.notifiedTo}`
                      : ' — Call-back not yet documented'}
                  </p>
                )}

                {preview && (
                  <p className="text-xs text-slate-600 line-clamp-2">
                    <span className="font-medium text-slate-800">{preview.label}:</span>{' '}
                    {preview.text}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right font-mono text-[11px] text-slate-500 tabular-nums">
                  {scan.abnormalCount > 0 ? `${scan.abnormalCount} flagged` : isHisto ? (firstSigned ? '1/2' : '0/2') : 'Ready'}
                </div>
                <button
                  type="button"
                  onClick={() => onReviewOrder(order)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    canSignThisOrder
                      ? 'bg-teal-700 text-white hover:bg-teal-800'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {canSignThisOrder
                    ? 'Review & Sign Off'
                    : isHisto && canVerify
                      ? 'Inspect (Consultant Only)'
                      : 'Inspect Results'}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

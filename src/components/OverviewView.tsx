import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Database,
  Download,
  FileText,
  Printer,
} from 'lucide-react';
import { computeTatMetrics, formatDateTime, ORDER_STATUS_META } from '../lib/tatEngine';
import { formatAgeDisplay } from '../lib/hematologyEngine';
import { exportOrdersToCsv } from '../lib/lisService';
import {
  getOrderServiceCategory,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  STAFF_ROLE_META,
  type AuditLog,
  type LabOrder,
  type ServiceCategory,
  type StaffProfile,
} from '../types/lis';

interface OverviewViewProps {
  orders: LabOrder[];
  auditLogs: AuditLog[];
  selectedService: 'ALL' | ServiceCategory;
  onChangeService: (service: 'ALL' | ServiceCategory) => void;
  nowMs: number;
  staffProfile: StaffProfile;
  loading: boolean;
  seeding: boolean;
  onSeedSampleData: () => void;
  onOpenNewOrder: () => void;
  onOpenWorkbench: (order: LabOrder) => void;
  onOpenReport: (order: LabOrder) => void;
  onOpenBarcode: (order: LabOrder) => void;
  onNavigate: (tab: 'tracking' | 'workbench' | 'verification' | 'reports' | 'patients') => void;
}

export function OverviewView({
  orders,
  auditLogs,
  selectedService,
  onChangeService,
  nowMs,
  loading,
  seeding,
  onSeedSampleData,
  onOpenNewOrder,
  onOpenWorkbench,
  onOpenReport,
  onOpenBarcode,
  onNavigate,
}: OverviewViewProps) {
  const scopedOrders = useMemo(
    () =>
      selectedService === 'ALL'
        ? orders
        : orders.filter((o) => getOrderServiceCategory(o) === selectedService),
    [orders, selectedService],
  );

  const stats = useMemo(() => {
    let collect = 0;
    let inLab = 0;
    let pendingVerify = 0;
    let verified = 0;
    let overdue = 0;
    let criticalActive = 0;

    for (const o of scopedOrders) {
      const tat = computeTatMetrics(o, nowMs);
      if (o.status === 'registered' || o.status === 'collected') collect += 1;
      else if (
        o.status === 'received' ||
        o.status === 'in_analysis' ||
        o.status === 'grossing' ||
        o.status === 'staining' ||
        o.status === 'reporting'
      )
        inLab += 1;
      else if (o.status === 'pending_verification') pendingVerify += 1;
      else if (o.status === 'verified') verified += 1;

      if (o.status !== 'verified' && o.status !== 'rejected') {
        if (tat.state === 'overdue') overdue += 1;
        if (o.criticalAlert.hasCritical) criticalActive += 1;
      }
    }

    return { collect, inLab, pendingVerify, verified, overdue, criticalActive };
  }, [scopedOrders, nowMs]);

  const priorityQueue = useMemo(() => {
    return scopedOrders
      .filter((o) => o.status !== 'verified' && o.status !== 'rejected')
      .map((order) => ({ order, tat: computeTatMetrics(order, nowMs) }))
      .sort((a, b) => {
        const score = (x: typeof a) =>
          (x.order.criticalAlert.hasCritical ? 1000 : 0) +
          (x.tat.state === 'overdue' ? 500 : 0) +
          (x.order.priority === 'stat' ? 200 : 0) +
          x.tat.percentUsed;
        return score(b) - score(a);
      })
      .slice(0, 10);
  }, [scopedOrders, nowMs]);

  const recentVerified = useMemo(
    () => scopedOrders.filter((o) => o.status === 'verified').slice(0, 6),
    [scopedOrders],
  );

  const workflowSteps: {
    step: string;
    title: string;
    subtitle: string;
    count: number;
    tab: 'tracking' | 'workbench' | 'verification' | 'reports';
    accent: string;
  }[] = [
    {
      step: '01',
      title: 'Collect Sample',
      subtitle: 'Register & print tube barcodes',
      count: stats.collect,
      tab: 'tracking',
      accent: 'text-slate-900',
    },
    {
      step: '02',
      title: 'Lab Processing',
      subtitle: 'Analysis, Grossing, Staining & Entry',
      count: stats.inLab,
      tab: 'workbench',
      accent: 'text-teal-800',
    },
    {
      step: '03',
      title: 'Doctor Sign-Off',
      subtitle: 'Review & digitally verify',
      count: stats.pendingVerify,
      tab: 'verification',
      accent: stats.pendingVerify > 0 ? 'text-amber-700' : 'text-slate-900',
    },
    {
      step: '04',
      title: 'A4 Reports',
      subtitle: 'Print report or save as PDF',
      count: stats.verified,
      tab: 'reports',
      accent: 'text-emerald-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Lab Workflow Overview
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Follow each step below to track samples from collection to final A4 reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSeedSampleData}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-teal-700" />
            <span>{seeding ? 'Loading...' : 'Load Sample Cases'}</span>
          </button>
          <button
            type="button"
            onClick={() => exportOrdersToCsv(scopedOrders)}
            disabled={scopedOrders.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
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
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {meta.shortLabel} <span className="font-mono text-[11px] opacity-75 tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {/* 4-Step Easy-to-Understand Lab Workflow Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {workflowSteps.map((s) => (
          <button
            key={s.step}
            type="button"
            onClick={() => onNavigate(s.tab)}
            className="group text-left rounded-2xl border border-slate-200/90 bg-white p-5 hover:border-teal-300 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-teal-700">
                STEP {s.step}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-teal-700 transition-colors" />
            </div>
            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">{s.title}</h2>
              <span className={`font-mono text-2xl font-semibold tabular-nums ${s.accent}`}>
                {loading ? '—' : s.count}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">{s.subtitle}</p>
          </button>
        ))}
      </div>

      {/* Alert Strip Only When Critical / Overdue Samples Exist */}
      {!loading && (stats.overdue > 0 || stats.criticalActive > 0) && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>
              <strong className="font-semibold">Attention needed:</strong>{' '}
              {stats.criticalActive > 0 && `${stats.criticalActive} critical value sample(s)`}
              {stats.criticalActive > 0 && stats.overdue > 0 && ' · '}
              {stats.overdue > 0 && `${stats.overdue} past turnaround target`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('verification')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800 hover:text-rose-950 whitespace-nowrap cursor-pointer"
          >
            <span>Review Priority Queue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split: Active Worklist (8 cols) + Ready Reports & Recent Activity (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Active Samples Queue
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Urgent and critical samples appear at the top
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tracking')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="divide-y divide-slate-100">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="px-5 py-4 flex items-center justify-between animate-pulse">
                  <div className="h-4 w-48 rounded bg-slate-100" />
                  <div className="h-4 w-28 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : priorityQueue.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                No active samples right now
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Start by creating a new lab order or load sample PGICH cases to explore the workflow.
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={onOpenNewOrder}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition-colors cursor-pointer"
                >
                  Create New Order
                </button>
                <button
                  type="button"
                  onClick={onSeedSampleData}
                  disabled={seeding}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {seeding ? 'Loading...' : 'Load Sample Cases'}
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 pl-5 pr-3">Sample ID</th>
                    <th className="py-3 px-3">Patient</th>
                    <th className="py-3 px-3">Tests</th>
                    <th className="py-3 px-3">Stage</th>
                    <th className="py-3 px-3">Turnaround</th>
                    <th className="py-3 pl-3 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {priorityQueue.map(({ order, tat }) => {
                    const statusMeta = ORDER_STATUS_META[order.status];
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
                              {order.priority === 'stat' ? 'STAT' : 'Routine'}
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
                            {formatAgeDisplay(
                              order.patientSnapshot.ageValue,
                              order.patientSnapshot.ageUnit,
                            )}
                            /{order.patientSnapshot.sex[0]} · {order.patientSnapshot.ward}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top font-mono text-[11px] text-slate-700">
                          {order.requestedPanels.map((p) => p.toUpperCase()).join(' / ')}
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <span className={`font-medium whitespace-nowrap ${statusMeta.textClass}`}>
                            {statusMeta.glyph} {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 align-top">
                          <div
                            className={`font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${
                              tat.state === 'overdue'
                                ? 'text-rose-700'
                                : tat.state === 'due_soon'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {tat.label}
                          </div>
                          <div className="mt-1.5 h-1.5 w-24 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                tat.state === 'overdue'
                                  ? 'bg-rose-600'
                                  : tat.state === 'due_soon'
                                    ? 'bg-amber-500'
                                    : 'bg-teal-600'
                              }`}
                              style={{ width: `${tat.percentUsed}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenBarcode(order)}
                              title="Print Tube Labels"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenWorkbench(order)}
                              className="rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100 transition-colors cursor-pointer"
                            >
                              {order.status === 'pending_verification' ? 'Sign Off' : 'Open'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Column: Ready Reports + Recent Activity */}
        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Ready Reports</h2>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                All Reports
              </button>
            </div>
            {recentVerified.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500">
                Signed reports will appear here ready for A4 printing or saving as PDF.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentVerified.map((order) => (
                  <li
                    key={order.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {order.patientSnapshot.fullName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                        <span className="font-mono tabular-nums">{order.accessionId}</span>
                        {' · '}
                        {order.requestedPanels.map((p) => p.toUpperCase()).join('/')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenReport(order)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Print</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900">Recent Activity</h2>
            </div>
            {auditLogs.length === 0 ? (
              <p className="px-5 py-6 text-xs text-slate-500">
                Sample updates and verifications are recorded automatically.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {auditLogs.slice(0, 6).map((log) => (
                  <li key={log.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {log.accessionId}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700">{log.summary}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {log.actorName} · {STAFF_ROLE_META[log.actorRole]?.label ?? log.actorRole}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

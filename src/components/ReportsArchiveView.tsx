import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  QrCode,
  Search,
  XCircle,
} from 'lucide-react';
import { formatAgeDisplay } from '../lib/hematologyEngine';
import { formatDateTime } from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  SERVICE_CATEGORY_LIST,
  SERVICE_META,
  type LabOrder,
  type ServiceCategory,
} from '../types/lis';

interface ReportsArchiveViewProps {
  orders: LabOrder[];
  selectedService: 'ALL' | ServiceCategory;
  onChangeService: (service: 'ALL' | ServiceCategory) => void;
  onOpenReport: (order: LabOrder) => void;
}

export function ReportsArchiveView({
  orders,
  selectedService,
  onChangeService,
  onOpenReport,
}: ReportsArchiveViewProps) {
  const [search, setSearch] = useState('');
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    match: LabOrder | null;
  }>({ checked: false, match: null });

  const allVerifiedOrders = useMemo(
    () => orders.filter((o) => o.status === 'verified'),
    [orders],
  );

  const verifiedOrders = useMemo(
    () =>
      selectedService === 'ALL'
        ? allVerifiedOrders
        : allVerifiedOrders.filter((o) => getOrderServiceCategory(o) === selectedService),
    [allVerifiedOrders, selectedService],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return verifiedOrders.filter((o) => {
      if (!q) return true;
      return (
        o.accessionId.toLowerCase().includes(q) ||
        o.verificationCode.toLowerCase().includes(q) ||
        o.patientSnapshot.uhid.toLowerCase().includes(q) ||
        o.patientSnapshot.fullName.toLowerCase().includes(q) ||
        o.patientSnapshot.ward.toLowerCase().includes(q)
      );
    });
  }, [verifiedOrders, search]);

  const handleVerifyLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = verifyInput.trim().toUpperCase();
    if (!cleaned) return;
    const found =
      orders.find(
        (o) =>
          o.verificationCode.toUpperCase() === cleaned ||
          o.accessionId.toUpperCase() === cleaned,
      ) ?? null;
    setVerifyResult({ checked: true, match: found });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Reports
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Open verified A4 reports to print or save as PDF, and verify report codes.
        </p>
      </div>

      {/* Quick Authenticity Verification Bar */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5">
        <div className="flex items-center gap-2 text-slate-900">
          <QrCode className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-bold">Check Report Code</h2>
        </div>
        <form onSubmit={handleVerifyLookup} className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder="Enter Verification Code (PGV-...) or Accession ID..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            Verify
          </button>
        </form>

        {verifyResult.checked && (
          <div className="mt-3">
            {verifyResult.match ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-emerald-900">
                      Valid Record —{' '}
                      {verifyResult.match.status === 'verified'
                        ? 'Verified A4 Report'
                        : `Stage: ${verifyResult.match.status}`}
                    </p>
                    <p className="mt-0.5 text-emerald-800">
                      {verifyResult.match.patientSnapshot.fullName} (
                      {verifyResult.match.patientSnapshot.uhid}) ·{' '}
                      <span className="font-mono">{verifyResult.match.accessionId}</span>
                      {verifyResult.match.verifiedByName
                        ? ` · Signed by ${verifyResult.match.verifiedByName}`
                        : ''}
                    </p>
                  </div>
                </div>
                {verifyResult.match.status === 'verified' && (
                  <button
                    type="button"
                    onClick={() => onOpenReport(verifyResult.match!)}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                  >
                    A4 Report
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-center gap-2 text-xs text-rose-800">
                <XCircle className="w-4 h-4 shrink-0" />
                <span>No report found for &ldquo;{verifyInput}&rdquo;.</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Search, Service Filter & Verified A4 Reports Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => onChangeService('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedService === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            All Services{' '}
            <span className="font-mono text-[11px] opacity-80 tabular-nums">
              ({allVerifiedOrders.length})
            </span>
          </button>
          {SERVICE_CATEGORY_LIST.map((cat) => {
            const meta = SERVICE_META[cat];
            const active = selectedService === cat;
            const count = allVerifiedOrders.filter((o) => getOrderServiceCategory(o) === cat).length;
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
                {meta.shortLabel}{' '}
                <span className="font-mono text-[11px] opacity-75 tabular-nums">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-b border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reports by patient name, UHID, Accession ID, or code..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">No reports in this view</p>
            <p className="mt-1 text-xs text-slate-500">
              Verified reports will appear here ready for A4 printing or saving as PDF.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 pl-5 pr-3">Sample / Code</th>
                  <th className="py-3 px-3">Patient &amp; Ward</th>
                  <th className="py-3 px-3">Tests</th>
                  <th className="py-3 px-3">Signed By</th>
                  <th className="py-3 pl-3 pr-5 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 pl-5 pr-3">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {order.accessionId}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px]">
                        <span
                          className={`font-sans font-medium ${SERVICE_META[getOrderServiceCategory(order)].accentText}`}
                        >
                          {SERVICE_META[getOrderServiceCategory(order)].code}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-emerald-700">{order.verificationCode}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-semibold text-slate-900">
                        {order.patientSnapshot.fullName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        <span className="font-mono">{order.patientSnapshot.uhid}</span>
                        {' · '}
                        {formatAgeDisplay(
                          order.patientSnapshot.ageValue,
                          order.patientSnapshot.ageUnit,
                        )}
                        /{order.patientSnapshot.sex[0]} · {order.patientSnapshot.ward}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] text-slate-700">
                      {order.requestedPanels.map((p) => p.toUpperCase()).join(' / ')}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="text-slate-900 font-medium">{order.verifiedByName}</div>
                      {order.secondVerifiedByName && (
                        <div className="text-slate-900 font-medium">
                          {order.secondVerifiedByName}
                        </div>
                      )}
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(order.secondVerifiedAt || order.verifiedAt)}
                      </div>
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenReport(order)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>A4 Report</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

import { useMemo } from 'react';
import { Printer, X } from 'lucide-react';
import { BarcodeSvg } from './BarcodeSvg';
import { QrCodeImg } from './QrCodeImg';
import { buildVerificationPayload } from '../lib/barcodeEngine';
import {
  AGE_GROUP_LABELS,
  evaluateFlag,
  formatAgeDisplay,
  formatRange,
  HEMATOLOGY_SPECS,
  scanOrderFlags,
} from '../lib/hematologyEngine';
import { formatDateTime } from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  SERVICE_META,
  type CBCResults,
  type CoagResults,
  type LabOrder,
  type SpecialHematologyResults,
} from '../types/lis';

interface ReportPrintModalProps {
  order: LabOrder;
  onClose: () => void;
}

const CBC_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'cbc');
const COAG_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'coag');
const SPECIAL_SPECS = HEMATOLOGY_SPECS.filter((s) => s.panel === 'special');

function hasAnyValue(obj: Record<string, unknown> | undefined): boolean {
  if (!obj) return false;
  return Object.values(obj).some((v) => {
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'string') return v.trim() !== '';
    return Boolean(v);
  });
}

export function ReportPrintModal({ order, onClose }: ReportPrintModalProps) {
  const ageGroup = order.patientSnapshot.ageGroup;
  const serviceCategory = getOrderServiceCategory(order);
  const serviceMeta = SERVICE_META[serviceCategory];
  const isVerified = order.status === 'verified';
  const scan = useMemo(
    () => scanOrderFlags(order.results, ageGroup),
    [order.results, ageGroup],
  );

  const qrPayload = useMemo(
    () =>
      buildVerificationPayload({
        accessionId: order.accessionId,
        uhid: order.patientSnapshot.uhid,
        verificationCode: order.verificationCode,
        verifiedByName: order.verifiedByName,
      }),
    [order],
  );

  const hasCbc =
    order.requestedPanels.includes('cbc') ||
    hasAnyValue(order.results.cbc as Record<string, unknown> | undefined);
  const hasPbs =
    order.requestedPanels.includes('pbs') ||
    hasAnyValue(order.results.pbs as Record<string, unknown> | undefined);
  const hasCoag =
    order.requestedPanels.includes('coag') ||
    hasAnyValue(order.results.coag as Record<string, unknown> | undefined);
  const hasSpecial =
    order.requestedPanels.includes('special') ||
    hasAnyValue(order.results.special as Record<string, unknown> | undefined);
  const hasBma =
    order.requestedPanels.includes('bma') ||
    hasAnyValue(order.results.bma as Record<string, unknown> | undefined);
  const hasBmb =
    order.requestedPanels.includes('bmb') ||
    hasAnyValue(order.results.bmb as Record<string, unknown> | undefined);
  const hasHisto =
    order.requestedPanels.includes('histo') ||
    hasAnyValue(order.results.histo as Record<string, unknown> | undefined);
  const hasCyto =
    order.requestedPanels.includes('cyto') ||
    hasAnyValue(order.results.cyto as Record<string, unknown> | undefined);
  const hasUrine =
    order.requestedPanels.includes('urine') ||
    hasAnyValue(order.results.urine as Record<string, unknown> | undefined);

  const divisionTitle =
    hasBmb || serviceCategory === 'histopathology'
      ? 'Histopathology & Immunohistochemistry Division'
      : hasBma
        ? 'Hematopathology — Bone Marrow Division'
        : serviceCategory === 'cytopathology'
          ? 'Cytopathology Division (FNAC / Fluid / Pap)'
          : serviceCategory === 'clinical_pathology'
            ? 'Clinical Pathology Division'
            : 'Hematology & Clinical Pathology Division';

  const typedBy =
    order.results.bma?.typedBy ||
    order.results.bmb?.typedBy ||
    order.results.histo?.typedBy ||
    order.results.cyto?.typedBy ||
    '';

  const urine = order.results.urine;
  const ihcMarkers = order.results.histo?.ihcMarkers?.filter((r) => r.marker.trim() !== '') ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 overflow-y-auto p-4 sm:p-6 print:static print:bg-white print:p-0">
      {/* Screen Toolbar */}
      <div className="no-print max-w-[210mm] mx-auto mb-3 rounded-xl bg-white border border-slate-200 px-5 py-3 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-slate-900">
            PGICH A4 {serviceMeta.label} Report Preview
          </p>
          <p className="text-[11px] text-slate-500">
            {order.accessionId} · {isVerified ? 'Officially Verified Report' : 'Unverified Provisional Draft'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable A4 Sheet */}
      <article className="print-only-sheet max-w-[210mm] mx-auto bg-white border border-slate-300 p-8 sm:p-10 text-slate-900">
        {/* Institutional Letterhead */}
        <header className="pb-4 border-b-2 border-slate-900 flex items-start justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold tracking-tight text-slate-900 uppercase">
              Post Graduate Institute of Child Health (PGICH)
            </p>
            <p className="text-xs font-semibold text-teal-800 mt-0.5">
              Department of Pathology — {divisionTitle}
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Sector 30, Noida, Gautam Buddha Nagar, Uttar Pradesh – 201303 · Tel: 0120-2455551
            </p>
            {!isVerified && (
              <p className="mt-2 inline-block border border-amber-400 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                {serviceCategory === 'histopathology'
                  ? order.verifiedByUid
                    ? 'PROVISIONAL DRAFT — 1/2 CONSULTANT VERIFIED · AWAITING 2ND CONSULTANT SIGN-OFF'
                    : 'PROVISIONAL DRAFT — PENDING 2× CONSULTANT PATHOLOGIST VERIFICATION'
                  : 'PROVISIONAL DRAFT — PENDING PATHOLOGIST VERIFICATION'}
              </p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <BarcodeSvg value={order.accessionId} height={36} />
          </div>
        </header>

        {/* Patient & Accession Metadata Table */}
        <section className="mt-4 border border-slate-300 grid grid-cols-2 text-xs divide-x divide-slate-300">
          <div className="p-3 space-y-1">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Patient Name:</span>
              <span className="font-semibold text-slate-900 text-right">
                {order.patientSnapshot.fullName}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Hospital UHID:</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {order.patientSnapshot.uhid}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Age / Sex:</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {formatAgeDisplay(
                  order.patientSnapshot.ageValue,
                  order.patientSnapshot.ageUnit,
                )}{' '}
                / {order.patientSnapshot.sex}
              </span>
            </div>
            {serviceCategory === 'hematology' && !hasBma && !hasBmb ? (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Ref. Bracket:</span>
                <span className="text-slate-800 text-right">
                  {AGE_GROUP_LABELS[ageGroup]}
                </span>
              </div>
            ) : (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Service / Code:</span>
                <span className="font-mono text-slate-800 text-right">
                  {serviceMeta.label} ({serviceMeta.code})
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Ward / Unit:</span>
              <span className="text-slate-800 text-right">{order.patientSnapshot.ward}</span>
            </div>
          </div>

          <div className="p-3 space-y-1">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Lab Accession ID:</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {order.accessionId}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Referring Clinician:</span>
              <span className="text-slate-900 text-right">
                {order.patientSnapshot.referringDoctor}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Specimen / Priority:</span>
              <span className="font-mono text-slate-900 text-right">
                {order.specimenTypes.map((s) => s.replace('_', ' ')).join(', ')} · {order.priority.toUpperCase()}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Collected / Received:</span>
              <span className="font-mono text-[11px] text-slate-800 tabular-nums">
                {formatDateTime(order.collectedAt ?? order.orderedAt)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Reported / Verified:</span>
              <span className="font-mono text-[11px] text-slate-800 tabular-nums">
                {isVerified ? formatDateTime(order.verifiedAt) : 'Pending'}
              </span>
            </div>
          </div>
        </section>

        {order.clinicalHistory && (
          <div className="mt-3 px-3 py-2 border border-slate-200 bg-slate-50 text-[11px] text-slate-700">
            <span className="font-semibold text-slate-900">Clinical History:</span>{' '}
            {order.clinicalHistory}
          </div>
        )}

        {/* Critical Alert Call-Back Box */}
        {scan.hasCritical && (
          <div className="mt-3 px-3 py-2.5 border border-rose-300 bg-rose-50 text-xs">
            <p className="font-semibold text-rose-900">
              CRITICAL VALUE ALERT: {scan.criticalItems.join(' · ')}
            </p>
            <p className="mt-0.5 text-[11px] text-rose-800">
              {order.criticalAlert.notifiedTo
                ? `Telephonically intimated to ${order.criticalAlert.notifiedTo}${order.criticalAlert.notifiedAt ? ` at ${order.criticalAlert.notifiedAt}` : ''}${order.criticalAlert.notes ? ` — ${order.criticalAlert.notes}` : ''}.`
                : 'Critical value flagged; immediate clinical correlation and read-back advised.'}
            </p>
          </div>
        )}

        {/* 1. CBC Table */}
        {hasCbc && (
          <section className="mt-5 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Complete Blood Count (CBC) &amp; Automated Differential
            </h3>
            <table className="mt-1.5 w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-[11px] text-slate-600">
                  <th className="py-1.5 pr-2">Test Parameter</th>
                  <th className="py-1.5 px-2 text-right">Result</th>
                  <th className="py-1.5 px-2">Flag</th>
                  <th className="py-1.5 px-2">Unit</th>
                  <th className="py-1.5 pl-2 text-right">Biological Reference Interval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {CBC_SPECS.map((spec) => {
                  const val = order.results.cbc?.[spec.key as keyof CBCResults];
                  if (!val || val.trim() === '') return null;
                  const flag = evaluateFlag(spec.key, val, ageGroup);
                  const isAbnormal = flag !== 'normal' && flag !== 'none';
                  const isCritical = flag === 'LL' || flag === 'HH';
                  return (
                    <tr key={spec.key}>
                      <td className="py-1 pr-2 text-slate-800">{spec.label}</td>
                      <td
                        className={`py-1 px-2 text-right font-mono tabular-nums ${
                          isCritical
                            ? 'font-bold text-rose-700'
                            : isAbnormal
                              ? 'font-bold text-slate-900'
                              : 'text-slate-900'
                        }`}
                      >
                        {val}
                      </td>
                      <td
                        className={`py-1 px-2 font-mono text-[11px] ${
                          isCritical
                            ? 'font-bold text-rose-700'
                            : isAbnormal
                              ? 'font-semibold text-amber-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {isAbnormal ? flag : ''}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] text-slate-600">
                        {spec.unit}
                      </td>
                      <td className="py-1 pl-2 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                        {formatRange(spec.key, ageGroup)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {/* 2. Peripheral Blood Smear */}
        {hasPbs && (
          <section className="mt-5 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Peripheral Blood Smear (PBS) — Microscopy &amp; Morphology
            </h3>
            <dl className="mt-2 space-y-1.5 text-xs">
              {order.results.pbs?.rbcMorphology && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">RBC Morphology</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.pbs.rbcMorphology}</dd>
                </div>
              )}
              {order.results.pbs?.wbcMorphology && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">WBC Morphology</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.pbs.wbcMorphology}</dd>
                </div>
              )}
              {order.results.pbs?.plateletMorphology && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Platelets</dt>
                  <dd className="col-span-9 text-slate-900">
                    {order.results.pbs.plateletMorphology}
                  </dd>
                </div>
              )}
              {(order.results.pbs?.blastsPercent || order.results.pbs?.nrbcPer100Wbc) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Immature / nRBC</dt>
                  <dd className="col-span-9 font-mono text-slate-900 tabular-nums">
                    Blasts: {order.results.pbs?.blastsPercent || '0'}% · nRBCs:{' '}
                    {order.results.pbs?.nrbcPer100Wbc || '0'} / 100 WBC
                  </dd>
                </div>
              )}
              {order.results.pbs?.hemoparasites && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Hemoparasites</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.pbs.hemoparasites}</dd>
                </div>
              )}
              {order.results.pbs?.impression && (
                <div className="mt-2 pt-2 border-t border-slate-200 grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-bold text-slate-900">Impression</dt>
                  <dd className="col-span-9 font-semibold text-slate-900">
                    {order.results.pbs.impression}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* 3. Coagulation Profile */}
        {hasCoag && (
          <section className="mt-5 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Coagulation Profile (Citrated Plasma)
            </h3>
            <table className="mt-1.5 w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-[11px] text-slate-600">
                  <th className="py-1.5 pr-2">Parameter</th>
                  <th className="py-1.5 px-2 text-right">Result</th>
                  <th className="py-1.5 px-2">Flag</th>
                  <th className="py-1.5 px-2">Unit</th>
                  <th className="py-1.5 pl-2 text-right">Biological Reference Interval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {COAG_SPECS.map((spec) => {
                  const val = order.results.coag?.[spec.key as keyof CoagResults];
                  if (!val || val.trim() === '') return null;
                  const flag = evaluateFlag(spec.key, val, ageGroup);
                  const isAbnormal = flag !== 'normal' && flag !== 'none';
                  const isCritical = flag === 'LL' || flag === 'HH';
                  return (
                    <tr key={spec.key}>
                      <td className="py-1 pr-2 text-slate-800">{spec.label}</td>
                      <td
                        className={`py-1 px-2 text-right font-mono tabular-nums ${
                          isCritical ? 'font-bold text-rose-700' : isAbnormal ? 'font-bold' : ''
                        }`}
                      >
                        {val}
                      </td>
                      <td
                        className={`py-1 px-2 font-mono text-[11px] ${
                          isCritical
                            ? 'font-bold text-rose-700'
                            : isAbnormal
                              ? 'font-semibold text-amber-800'
                              : ''
                        }`}
                      >
                        {isAbnormal ? flag : ''}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] text-slate-600">
                        {spec.unit}
                      </td>
                      <td className="py-1 pl-2 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                        {formatRange(spec.key, ageGroup)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1 font-mono text-[10px] text-slate-500">
              Controls — MNPT: {order.results.coag?.ptControl || '12.0'} sec · ISI:{' '}
              {order.results.coag?.isi || '1.15'} · APTT Control:{' '}
              {order.results.coag?.apttControl || '30.0'} sec
            </p>
          </section>
        )}

        {/* 4. Reticulocyte, ESR & Special Hematology */}
        {hasSpecial && (
          <section className="mt-5 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Reticulocyte Count, ESR &amp; Special Hematology
            </h3>
            <table className="mt-1.5 w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 text-[11px] text-slate-600">
                  <th className="py-1.5 pr-2">Parameter</th>
                  <th className="py-1.5 px-2 text-right">Result</th>
                  <th className="py-1.5 px-2">Flag</th>
                  <th className="py-1.5 px-2">Unit</th>
                  <th className="py-1.5 pl-2 text-right">Reference Interval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {SPECIAL_SPECS.map((spec) => {
                  const val =
                    order.results.special?.[spec.key as keyof SpecialHematologyResults];
                  if (!val || val.trim() === '') return null;
                  const flag = evaluateFlag(spec.key, val, ageGroup);
                  const isAbnormal = flag !== 'normal' && flag !== 'none';
                  return (
                    <tr key={spec.key}>
                      <td className="py-1 pr-2 text-slate-800">{spec.label}</td>
                      <td
                        className={`py-1 px-2 text-right font-mono tabular-nums ${
                          isAbnormal ? 'font-bold' : ''
                        }`}
                      >
                        {val}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] font-semibold text-amber-800">
                        {isAbnormal ? flag : ''}
                      </td>
                      <td className="py-1 px-2 font-mono text-[11px] text-slate-600">
                        {spec.unit}
                      </td>
                      <td className="py-1 pl-2 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                        {formatRange(spec.key, ageGroup)}
                      </td>
                    </tr>
                  );
                })}
                {[
                  { label: 'Sickling Test (2% Metabisulfite)', val: order.results.special?.sicklingTest },
                  { label: 'G6PD Screening', val: order.results.special?.g6pdScreen },
                  { label: 'Direct Coombs Test (DAT)', val: order.results.special?.dct },
                  { label: 'Indirect Coombs Test (IAT)', val: order.results.special?.ict },
                  { label: 'Malaria Antigen / Smear', val: order.results.special?.malariaPanel },
                ]
                  .filter((x) => x.val)
                  .map((x) => (
                    <tr key={x.label}>
                      <td className="py-1 pr-2 text-slate-800">{x.label}</td>
                      <td className="py-1 px-2 text-right font-medium text-slate-900" colSpan={2}>
                        {x.val}
                      </td>
                      <td className="py-1 px-2 text-slate-500">Qualitative</td>
                      <td className="py-1 pl-2 text-right text-[11px] text-slate-500">
                        Negative / Normal
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {order.results.special?.specialNotes && (
              <p className="mt-2 text-xs text-slate-700">
                <span className="font-semibold">Remarks:</span>{' '}
                {order.results.special.specialNotes}
              </p>
            )}
          </section>
        )}

        {/* 5. Bone Marrow Aspirate (BMA) */}
        {hasBma && order.results.bma && (
          <section className="mt-5 space-y-3 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Bone Marrow Aspirate (BMA) Report
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
              <div>
                <span className="text-slate-500">OPD/IPD:</span>{' '}
                <span className="font-semibold text-slate-900">{order.results.bma.opdIpd || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Unit:</span>{' '}
                <span className="font-semibold text-slate-900">{order.results.bma.deptUnit || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Hb / TLC:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {order.results.bma.cbcHb || '—'} / {order.results.bma.cbcTlc || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Platelets:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {order.results.bma.cbcPlatelets || '—'}
                </span>
              </div>
            </div>

            <dl className="space-y-2 text-xs leading-relaxed">
              {(order.results.bma.examFindings?.length ?? 0) > 0 && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Clinical Findings</dt>
                  <dd className="col-span-9 text-slate-900">
                    {order.results.bma.examFindings!.join(', ')}
                  </dd>
                </div>
              )}
              {order.results.bma.provisionalDiagnosis && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Provisional Diagnosis</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.bma.provisionalDiagnosis}</dd>
                </div>
              )}
              {order.results.bma.specimenDesc && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Specimen</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.bma.specimenDesc}</dd>
                </div>
              )}
              {(order.results.bma.cellularity || order.results.bma.meRatio) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Cellularity / M:E</dt>
                  <dd className="col-span-9 text-slate-900">
                    {[order.results.bma.cellularity, order.results.bma.meRatio ? `M:E Ratio ${order.results.bma.meRatio}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </div>
              )}
              {(order.results.bma.erythroidSeries ||
                order.results.bma.myeloidSeries ||
                order.results.bma.megakaryocytes) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Cell Series</dt>
                  <dd className="col-span-9 text-slate-900 space-y-0.5">
                    {order.results.bma.erythroidSeries && (
                      <p><span className="font-medium">Erythroid:</span> {order.results.bma.erythroidSeries}</p>
                    )}
                    {order.results.bma.myeloidSeries && (
                      <p><span className="font-medium">Myeloid:</span> {order.results.bma.myeloidSeries}</p>
                    )}
                    {order.results.bma.megakaryocytes && (
                      <p><span className="font-medium">Megakaryocytes:</span> {order.results.bma.megakaryocytes}</p>
                    )}
                  </dd>
                </div>
              )}
              {order.results.bma.microscopicExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Microscopic Exam</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.bma.microscopicExam}
                  </dd>
                </div>
              )}
              {order.results.bma.impression && (
                <div className="pt-2 border-t border-slate-200 grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-bold text-slate-900">Impression</dt>
                  <dd className="col-span-9 font-semibold whitespace-pre-line text-slate-900">
                    {order.results.bma.impression}
                  </dd>
                </div>
              )}
              {order.results.bma.advice && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Advice</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.bma.advice}</dd>
                </div>
              )}
              {order.results.bma.note && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Note</dt>
                  <dd className="col-span-9 italic text-slate-700">{order.results.bma.note}</dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* 6. Bone Marrow Biopsy (BMB) */}
        {hasBmb && order.results.bmb && (
          <section className="mt-5 space-y-3 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Bone Marrow Biopsy (Trephine Core) — Histopathology Report
            </h3>
            <dl className="space-y-2 text-xs leading-relaxed">
              {(order.results.bmb.specimenDesc || order.results.bmb.coreLengthCm || order.results.bmb.cellularityPercent) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Specimen Summary</dt>
                  <dd className="col-span-9 text-slate-900">
                    {[
                      order.results.bmb.specimenDesc,
                      order.results.bmb.coreLengthCm ? `Core length: ${order.results.bmb.coreLengthCm}` : '',
                      order.results.bmb.cellularityPercent ? `Cellularity: ${order.results.bmb.cellularityPercent}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </div>
              )}
              {order.results.bmb.grossExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Gross Examination</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.bmb.grossExam}
                  </dd>
                </div>
              )}
              {order.results.bmb.microscopicExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Microscopic Exam</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.bmb.microscopicExam}
                  </dd>
                </div>
              )}
              {order.results.bmb.specialStains && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Special Stains</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.bmb.specialStains}</dd>
                </div>
              )}
              {order.results.bmb.impression && (
                <div className="pt-2 border-t border-slate-200 grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-bold text-slate-900">Impression</dt>
                  <dd className="col-span-9 font-semibold whitespace-pre-line text-slate-900">
                    {order.results.bmb.impression}
                  </dd>
                </div>
              )}
              {(order.results.bmb.advice || order.results.bmb.correlateBmaRef) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Advice / Correlation</dt>
                  <dd className="col-span-9 text-slate-900">
                    {order.results.bmb.advice || ''}
                    {order.results.bmb.correlateBmaRef
                      ? ` (BMA Ref: ${order.results.bmb.correlateBmaRef})`
                      : ''}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* 7. Histopathology & IHC Report */}
        {hasHisto && order.results.histo && (
          <section className="mt-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Histopathology Examination{ihcMarkers.length > 0 ? ' & Immunohistochemistry (IHC)' : ''}
            </h3>
            <dl className="space-y-2 text-xs leading-relaxed">
              {(order.results.histo.specimenList || order.results.histo.containersCount || order.results.histo.blocksSubmitted) && (
                <div className="grid grid-cols-12 gap-2 border border-slate-200 bg-slate-50 p-2.5">
                  <dt className="col-span-3 font-medium text-slate-600">Specimen / Blocks</dt>
                  <dd className="col-span-9 text-slate-900 whitespace-pre-line">
                    {order.results.histo.specimenList || '—'}
                    {(order.results.histo.containersCount || order.results.histo.blocksSubmitted) && (
                      <div className="mt-1 font-mono text-[11px] text-slate-600">
                        {order.results.histo.containersCount ? `Containers: ${order.results.histo.containersCount}` : ''}
                        {order.results.histo.containersCount && order.results.histo.blocksSubmitted ? ' · ' : ''}
                        {order.results.histo.blocksSubmitted ? `Blocks: ${order.results.histo.blocksSubmitted}` : ''}
                      </div>
                    )}
                  </dd>
                </div>
              )}
              {order.results.histo.grossExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Gross Examination</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.histo.grossExam}
                  </dd>
                </div>
              )}
              {order.results.histo.microscopicExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Microscopic Exam</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.histo.microscopicExam}
                  </dd>
                </div>
              )}
              {(order.results.histo.specialStainDetails ||
                (order.workflowMeta?.stainsOrdered && order.workflowMeta.stainsOrdered.length > 0)) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Stains Performed</dt>
                  <dd className="col-span-9 text-slate-900">
                    {[
                      order.workflowMeta?.stainsOrdered?.join(', '),
                      order.results.histo.specialStainDetails,
                    ]
                      .filter(Boolean)
                      .join(' — ')}
                  </dd>
                </div>
              )}
            </dl>

            {ihcMarkers.length > 0 && (
              <div className="pt-2 print-break-inside-avoid">
                <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-300">
                  <span className="font-bold uppercase tracking-wider text-slate-900">
                    Immunohistochemistry (IHC) Panel
                  </span>
                  {order.results.histo.ihcRefNo && (
                    <span className="font-mono text-[11px] font-semibold text-slate-700">
                      Ref: {order.results.histo.ihcRefNo}
                    </span>
                  )}
                </div>
                <table className="mt-1.5 w-full text-left border-collapse text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-300 text-[11px] text-slate-700">
                      <th className="py-1.5 px-2.5 w-32 border-r border-slate-300">Marker</th>
                      <th className="py-1.5 px-2.5">Interpretation / Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ihcMarkers.map((row, idx) => (
                      <tr key={`${row.marker}-${idx}`}>
                        <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-900 border-r border-slate-200">
                          {row.marker}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-800">{row.interpretation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {order.results.histo.impression && (
              <div className="pt-2 border-t border-slate-300 grid grid-cols-12 gap-2 text-xs">
                <span className="col-span-3 font-bold text-slate-900">Final Impression</span>
                <span className="col-span-9 font-semibold whitespace-pre-line text-slate-900">
                  {order.results.histo.impression}
                </span>
              </div>
            )}
            {order.results.histo.advice && (
              <div className="grid grid-cols-12 gap-2 text-xs">
                <span className="col-span-3 font-medium text-slate-600">Advice</span>
                <span className="col-span-9 text-slate-900">{order.results.histo.advice}</span>
              </div>
            )}
          </section>
        )}

        {/* 8. Cytopathology Report */}
        {hasCyto && order.results.cyto && (
          <section className="mt-5 space-y-3 print-break-inside-avoid">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 pb-1 border-b border-slate-300">
              Cytopathology Report ({order.results.cyto.procedureType || 'Cytology'})
            </h3>
            <dl className="space-y-2 text-xs leading-relaxed">
              {order.results.cyto.specimenSite && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Site / Procedure</dt>
                  <dd className="col-span-9 text-slate-900">
                    {order.results.cyto.specimenSite}
                    {order.results.cyto.procedureType ? ` (${order.results.cyto.procedureType})` : ''}
                  </dd>
                </div>
              )}
              {(order.results.cyto.slidesPrepared || order.results.cyto.adequacy) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Slides / Adequacy</dt>
                  <dd className="col-span-9 text-slate-900">
                    {[order.results.cyto.slidesPrepared, order.results.cyto.adequacy]
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </div>
              )}
              {(order.results.cyto.stainingDone || order.results.cyto.specialStainDetails) && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Staining Done</dt>
                  <dd className="col-span-9 text-slate-900">
                    {[order.results.cyto.stainingDone, order.results.cyto.specialStainDetails]
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </div>
              )}
              {order.results.cyto.grossAspirateDesc && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Gross / Aspirate</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.cyto.grossAspirateDesc}</dd>
                </div>
              )}
              {order.results.cyto.microscopicExam && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Microscopic Exam</dt>
                  <dd className="col-span-9 whitespace-pre-line text-slate-900">
                    {order.results.cyto.microscopicExam}
                  </dd>
                </div>
              )}
              {order.results.cyto.impression && (
                <div className="pt-2 border-t border-slate-200 grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-bold text-slate-900">Impression</dt>
                  <dd className="col-span-9 font-semibold whitespace-pre-line text-slate-900">
                    {order.results.cyto.impression}
                  </dd>
                </div>
              )}
              {order.results.cyto.advice && (
                <div className="grid grid-cols-12 gap-2">
                  <dt className="col-span-3 font-medium text-slate-600">Advice</dt>
                  <dd className="col-span-9 text-slate-900">{order.results.cyto.advice}</dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {/* 9. Clinical Pathology — Urine Routine Microscopy (4-section table) */}
        {hasUrine && urine && (
          <section className="mt-5 print-break-inside-avoid">
            <div className="flex items-center justify-between pb-1 border-b border-slate-300">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                {urine.testName || 'Urine Routine Microscopy'}
              </h3>
              {urine.labRefNo && (
                <span className="font-mono text-[11px] text-slate-600">
                  Lab Ref No: {urine.labRefNo}
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Physical Examination */}
              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-300">
                    <th className="py-1.5 px-2.5 text-left text-[11px] font-bold text-slate-800" colSpan={2}>
                      1. Physical Examination
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    ['Volume', urine.volume],
                    ['Colour', urine.color],
                    ['Specific Gravity', urine.specificGravity],
                    ['Transparency', urine.transparency],
                    ['Deposit', urine.deposit],
                  ].map(([label, val]) => (
                    <tr key={label as string}>
                      <td className="py-1 px-2.5 text-slate-600">{label}</td>
                      <td className="py-1 px-2.5 text-right font-mono font-medium text-slate-900">
                        {val || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Chemical Examination */}
              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-300">
                    <th className="py-1.5 px-2.5 text-left text-[11px] font-bold text-slate-800" colSpan={2}>
                      2. Chemical Examination
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    ['Reaction / pH', urine.reactionPh],
                    ['Protein (Albumin)', urine.protein],
                    ['Sugar (Reducing)', urine.sugarReducing],
                    ['Glucose', urine.glucose],
                  ].map(([label, val]) => (
                    <tr key={label as string}>
                      <td className="py-1 px-2.5 text-slate-600">{label}</td>
                      <td className="py-1 px-2.5 text-right font-mono font-medium text-slate-900">
                        {val || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Microscopic Examination */}
              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-300">
                    <th className="py-1.5 px-2.5 text-left text-[11px] font-bold text-slate-800" colSpan={2}>
                      3. Microscopic Examination
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    ['Pus Cells (WBC)', urine.pusCells],
                    ['Epithelial Cells', urine.epithelialCells],
                    ['RBCs', urine.rbcs],
                    ['Casts', urine.casts],
                    ['Crystals', urine.crystals],
                    ['Others', urine.others],
                  ].map(([label, val]) => (
                    <tr key={label as string}>
                      <td className="py-1 px-2.5 text-slate-600">{label}</td>
                      <td className="py-1 px-2.5 text-right font-mono font-medium text-slate-900">
                        {val || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Special Tests */}
              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-300">
                    <th className="py-1.5 px-2.5 text-left text-[11px] font-bold text-slate-800" colSpan={2}>
                      4. Special Tests for Urine
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    ['Ketone Bodies', urine.ketoneBodies],
                    ['Urobilinogen', urine.urobilinogen],
                    ['Bile Salts', urine.bileSalts],
                    ['Bile Pigments', urine.bilePigments],
                    ['Bence Jones Protein', urine.benceJonesProtein],
                  ].map(([label, val]) => (
                    <tr key={label as string}>
                      <td className="py-1 px-2.5 text-slate-600">{label}</td>
                      <td className="py-1 px-2.5 text-right font-mono font-medium text-slate-900">
                        {val || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(urine.remarks || urine.technicianName) && (
              <div className="mt-2.5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-700">
                <span>
                  {urine.remarks ? (
                    <>
                      <span className="font-semibold text-slate-900">Remarks:</span> {urine.remarks}
                    </>
                  ) : null}
                </span>
                {urine.technicianName && (
                  <span className="text-slate-500">
                    Performed by: <span className="font-medium text-slate-800">{urine.technicianName}</span>
                  </span>
                )}
              </div>
            )}
          </section>
        )}

        {/* Verification QR & Pathologist Digital Signature Footer */}
        <footer className="mt-8 pt-4 border-t-2 border-slate-900 flex items-end justify-between gap-6 print-break-inside-avoid">
          <div className="flex items-center gap-3">
            <QrCodeImg payload={qrPayload} size={78} />
            <div className="text-[10px] leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-900 text-[11px]">
                Digital Report Verification
              </p>
              <p className="font-mono text-slate-800">Code: {order.verificationCode}</p>
              <p>Accession: {order.accessionId}</p>
              <p>Scan QR or enter code in PGICH Pathoz</p>
              {typedBy && (
                <p className="text-slate-500">Typed by: {typedBy}</p>
              )}
            </div>
          </div>

          {serviceCategory === 'histopathology' ? (
            <div className="grid grid-cols-2 gap-8 text-right text-xs">
              <div>
                {order.verifiedByUid ? (
                  <>
                    <p className="font-display text-sm font-bold text-slate-900">
                      {order.verifiedByName}
                    </p>
                    <p className="text-[11px] text-slate-700">{order.verifiedByDesignation}</p>
                    <p className="font-mono text-[10px] text-slate-500">
                      Reg. No: {order.verifiedByRegNo} · {formatDateTime(order.verifiedAt)}
                    </p>
                  </>
                ) : (
                  <p className="mt-6 border-t border-slate-400 pt-1 text-[11px] text-slate-600">
                    Consultant Pathologist
                  </p>
                )}
              </div>
              <div>
                {order.secondVerifiedByUid ? (
                  <>
                    <p className="font-display text-sm font-bold text-slate-900">
                      {order.secondVerifiedByName}
                    </p>
                    <p className="text-[11px] text-slate-700">{order.secondVerifiedByDesignation}</p>
                    <p className="font-mono text-[10px] text-slate-500">
                      Reg. No: {order.secondVerifiedByRegNo} · {formatDateTime(order.secondVerifiedAt)}
                    </p>
                  </>
                ) : (
                  <p className="mt-6 border-t border-slate-400 pt-1 text-[11px] text-slate-600">
                    Consultant Pathologist
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="text-right text-xs">
              {isVerified ? (
                <>
                  <p className="font-mono text-[10px] text-emerald-800">
                    DIGITALLY SIGNED &amp; VERIFIED
                  </p>
                  <p className="mt-3 font-display text-sm font-bold text-slate-900">
                    {order.verifiedByName}
                  </p>
                  <p className="text-[11px] text-slate-700">{order.verifiedByDesignation}</p>
                  <p className="font-mono text-[10px] text-slate-500">
                    Reg. No: {order.verifiedByRegNo} · {formatDateTime(order.verifiedAt)}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-mono text-[10px] text-amber-800">
                    NOT YET SIGNED BY PATHOLOGIST
                  </p>
                  <p className="mt-4 border-t border-slate-400 pt-1 text-[11px] text-slate-600">
                    Consultant Pathologist / Authorized Signatory
                  </p>
                </>
              )}
            </div>
          )}
        </footer>

        <p className="mt-4 text-center text-[10px] text-slate-400">
          End of Report · All clinical results should be correlated with patient history and physical findings · PGICH Department of Pathology, Noida
        </p>
      </article>
    </div>
  );
}

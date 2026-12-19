import { Printer, X } from 'lucide-react';
import { BarcodeSvg } from './BarcodeSvg';
import { formatAgeDisplay } from '../lib/hematologyEngine';
import { formatDateTime } from '../lib/tatEngine';
import {
  getOrderServiceCategory,
  SERVICE_META,
  type LabOrder,
} from '../types/lis';

interface BarcodeLabelsModalProps {
  order: LabOrder;
  onClose: () => void;
}

const SPECIMEN_LABEL_DESC: Record<string, { title: string; cap: string; dot: string }> = {
  EDTA: { title: 'EDTA WHOLE BLOOD', cap: 'Lavender Top · 2 mL', dot: 'bg-violet-600' },
  Citrate: { title: '3.2% NA CITRATE', cap: 'Light Blue Top · Fill to Mark', dot: 'bg-sky-500' },
  ESR: { title: 'ESR WESTERGREN', cap: 'Black Top · 1.6 mL', dot: 'bg-slate-900' },
  BM_Aspirate: { title: 'BONE MARROW ASPIRATE', cap: 'Aspirate & Imprint Slides', dot: 'bg-rose-600' },
  BM_Biopsy: { title: 'BONE MARROW BIOPSY', cap: 'Trephine Core · 10% Formalin', dot: 'bg-indigo-700' },
  Formalin: { title: 'HISTOPATH SPECIMEN', cap: '10% Neutral Buffered Formalin', dot: 'bg-indigo-600' },
  Cyto_Smear: { title: 'CYTOLOGY SMEAR / FLUID', cap: 'Air-Dried & Alcohol-Fixed Slides', dot: 'bg-amber-600' },
  Urine: { title: 'URINE SPECIMEN', cap: 'Sterile Wide-Mouth Container', dot: 'bg-emerald-600' },
};

export function BarcodeLabelsModal({ order, onClose }: BarcodeLabelsModalProps) {
  const serviceMeta = SERVICE_META[getOrderServiceCategory(order)];
  const labels: { key: string; code: string; title: string; cap: string; dot: string }[] =
    order.specimenTypes.map((st) => ({
      key: st,
      code: `${order.accessionId}-${st.slice(0, 2).toUpperCase()}`,
      title: SPECIMEN_LABEL_DESC[st]?.title ?? st,
      cap: SPECIMEN_LABEL_DESC[st]?.cap ?? st,
      dot: SPECIMEN_LABEL_DESC[st]?.dot ?? 'bg-slate-700',
    }));

  if (order.requestedPanels.includes('pbs')) {
    labels.push({
      key: 'SLIDE',
      code: `${order.accessionId}-S`,
      title: 'PERIPHERAL SMEAR SLIDE',
      cap: 'Frosted Glass · Leishman Stain',
      dot: 'bg-teal-700',
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 overflow-y-auto p-4 sm:p-6 print:static print:bg-white print:p-0">
      <div className="no-print max-w-2xl mx-auto mb-3 rounded-2xl bg-white border border-slate-200 px-5 py-3 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Specimen Container Barcode Labels ({labels.length} stickers)
          </p>
          <p className="text-[11px] text-slate-500">
            {order.accessionId} · {serviceMeta.label} · {order.patientSnapshot.fullName} ({order.patientSnapshot.uhid})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl inline-flex items-center gap-1.5 bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Barcode Labels</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="print-only-sheet max-w-2xl mx-auto rounded-2xl bg-white border border-slate-200 p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {labels.map((lbl) => (
            <div
              key={lbl.key}
              className="border border-slate-900 p-3.5 bg-white print-break-inside-avoid"
            >
              <div className="flex items-center justify-between text-[10px] font-semibold border-b border-slate-200 pb-1">
                <span>PGICH PATHOLOGY · {serviceMeta.code}</span>
                {order.priority === 'stat' ? (
                  <span className="bg-rose-700 text-white px-1.5 py-0.5 font-mono">STAT</span>
                ) : (
                  <span className="font-mono text-slate-500">ROUTINE</span>
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 truncate">
                  {order.patientSnapshot.fullName}
                </p>
                <span className="font-mono text-[10px] text-slate-700 shrink-0 tabular-nums">
                  {formatAgeDisplay(
                    order.patientSnapshot.ageValue,
                    order.patientSnapshot.ageUnit,
                  )}
                  /{order.patientSnapshot.sex[0]}
                </span>
              </div>

              <p className="mt-0.5 font-mono text-[10px] text-slate-600 truncate">
                {order.patientSnapshot.uhid} · {order.patientSnapshot.ward}
              </p>

              <div className="my-2.5 flex justify-center">
                <BarcodeSvg value={lbl.code} height={34} />
              </div>

              <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-[10px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <span className={`inline-block w-2 h-2 ${lbl.dot}`} />
                  {lbl.title}
                </span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {formatDateTime(order.collectedAt ?? order.orderedAt)}
                </span>
              </div>
              <p className="mt-0.5 text-[9px] text-slate-500">
                {lbl.cap} · Panels: {order.requestedPanels.map((p) => p.toUpperCase()).join('/')}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

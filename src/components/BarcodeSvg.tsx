import { useMemo } from 'react';
import { encodeCode39Bars } from '../lib/barcodeEngine';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  showLabel?: boolean;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 38,
  showLabel = true,
  className = '',
}: BarcodeSvgProps) {
  const { bars, totalWidth } = useMemo(() => encodeCode39Bars(value), [value]);

  return (
    <div className={`inline-flex flex-col items-center ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="w-full max-w-[220px]"
        style={{ height: `${height}px` }}
        role="img"
        aria-label={`Code 39 barcode for ${value}`}
        preserveAspectRatio="none"
      >
        <rect x="0" y="0" width={totalWidth} height={height} fill="#ffffff" />
        {bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={0}
            width={bar.width}
            height={height}
            fill="#0f172a"
          />
        ))}
      </svg>
      {showLabel && (
        <span className="mt-1 font-mono text-[11px] tracking-[0.14em] text-slate-900 tabular-nums">
          {value}
        </span>
      )}
    </div>
  );
}

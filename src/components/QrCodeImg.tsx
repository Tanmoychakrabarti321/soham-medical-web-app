import { useEffect, useState } from 'react';
import { generateQrCodeDataUrl } from '../lib/barcodeEngine';

interface QrCodeImgProps {
  payload: string;
  size?: number;
  className?: string;
}

export function QrCodeImg({ payload, size = 84, className = '' }: QrCodeImgProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    generateQrCodeDataUrl(payload)
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  if (!dataUrl) {
    return (
      <div
        className={`flex items-center justify-center border border-slate-200 bg-slate-50 font-mono text-[10px] text-slate-500 ${className}`}
        style={{ width: size, height: size }}
      >
        QR
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="Report verification QR code"
      width={size}
      height={size}
      className={`block border border-slate-200 bg-white ${className}`}
      referrerPolicy="no-referrer"
    />
  );
}

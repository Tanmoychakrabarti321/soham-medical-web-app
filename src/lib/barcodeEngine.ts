import QRCode from 'qrcode';

// Standard Code 39 optical barcode symbology (uppercase A-Z, 0-9, -, ., space, $, /, +, %)
// Narrow bar/space = 1 unit, Wide bar/space = 3 units
const CODE39_ENCODING: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

export interface BarcodeBar {
  x: number;
  width: number;
}

export function encodeCode39Bars(rawText: string): { bars: BarcodeBar[]; totalWidth: number } {
  const sanitized = rawText
    .toUpperCase()
    .replace(/[^A-Z0-9\-. $/+%]/g, '')
    .slice(0, 28);
  const wrapped = `*${sanitized || 'PGICH'}*`;

  const bars: BarcodeBar[] = [];
  let cursor = 4; // quiet zone

  for (let cIdx = 0; cIdx < wrapped.length; cIdx++) {
    const ch = wrapped[cIdx];
    const pattern = CODE39_ENCODING[ch] ?? CODE39_ENCODING['-'];
    for (let i = 0; i < pattern.length; i++) {
      const unitWidth = pattern[i] === 'w' ? 3 : 1;
      const isBar = i % 2 === 0;
      if (isBar) {
        bars.push({ x: cursor, width: unitWidth });
      }
      cursor += unitWidth;
    }
    cursor += 1; // inter-character narrow gap
  }

  cursor += 4; // trailing quiet zone
  return { bars, totalWidth: cursor };
}

export async function generateQrCodeDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 160,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export function buildVerificationPayload(params: {
  accessionId: string;
  uhid: string;
  verificationCode: string;
  verifiedByName: string;
}): string {
  return `PGICH-HEMALIS|ACC:${params.accessionId}|UHID:${params.uhid}|CODE:${params.verificationCode}|VERIFIED:${params.verifiedByName || 'PENDING'}`;
}

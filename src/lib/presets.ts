import { injectJpegComment } from './forensics.ts';
import { base64ToUint8Array, uint8ArrayToBase64, urlToImagePayload } from './ela.ts';
import type { DocumentCategory } from './types.ts';

export const SPECIMEN_ASSETS = {
  passportClean: '/src/assets/images/sample_passport_clean_1795009524592.jpg',
  visaClean: '/src/assets/images/sample_visa_specimen_1795009524948.jpg',
  nationalIdClean: '/src/assets/images/sample_national_id_1795009527227.jpg',
  travelerMatch: '/src/assets/images/sample_traveler_match_1795009525049.jpg',
  travelerMismatch: '/src/assets/images/sample_traveler_mismatch_1795009526490.jpg',
} as const;

export interface ScreeningPreset {
  id: string;
  title: string;
  subtitle: string;
  category: DocumentCategory;
  thumbnailUrl: string;
  hasPortrait: boolean;
  expectedSignal: string;
}

export const SCREENING_PRESETS: ScreeningPreset[] = [
  {
    id: 'clean_passport',
    title: 'Valid Passport',
    subtitle: 'Marcus Vance · Matching Portrait',
    category: 'passport',
    thumbnailUrl: SPECIMEN_ASSETS.passportClean,
    hasPortrait: true,
    expectedSignal: 'Nominal',
  },
  {
    id: 'tampered_passport',
    title: 'Tampered Passport',
    subtitle: 'Spliced Photo · Altered DOB · EXIF',
    category: 'passport',
    thumbnailUrl: SPECIMEN_ASSETS.passportClean,
    hasPortrait: true,
    expectedSignal: 'High Risk',
  },
  {
    id: 'forged_visa',
    title: 'Forged Entry Visa',
    subtitle: 'Fake Stamp Overlay · Canva EXIF',
    category: 'visa',
    thumbnailUrl: SPECIMEN_ASSETS.visaClean,
    hasPortrait: false,
    expectedSignal: 'Tampered',
  },
  {
    id: 'impersonation_passport',
    title: 'Identity Impersonation',
    subtitle: 'Valid Passport · Unmatched Face',
    category: 'passport',
    thumbnailUrl: SPECIMEN_ASSETS.passportClean,
    hasPortrait: true,
    expectedSignal: 'Face Mismatch',
  },
  {
    id: 'national_id_permit',
    title: 'National ID & Permit',
    subtitle: 'Elena Rostova · Class B Permit',
    category: 'national_id',
    thumbnailUrl: SPECIMEN_ASSETS.nationalIdClean,
    hasPortrait: false,
    expectedSignal: 'Standard ID',
  },
];

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

async function buildTamperedPassportJpeg(): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}> {
  const [baseImg, spliceImg] = await Promise.all([
    loadHtmlImage(SPECIMEN_ASSETS.passportClean),
    loadHtmlImage(SPECIMEN_ASSETS.travelerMismatch),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = baseImg.width;
  canvas.height = baseImg.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.drawImage(baseImg, 0, 0);

  // 1. Photo replacement splice onto the passport photo box (~37.3% to 55.1% X, ~36% to 65.5% Y)
  const px = Math.round(baseImg.width * 0.373);
  const py = Math.round(baseImg.height * 0.362);
  const pw = Math.round(baseImg.width * 0.178);
  const ph = Math.round(baseImg.height * 0.285);

  ctx.save();
  ctx.filter = 'contrast(1.12) saturate(0.92)';
  ctx.drawImage(spliceImg, 80, 40, spliceImg.width - 160, spliceImg.height - 120, px, py, pw, ph);
  ctx.restore();
  // Subtle splice border artifact
  ctx.strokeStyle = 'rgba(220, 226, 232, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);

  // 2. Modified Date of Birth (patch over 1992 with 1988 so VIZ contradicts MRZ)
  const dobX = Math.round(baseImg.width * 0.56);
  const dobY = Math.round(baseImg.height * 0.53);
  const dobW = Math.round(baseImg.width * 0.175);
  const dobH = Math.round(baseImg.height * 0.036);
  ctx.fillStyle = '#e7edf1';
  ctx.fillRect(dobX, dobY, dobW, dobH);
  ctx.fillStyle = '#111827';
  ctx.font = `600 ${Math.round(baseImg.height * 0.026)}px Arial, sans-serif`;
  ctx.fillText('14 MAY / MAI 1988', dobX + 2, dobY + Math.round(dobH * 0.78));

  const rawDataUrl = canvas.toDataURL('image/jpeg', 0.91);
  const rawBytes = base64ToUint8Array(rawDataUrl);
  const taintedBytes = injectJpegComment(rawBytes, 'Edited with Adobe Photoshop 25.4');
  const taintedBase64 = uint8ArrayToBase64(taintedBytes);
  return {
    dataUrl: `data:image/jpeg;base64,${taintedBase64}`,
    base64: taintedBase64,
    mimeType: 'image/jpeg',
    fileName: 'passport_mr8492014_edited.jpg',
  };
}

async function buildForgedVisaJpeg(): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}> {
  const baseImg = await loadHtmlImage(SPECIMEN_ASSETS.visaClean);
  const canvas = document.createElement('canvas');
  canvas.width = baseImg.width;
  canvas.height = baseImg.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.drawImage(baseImg, 0, 0);

  // Paint a synthetic digital vector entry stamp overlay in the middle-right area
  const cx = Math.round(baseImg.width * 0.61);
  const cy = Math.round(baseImg.height * 0.56);
  const r = Math.round(baseImg.width * 0.095);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.18);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#dc2626';
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(r * 0.22)}px sans-serif`;
  ctx.fillText('CLEARED ENTRY', 0, -r * 0.22);
  ctx.font = `700 ${Math.round(r * 0.26)}px monospace`;
  ctx.fillText('18 NOV 2026', 0, r * 0.14);
  ctx.font = `600 ${Math.round(r * 0.17)}px sans-serif`;
  ctx.fillText('PORT AUTHORITY', 0, r * 0.45);
  ctx.restore();

  const rawDataUrl = canvas.toDataURL('image/jpeg', 0.91);
  const rawBytes = base64ToUint8Array(rawDataUrl);
  const taintedBytes = injectJpegComment(rawBytes, 'Exported via Canva Pro Graphic Editor');
  const taintedBase64 = uint8ArrayToBase64(taintedBytes);
  return {
    dataUrl: `data:image/jpeg;base64,${taintedBase64}`,
    base64: taintedBase64,
    mimeType: 'image/jpeg',
    fileName: 'visa_vsa7739104_stamped.jpg',
  };
}

async function buildCleanPassportJpeg(): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}> {
  const baseImg = await loadHtmlImage(SPECIMEN_ASSETS.passportClean);
  const canvas = document.createElement('canvas');
  canvas.width = baseImg.width;
  canvas.height = baseImg.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.drawImage(baseImg, 0, 0);

  // Align MRZ line 2 check digits cleanly to valid ICAO 9303 modulo-10 values (920514 -> 1, 310514 -> 6)
  const mrzX = Math.round(baseImg.width * 0.365);
  const mrzY = Math.round(baseImg.height * 0.728);
  const mrzW = Math.round(baseImg.width * 0.545);
  const mrzH = Math.round(baseImg.height * 0.042);
  ctx.fillStyle = '#eff2f4';
  ctx.fillRect(mrzX, mrzY, mrzW, mrzH);
  ctx.fillStyle = '#182026';
  ctx.font = `500 ${Math.round(baseImg.height * 0.025)}px "IBM Plex Mono", "Courier New", monospace`;
  ctx.fillText(
    'MR84920147MER9205141M3105146<<<<<<<<<<<<<<04',
    mrzX + Math.round(baseImg.width * 0.008),
    mrzY + Math.round(mrzH * 0.72)
  );

  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const base64 = dataUrl.split(',')[1];
  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    fileName: 'passport_mr8492014_scanner.jpg',
  };
}

export async function loadPresetPayloads(presetId: string): Promise<{
  category: DocumentCategory;
  label: string;
  document: { dataUrl: string; base64: string; mimeType: string; fileName: string };
  portrait: { dataUrl: string; base64: string; mimeType: string; fileName: string } | null;
}> {
  switch (presetId) {
    case 'clean_passport': {
      const [doc, portrait] = await Promise.all([
        buildCleanPassportJpeg(),
        urlToImagePayload(SPECIMEN_ASSETS.travelerMatch, 'kiosk_portrait_live.jpg'),
      ]);
      return {
        category: 'passport',
        label: 'Valid Biometric Passport (Marcus Vance)',
        document: doc,
        portrait,
      };
    }
    case 'tampered_passport': {
      const [doc, portrait] = await Promise.all([
        buildTamperedPassportJpeg(),
        urlToImagePayload(SPECIMEN_ASSETS.travelerMatch, 'kiosk_portrait_live.jpg'),
      ]);
      return {
        category: 'passport',
        label: 'Suspected Tampered Passport (MR8492014)',
        document: doc,
        portrait,
      };
    }
    case 'forged_visa': {
      const doc = await buildForgedVisaJpeg();
      return {
        category: 'visa',
        label: 'Suspected Forged Entry Visa (VSA7739104)',
        document: doc,
        portrait: null,
      };
    }
    case 'impersonation_passport': {
      const [doc, portrait] = await Promise.all([
        buildCleanPassportJpeg(),
        urlToImagePayload(SPECIMEN_ASSETS.travelerMismatch, 'kiosk_portrait_impostor.jpg'),
      ]);
      return {
        category: 'passport',
        label: 'Identity Impersonation Check (MR8492014)',
        document: doc,
        portrait,
      };
    }
    case 'national_id_permit':
    default: {
      const doc = await urlToImagePayload(
        SPECIMEN_ASSETS.nationalIdClean,
        'national_id_nid402918k.jpg'
      );
      return {
        category: 'national_id',
        label: 'National Identity & Driving Permit (Elena Rostova)',
        document: doc,
        portrait: null,
      };
    }
  }
}

import type { ElaSummary } from './types.ts';

export interface ElaComputationResult {
  elaDataUrl: string;
  summary: ElaSummary;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for forensic analysis.'));
    img.src = src;
  });
}

export async function computeImageEla(imageSrc: string): Promise<ElaComputationResult> {
  const img = await loadImage(imageSrc);
  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvasA = document.createElement('canvas');
  canvasA.width = width;
  canvasA.height = height;
  const ctxA = canvasA.getContext('2d');
  if (!ctxA) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctxA.drawImage(img, 0, 0, width, height);
  const origData = ctxA.getImageData(0, 0, width, height);

  const recompressedUrl = canvasA.toDataURL('image/jpeg', 0.88);
  const recompressedImg = await loadImage(recompressedUrl);

  const canvasB = document.createElement('canvas');
  canvasB.width = width;
  canvasB.height = height;
  const ctxB = canvasB.getContext('2d');
  if (!ctxB) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctxB.drawImage(recompressedImg, 0, 0, width, height);
  const recompData = ctxB.getImageData(0, 0, width, height);

  const outData = ctxB.createImageData(width, height);
  const totalPixels = width * height;

  let diffSum = 0;
  let peakDiff = 0;
  let hotspotCount = 0;
  const quadSum = [0, 0, 0, 0]; // TL, TR, BL, BR
  const quadCount = [0, 0, 0, 0];

  const halfW = width / 2;
  const halfH = height / 2;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const dr = Math.abs(origData.data[idx] - recompData.data[idx]);
      const dg = Math.abs(origData.data[idx + 1] - recompData.data[idx + 1]);
      const db = Math.abs(origData.data[idx + 2] - recompData.data[idx + 2]);
      const avg = (dr + dg + db) / 3;

      diffSum += avg;
      if (avg > peakDiff) peakDiff = avg;
      if (avg > 12) hotspotCount += 1;

      const qIdx = (y < halfH ? 0 : 2) + (x < halfW ? 0 : 1);
      quadSum[qIdx] += avg;
      quadCount[qIdx] += 1;

      // Render high-contrast forensic heatmap (dark slate -> cobalt -> amber -> crimson)
      const amp = Math.min(255, Math.round(avg * 14));
      if (amp < 45) {
        outData.data[idx] = 15;
        outData.data[idx + 1] = 23 + Math.round(amp * 0.7);
        outData.data[idx + 2] = 42 + amp * 2;
      } else if (amp < 140) {
        outData.data[idx] = Math.round((amp - 45) * 2.4);
        outData.data[idx + 1] = 145;
        outData.data[idx + 2] = 220 - (amp - 45);
      } else {
        outData.data[idx] = 245;
        outData.data[idx + 1] = Math.max(30, 220 - (amp - 140) * 1.6);
        outData.data[idx + 2] = 38;
      }
      outData.data[idx + 3] = 255;
    }
  }

  ctxB.putImageData(outData, 0, 0);

  const meanDiff = diffSum / Math.max(1, totalPixels);
  const hotspotPercentage = (hotspotCount / Math.max(1, totalPixels)) * 100;

  const quadMeans = quadSum.map((s, i) => s / Math.max(1, quadCount[i]));
  const maxQuadIdx = quadMeans.indexOf(Math.max(...quadMeans));
  const quadLabels = [
    'Upper-left quadrant',
    'Upper-right quadrant',
    'Lower-left quadrant',
    'Lower-right quadrant',
  ];

  return {
    elaDataUrl: canvasB.toDataURL('image/png'),
    summary: {
      meanDiff: Number(meanDiff.toFixed(2)),
      peakDiff: Math.round(peakDiff),
      hotspotPercentage: Number(hotspotPercentage.toFixed(2)),
      suspiciousRegionLabel: hotspotPercentage >= 2.0 ? quadLabels[maxQuadIdx] : null,
    },
  };
}

export async function fileToImagePayload(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  const mimeType = file.type || 'image/jpeg';
  return {
    dataUrl: `data:${mimeType};base64,${base64}`,
    base64,
    mimeType,
    fileName: file.name,
  };
}

export async function urlToImagePayload(url: string, fileName: string): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Unable to load specimen asset: ${url}`);
  }
  const blob = await res.blob();
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  const mimeType = blob.type || 'image/jpeg';
  return {
    dataUrl: `data:${mimeType};base64,${base64}`,
    base64,
    mimeType,
    fileName,
  };
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const raw = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(raw);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

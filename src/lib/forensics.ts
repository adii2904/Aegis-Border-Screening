import type { MetadataForensics } from './types.ts';

const EDITING_SOFTWARE_SIGNATURES = [
  'Adobe Photoshop',
  'Photoshop',
  'GIMP',
  'Canva',
  'Lightroom',
  'Affinity Photo',
  'Pixelmator',
  'CorelDRAW',
  'PicsArt',
  'Snapseed',
  'Paint.NET',
  'ImageMagick',
  'Lavf',
];

function decodeAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i += 1) {
    const code = bytes[i];
    if (code === 0) break;
    if (code >= 32 && code <= 126) {
      out += String.fromCharCode(code);
    }
  }
  return out.trim();
}

function searchAsciiWindow(bytes: Uint8Array, needle: string): boolean {
  const target = needle.toLowerCase();
  const len = Math.min(bytes.length, 131072); // scan first 128KB metadata header region
  let ascii = '';
  for (let i = 0; i < len; i += 1) {
    const b = bytes[i];
    ascii += b >= 32 && b <= 126 ? String.fromCharCode(b).toLowerCase() : ' ';
  }
  return ascii.includes(target);
}

function extractReadableHeaderText(bytes: Uint8Array): string {
  const len = Math.min(bytes.length, 131072);
  let text = '';
  for (let i = 0; i < len; i += 1) {
    const b = bytes[i];
    text += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  return text;
}

export function parseJpegDimensions(bytes: Uint8Array): { width: number | null; height: number | null } {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { width: null, height: null };
  }
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // Skip padding FF bytes
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    // Standalone markers
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segmentLen < 2) break;

    // SOF0 (0xC0) or SOF2 (0xC2)
    if (marker === 0xc0 || marker === 0xc2) {
      if (offset + 8 < bytes.length) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        return { width, height };
      }
    }
    offset += 2 + segmentLen;
  }
  return { width: null, height: null };
}

export function extractJpegComments(bytes: Uint8Array): string[] {
  const comments: string[] = [];
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return comments;
  }
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xda) break; // SOS - compressed scan data begins
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segmentLen < 2) break;
    if (marker === 0xfe) {
      const comment = decodeAscii(bytes, offset + 4, segmentLen - 2);
      if (comment) comments.push(comment);
    }
    offset += 2 + segmentLen;
  }
  return comments;
}

export function parsePngDimensions(bytes: Uint8Array): { width: number | null; height: number | null } {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return { width: null, height: null };
  }
  const width =
    ((bytes[16] << 24) >>> 0) + (bytes[17] << 16) + (bytes[18] << 8) + bytes[19];
  const height =
    ((bytes[20] << 24) >>> 0) + (bytes[21] << 16) + (bytes[22] << 8) + bytes[23];
  return { width, height };
}

export function analyzeBinaryMetadata(params: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  sha256: string;
}): MetadataForensics {
  const { bytes, fileName, mimeType, sha256 } = params;

  const isJpeg = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng =
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;

  const dims = isJpeg
    ? parseJpegDimensions(bytes)
    : isPng
      ? parsePngDimensions(bytes)
      : { width: null, height: null };

  const comments = isJpeg ? extractJpegComments(bytes) : [];
  const jpegComment = comments.length > 0 ? comments.join(' | ') : null;

  const hasExif = searchAsciiWindow(bytes, 'Exif');
  const hasAdobeXmp =
    searchAsciiWindow(bytes, 'ns.adobe.com/xap') || searchAsciiWindow(bytes, 'Adobe XMP');

  const headerText = extractReadableHeaderText(bytes);
  let detectedSoftware: string | null = null;
  for (const sig of EDITING_SOFTWARE_SIGNATURES) {
    if (headerText.toLowerCase().includes(sig.toLowerCase())) {
      detectedSoftware = sig;
      break;
    }
  }

  // Extract simple camera make or datetime if present in ASCII EXIF
  const dateMatch = headerText.match(/\b(20\d{2}:\d{2}:\d{2}\s+\d{2}:\d{2}:\d{2})\b/);
  const exifDateTime = dateMatch ? dateMatch[1] : null;

  let exifMake: string | null = null;
  if (/canon/i.test(headerText)) exifMake = 'Canon';
  else if (/nikon/i.test(headerText)) exifMake = 'Nikon';
  else if (/sony/i.test(headerText)) exifMake = 'Sony';
  else if (/apple/i.test(headerText)) exifMake = 'Apple';
  else if (/epson/i.test(headerText)) exifMake = 'Epson Scanner';
  else if (/fujitsu/i.test(headerText)) exifMake = 'Fujitsu Scanner';

  const anomalies: string[] = [];
  if (detectedSoftware) {
    anomalies.push(`Image editor trace detected in file metadata: ${detectedSoftware}`);
  }
  if (hasAdobeXmp) {
    anomalies.push('Embedded Adobe XMP editing history packet present.');
  }
  if (jpegComment && /edited|modified|photoshop|tamper|gimp/i.test(jpegComment)) {
    anomalies.push(`Suspicious JPEG comment marker: "${jpegComment}"`);
  }
  if (isJpeg && !hasExif && !exifMake) {
    anomalies.push('Camera/scanner EXIF headers stripped (typical of re-saved or exported manipulation).');
  }
  if (dims.width && dims.height && (dims.width < 400 || dims.height < 280)) {
    anomalies.push(`Low scan resolution (${dims.width}×${dims.height}px) reduces microprint fidelity.`);
  }

  return {
    fileName,
    fileSizeBytes: bytes.length,
    mimeType,
    width: dims.width,
    height: dims.height,
    sha256,
    jpegComment,
    exifSoftware: detectedSoftware || (jpegComment ? `Comment: ${jpegComment}` : null),
    exifMake,
    exifDateTime,
    hasExif,
    hasAdobeXmp,
    suspiciousSoftwareDetected: detectedSoftware,
    anomalies,
  };
}

/**
 * Injects a JPEG COM (0xFE) metadata marker right after the SOI (0xFF 0xD8) marker.
 * Used to craft realistic metadata-tampered synthetic inspection specimens.
 */
export function injectJpegComment(jpegBytes: Uint8Array, comment: string): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }
  const encoder = new TextEncoder();
  const commentBytes = encoder.encode(comment);
  const segLen = commentBytes.length + 2;
  const out = new Uint8Array(jpegBytes.length + 2 + segLen);
  out[0] = 0xff;
  out[1] = 0xd8;
  out[2] = 0xff;
  out[3] = 0xfe;
  out[4] = (segLen >> 8) & 0xff;
  out[5] = segLen & 0xff;
  out.set(commentBytes, 6);
  out.set(jpegBytes.slice(2), 6 + commentBytes.length);
  return out;
}

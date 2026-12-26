import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBinaryMetadata,
  extractJpegComments,
  injectJpegComment,
  parsePngDimensions,
} from './forensics.ts';

test('parsePngDimensions reads IHDR width and height', () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // Width = 1280 (0x00000500), Height = 720 (0x000002D0)
  png.set([0x00, 0x00, 0x05, 0x00], 16);
  png.set([0x00, 0x00, 0x02, 0xd0], 20);
  assert.deepEqual(parsePngDimensions(png), { width: 1280, height: 720 });
});

test('injectJpegComment and analyzeBinaryMetadata flag Photoshop editing trace', () => {
  // Minimal valid JPEG SOI + SOF0 + EOI
  const minimalJpeg = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x03, 0x84, 0x04, 0xb0, 0x03, 0x01, 0x11, 0x00, // SOF0: 900x1200 -> 1200x900
    0xff, 0xd9, // EOI
  ]);

  const modified = injectJpegComment(minimalJpeg, 'Edited with Adobe Photoshop 25.4');
  const comments = extractJpegComments(modified);
  assert.equal(comments.length, 1);
  assert.match(comments[0], /Adobe Photoshop/);

  const metadata = analyzeBinaryMetadata({
    bytes: modified,
    fileName: 'passport_altered.jpg',
    mimeType: 'image/jpeg',
    sha256: 'deadbeef',
  });

  assert.equal(metadata.width, 1200);
  assert.equal(metadata.height, 900);
  assert.equal(metadata.suspiciousSoftwareDetected, 'Adobe Photoshop');
  assert.ok(metadata.anomalies.some((a) => a.includes('Adobe Photoshop')));
});

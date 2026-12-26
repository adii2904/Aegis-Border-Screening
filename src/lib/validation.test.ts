import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMrzCheckDigit,
  computeRiskAssessment,
  parseFlexibleDate,
  validateDocumentFields,
} from './validation.ts';
import type {
  ExtractedDocumentFields,
  Module3TamperingResult,
  Module4FaceResult,
  WatchlistEntry,
} from './types.ts';

const baseOcr: ExtractedDocumentFields = {
  detectedCategory: 'passport',
  fullName: 'MARCUS VANCE',
  surname: 'VANCE',
  givenNames: 'MARCUS',
  documentNumber: 'MR8492014',
  nationality: 'MERIDIAN',
  issuingCountry: 'MER',
  dateOfBirth: '14 MAY 1992',
  dateOfIssue: '14 MAY 2021',
  dateOfExpiry: '14 MAY 2031',
  gender: 'M',
  placeOfBirth: 'MERIDIA CITY',
  permitClass: '',
  visaNumber: '',
  visaType: '',
  entryValidation: '',
  stayDuration: '',
  validFrom: '',
  validUntil: '',
  mrzLine1: 'P<MERIVANCE<<MARCUS<<<<<<<<<<<<<<<<<<<<<<<<<',
  mrzLine2: '',
  extractionConfidence: 0.98,
  ocrNotes: '',
};

// Build valid MRZ line2 check digits dynamically for test fixture
function makeValidLine2(docNum: string, dobYYMMDD: string, sex: string, expYYMMDD: string): string {
  const d = docNum.padEnd(9, '<');
  const dCheck = computeMrzCheckDigit(d);
  const dobCheck = computeMrzCheckDigit(dobYYMMDD);
  const expCheck = computeMrzCheckDigit(expYYMMDD);
  return `${d}${dCheck}MER${dobYYMMDD}${dobCheck}${sex}${expYYMMDD}${expCheck}<<<<<<<<<<<<<<04`;
}

const nominalTampering: Module3TamperingResult = {
  tamperingDetected: false,
  tamperingScore: 4,
  signals: [],
  metadata: {
    fileName: 'scan.jpg',
    fileSizeBytes: 120000,
    mimeType: 'image/jpeg',
    width: 1200,
    height: 900,
    sha256: 'abc123',
    jpegComment: null,
    exifSoftware: null,
    exifMake: 'Fujitsu Scanner',
    exifDateTime: '2026:11:18 08:00:00',
    hasExif: true,
    hasAdobeXmp: false,
    suspiciousSoftwareDetected: null,
    anomalies: [],
  },
  elaSummary: { meanDiff: 2.1, peakDiff: 18, hotspotPercentage: 0.4, suspiciousRegionLabel: null },
};

const nominalFace: Module4FaceResult = {
  performed: true,
  matchStatus: 'match',
  similarityScore: 95,
  livenessCheck: 'pass',
  observations: ['Strong periocular and jawline alignment'],
  discrepancies: [],
};

test('computeMrzCheckDigit follows ICAO 9303 7-3-1 weights', () => {
  // Standard ICAO test vector: L898902C< -> 3, 740812 -> 2, 120415 -> 9
  assert.equal(computeMrzCheckDigit('L898902C<'), 3);
  assert.equal(computeMrzCheckDigit('740812'), 2);
  assert.equal(computeMrzCheckDigit('120415'), 9);
});

test('parseFlexibleDate parses bilingual passport dates and ISO dates', () => {
  assert.deepEqual(parseFlexibleDate('14 MAY / MAI 1992'), { year: 1992, month: 5, day: 14 });
  assert.deepEqual(parseFlexibleDate('2031-05-14'), { year: 2031, month: 5, day: 14 });
  assert.deepEqual(parseFlexibleDate('22 AUG 1995'), { year: 1995, month: 8, day: 22 });
});

test('validateDocumentFields passes clean passport with valid MRZ and clear risk score', () => {
  const ocr: ExtractedDocumentFields = {
    ...baseOcr,
    mrzLine2: makeValidLine2('MR8492014', '920514', 'M', '310514'),
  };
  const validation = validateDocumentFields(
    ocr,
    'passport',
    [],
    [],
    new Date('2026-11-18T12:00:00Z')
  );
  assert.equal(validation.overallStatus, 'valid');
  assert.equal(validation.mrzValid, true);
  assert.equal(validation.isExpired, false);

  const risk = computeRiskAssessment({
    validation,
    tampering: nominalTampering,
    faceVerification: nominalFace,
    elaSummary: nominalTampering.elaSummary,
    processingTimeMs: 1420,
  });
  assert.equal(risk.recommendedDecision, 'clear');
  assert.ok(risk.riskScore < 20);
});

test('validateDocumentFields flags tampered DOB where VIZ contradicts MRZ', () => {
  const ocr: ExtractedDocumentFields = {
    ...baseOcr,
    dateOfBirth: '14 MAY 1988', // altered visual DOB
    mrzLine2: makeValidLine2('MR8492014', '920514', 'M', '310514'), // original MRZ 1992
  };
  const validation = validateDocumentFields(
    ocr,
    'passport',
    [],
    [],
    new Date('2026-11-18T12:00:00Z')
  );
  assert.equal(validation.overallStatus, 'invalid');
  assert.equal(validation.mrzValid, false);
  const dobCheck = validation.checks.find((c) => c.id === 'viz-mrz-dob');
  assert.equal(dobCheck?.status, 'fail');
});

test('validateDocumentFields flags expired documents and watchlist matches', () => {
  const watchlist: WatchlistEntry[] = [
    {
      id: 'WL-901',
      documentNumber: 'MR8492014',
      fullName: 'MARCUS VANCE',
      nationality: 'MERIDIAN',
      reason: 'stolen_passport',
      severity: 'critical',
      addedAt: '2026-10-01T00:00:00Z',
      notes: 'Reported stolen at Meridia Central Station.',
    },
  ];
  const expiredOcr: ExtractedDocumentFields = {
    ...baseOcr,
    dateOfExpiry: '14 MAY 2025',
    mrzLine2: makeValidLine2('MR8492014', '920514', 'M', '250514'),
  };
  const validation = validateDocumentFields(
    expiredOcr,
    'passport',
    watchlist,
    [],
    new Date('2026-11-18T12:00:00Z')
  );
  assert.equal(validation.isExpired, true);
  assert.equal(validation.watchlistMatches.length, 1);

  const risk = computeRiskAssessment({
    validation,
    tampering: nominalTampering,
    faceVerification: nominalFace,
    elaSummary: nominalTampering.elaSummary,
    processingTimeMs: 1100,
  });
  assert.equal(risk.recommendedDecision, 'hold_escalate');
  assert.ok(risk.riskScore >= 65);
});

test('validateDocumentFields detects multiple identities using same document number', () => {
  const ocr: ExtractedDocumentFields = {
    ...baseOcr,
    fullName: 'ALEXANDER KERR',
    givenNames: 'ALEXANDER',
    surname: 'KERR',
    mrzLine2: makeValidLine2('MR8492014', '920514', 'M', '310514'),
  };
  const prior = [
    {
      id: 'SCR-1001',
      createdAt: '2026-11-17T08:00:00Z',
      ocr: { ...baseOcr },
    },
  ];
  const validation = validateDocumentFields(ocr, 'passport', [], prior);
  assert.equal(validation.watchlistMatches.length, 1);
  assert.equal(validation.watchlistMatches[0].matchedOn, 'duplicate_document_conflict');
});

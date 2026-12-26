import type {
  DocumentCategory,
  ElaSummary,
  ExtractedDocumentFields,
  Module2ValidationResult,
  Module3TamperingResult,
  Module4FaceResult,
  RiskLevel,
  RecommendedDecision,
  ScreeningRecord,
  ScreeningRiskAssessment,
  ValidationCheckResult,
  WatchlistEntry,
  WatchlistMatch,
} from './types.ts';

const MRZ_WEIGHTS = [7, 3, 1];

export function computeMrzCheckDigit(input: string): number {
  let sum = 0;
  const upper = input.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    const ch = upper[i];
    let val = 0;
    if (ch >= '0' && ch <= '9') {
      val = ch.charCodeAt(0) - 48;
    } else if (ch >= 'A' && ch <= 'Z') {
      val = ch.charCodeAt(0) - 55;
    } else {
      val = 0;
    }
    sum += val * MRZ_WEIGHTS[i % 3];
  }
  return sum % 10;
}

const MONTH_MAP: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  MAI: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

export interface ParsedDate {
  year: number;
  month: number;
  day: number;
}

export function parseFlexibleDate(raw: string): ParsedDate | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();

  // ISO YYYY-MM-DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return {
      year: Number(isoMatch[1]),
      month: Number(isoMatch[2]),
      day: Number(isoMatch[3]),
    };
  }

  // DD MMM YYYY or DD MMM / MMM YYYY (bilingual passport format like "14 MAY / MAI 1992")
  const textMatch = cleaned.match(/^(\d{1,2})\s+([A-Z]{3})(?:\s*\/\s*[A-Z]{3,4})?\s+(\d{4})$/);
  if (textMatch) {
    const month = MONTH_MAP[textMatch[2]];
    if (month) {
      return {
        year: Number(textMatch[3]),
        month,
        day: Number(textMatch[1]),
      };
    }
  }

  // DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmyMatch) {
    return {
      year: Number(dmyMatch[3]),
      month: Number(dmyMatch[2]),
      day: Number(dmyMatch[1]),
    };
  }

  return null;
}

export function formatParsedDateToYYMMDD(d: ParsedDate): string {
  const yy = String(d.year % 100).padStart(2, '0');
  const mm = String(d.month).padStart(2, '0');
  const dd = String(d.day).padStart(2, '0');
  return `${yy}${mm}${dd}`;
}

export function compareParsedDates(a: ParsedDate, b: ParsedDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

export function normalizeDocNumber(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export interface MrzVerificationReport {
  hasMrz: boolean;
  mrzValid: boolean | null;
  checks: ValidationCheckResult[];
}

export function verifyMrzAgainstOcr(
  ocr: ExtractedDocumentFields,
  category: DocumentCategory
): MrzVerificationReport {
  const l1 = (ocr.mrzLine1 || '').replace(/\s+/g, '').toUpperCase();
  const l2 = (ocr.mrzLine2 || '').replace(/\s+/g, '').toUpperCase();

  if (!l1 || !l2) {
    if (category === 'passport' || category === 'visa') {
      return {
        hasMrz: false,
        mrzValid: false,
        checks: [
          {
            id: 'mrz-presence',
            rule: 'ICAO 9303 Machine-Readable Zone',
            category: 'mrz',
            status: 'warn',
            detail: 'MRZ lines were not detected or unreadable on a document type that requires MRZ.',
          },
        ],
      };
    }
    return {
      hasMrz: false,
      mrzValid: null,
      checks: [
        {
          id: 'mrz-presence',
          rule: 'Machine-Readable Zone Check',
          category: 'mrz',
          status: 'pass',
          detail: 'Document category uses visual/barcode formatting without mandatory TD3 MRZ.',
        },
      ],
    };
  }

  const checks: ValidationCheckResult[] = [];
  let allPassed = true;

  // TD3 Passport (44 chars) or MRV-A Visa (44 chars) or MRV-B (36 chars)
  const paddedL2 = l2.padEnd(44, '<');
  const mrzDocNumRaw = paddedL2.slice(0, 9);
  const mrzDocCheck = paddedL2[9];
  const mrzDob = paddedL2.slice(13, 19);
  const mrzDobCheck = paddedL2[19];
  const mrzSex = paddedL2[20];
  const mrzExpiry = paddedL2.slice(21, 27);
  const mrzExpiryCheck = paddedL2[27];

  const docCheckValid =
    /^\d$/.test(mrzDocCheck) && computeMrzCheckDigit(mrzDocNumRaw) === Number(mrzDocCheck);
  if (!docCheckValid) allPassed = false;
  checks.push({
    id: 'mrz-doc-digit',
    rule: 'MRZ Document Number Check Digit',
    category: 'mrz',
    status: docCheckValid ? 'pass' : 'fail',
    detail: docCheckValid
      ? `Check digit ${mrzDocCheck} matches document field ${mrzDocNumRaw.replace(/</g, '')}.`
      : `Computed check digit ${computeMrzCheckDigit(mrzDocNumRaw)} does not match MRZ digit '${mrzDocCheck}'.`,
  });

  const dobCheckValid =
    /^\d{6}$/.test(mrzDob) &&
    /^\d$/.test(mrzDobCheck) &&
    computeMrzCheckDigit(mrzDob) === Number(mrzDobCheck);
  if (!dobCheckValid) allPassed = false;
  checks.push({
    id: 'mrz-dob-digit',
    rule: 'MRZ Date of Birth Check Digit',
    category: 'mrz',
    status: dobCheckValid ? 'pass' : 'fail',
    detail: dobCheckValid
      ? `DOB segment ${mrzDob} passes modulo-10 weight check (${mrzDobCheck}).`
      : `DOB segment '${mrzDob}' fails check digit '${mrzDobCheck}'.`,
  });

  const expCheckValid =
    /^\d{6}$/.test(mrzExpiry) &&
    /^\d$/.test(mrzExpiryCheck) &&
    computeMrzCheckDigit(mrzExpiry) === Number(mrzExpiryCheck);
  if (!expCheckValid) allPassed = false;
  checks.push({
    id: 'mrz-exp-digit',
    rule: 'MRZ Expiry Date Check Digit',
    category: 'mrz',
    status: expCheckValid ? 'pass' : 'fail',
    detail: expCheckValid
      ? `Expiry segment ${mrzExpiry} passes modulo-10 weight check (${mrzExpiryCheck}).`
      : `Expiry segment '${mrzExpiry}' fails check digit '${mrzExpiryCheck}'.`,
  });

  // Cross-check VIZ fields against MRZ fields
  const vizDocNum = normalizeDocNumber(ocr.documentNumber || ocr.visaNumber || '');
  const mrzDocNumClean = normalizeDocNumber(mrzDocNumRaw);
  if (vizDocNum && mrzDocNumClean) {
    const docMatches = vizDocNum === mrzDocNumClean;
    if (!docMatches) allPassed = false;
    checks.push({
      id: 'viz-mrz-docnum',
      rule: 'Visual vs. MRZ Document Number Consistency',
      category: 'consistency',
      status: docMatches ? 'pass' : 'fail',
      detail: docMatches
        ? `Printed document number (${vizDocNum}) matches MRZ (${mrzDocNumClean}).`
        : `Discrepancy: printed number '${vizDocNum}' differs from MRZ '${mrzDocNumClean}'.`,
    });
  }

  const parsedDob = parseFlexibleDate(ocr.dateOfBirth);
  if (parsedDob && /^\d{6}$/.test(mrzDob)) {
    const vizDobYYMMDD = formatParsedDateToYYMMDD(parsedDob);
    const dobMatches = vizDobYYMMDD === mrzDob;
    if (!dobMatches) allPassed = false;
    checks.push({
      id: 'viz-mrz-dob',
      rule: 'Visual vs. MRZ Date of Birth Consistency',
      category: 'consistency',
      status: dobMatches ? 'pass' : 'fail',
      detail: dobMatches
        ? `Visual DOB (${ocr.dateOfBirth}) aligns with MRZ (${mrzDob}).`
        : `Tampering indicator: visual DOB (${ocr.dateOfBirth} -> ${vizDobYYMMDD}) contradicts MRZ (${mrzDob}).`,
    });
  }

  const expiryRaw = ocr.dateOfExpiry || ocr.validUntil;
  const parsedExpiry = parseFlexibleDate(expiryRaw);
  if (parsedExpiry && /^\d{6}$/.test(mrzExpiry)) {
    const vizExpYYMMDD = formatParsedDateToYYMMDD(parsedExpiry);
    const expMatches = vizExpYYMMDD === mrzExpiry;
    if (!expMatches) allPassed = false;
    checks.push({
      id: 'viz-mrz-expiry',
      rule: 'Visual vs. MRZ Expiry Consistency',
      category: 'consistency',
      status: expMatches ? 'pass' : 'fail',
      detail: expMatches
        ? `Visual expiry (${expiryRaw}) aligns with MRZ (${mrzExpiry}).`
        : `Discrepancy: visual expiry (${expiryRaw} -> ${vizExpYYMMDD}) contradicts MRZ (${mrzExpiry}).`,
    });
  }

  if (ocr.gender && (mrzSex === 'M' || mrzSex === 'F' || mrzSex === '<')) {
    const vizSex = ocr.gender.trim().toUpperCase().slice(0, 1);
    if (vizSex === 'M' || vizSex === 'F') {
      const sexMatches = vizSex === mrzSex;
      if (!sexMatches) allPassed = false;
      checks.push({
        id: 'viz-mrz-sex',
        rule: 'Visual vs. MRZ Sex Marker Consistency',
        category: 'consistency',
        status: sexMatches ? 'pass' : 'fail',
        detail: sexMatches
          ? `Sex field (${vizSex}) matches MRZ marker (${mrzSex}).`
          : `Mismatch: visual sex (${vizSex}) differs from MRZ (${mrzSex}).`,
      });
    }
  }

  return {
    hasMrz: true,
    mrzValid: allPassed,
    checks,
  };
}

export function validateDocumentFields(
  ocr: ExtractedDocumentFields,
  category: DocumentCategory,
  watchlist: WatchlistEntry[],
  priorScreenings: Pick<ScreeningRecord, 'id' | 'ocr' | 'createdAt'>[],
  referenceDate: Date = new Date('2026-11-18T12:00:00Z')
): Module2ValidationResult {
  const checks: ValidationCheckResult[] = [];
  const watchlistMatches: WatchlistMatch[] = [];

  const refParsed: ParsedDate = {
    year: referenceDate.getUTCFullYear(),
    month: referenceDate.getUTCMonth() + 1,
    day: referenceDate.getUTCDate(),
  };

  // 1. Required fields completeness
  const primaryId = normalizeDocNumber(ocr.documentNumber || ocr.visaNumber || '');
  const hasName = Boolean((ocr.fullName || `${ocr.givenNames} ${ocr.surname}`).trim());
  if (!primaryId || !hasName) {
    checks.push({
      id: 'format-required',
      rule: 'Mandatory Identity Fields Completeness',
      category: 'format',
      status: 'fail',
      detail: `Missing required identifier (${!primaryId ? 'document/visa number' : 'holder name'}).`,
    });
  } else {
    checks.push({
      id: 'format-required',
      rule: 'Mandatory Identity Fields Completeness',
      category: 'format',
      status: 'pass',
      detail: `Extracted holder '${ocr.fullName || `${ocr.givenNames} ${ocr.surname}`}' and ID '${primaryId}'.`,
    });
  }

  // 2. Document Number format sanity
  if (primaryId) {
    const validFormat = /^[A-Z0-9]{6,14}$/.test(primaryId);
    checks.push({
      id: 'format-docnum',
      rule: 'Document Identifier Format Standard',
      category: 'format',
      status: validFormat ? 'pass' : 'warn',
      detail: validFormat
        ? `Identifier '${primaryId}' conforms to 6–14 alphanumeric character standard.`
        : `Identifier '${primaryId}' has unusual length or character structure.`,
    });
  }

  // 3. Expiry date check
  let isExpired = false;
  const expiryRaw = ocr.dateOfExpiry || ocr.validUntil;
  const parsedExpiry = parseFlexibleDate(expiryRaw);
  if (parsedExpiry) {
    if (compareParsedDates(parsedExpiry, refParsed) < 0) {
      isExpired = true;
      checks.push({
        id: 'expiry-status',
        rule: 'Document Validity & Expiration Window',
        category: 'expiry',
        status: 'fail',
        detail: `Document expired on ${expiryRaw} (prior to checkpoint date ${refParsed.year}-${String(refParsed.month).padStart(2, '0')}-${String(refParsed.day).padStart(2, '0')}).`,
      });
    } else {
      checks.push({
        id: 'expiry-status',
        rule: 'Document Validity & Expiration Window',
        category: 'expiry',
        status: 'pass',
        detail: `Document valid through ${expiryRaw}.`,
      });
    }
  } else {
    checks.push({
      id: 'expiry-status',
      rule: 'Document Validity & Expiration Window',
      category: 'expiry',
      status: 'warn',
      detail: `Could not parse expiry date '${expiryRaw || 'missing'}' for automated validity check.`,
    });
  }

  // 4. Issue vs Expiry chronology & DOB plausibility
  const parsedIssue = parseFlexibleDate(ocr.dateOfIssue || ocr.validFrom);
  if (parsedIssue && parsedExpiry && compareParsedDates(parsedIssue, parsedExpiry) >= 0) {
    checks.push({
      id: 'date-chronology',
      rule: 'Issue & Expiry Chronological Integrity',
      category: 'consistency',
      status: 'fail',
      detail: `Issue date (${ocr.dateOfIssue || ocr.validFrom}) is not earlier than expiry (${expiryRaw}).`,
    });
  }

  const parsedDob = parseFlexibleDate(ocr.dateOfBirth);
  if (parsedDob) {
    const futureDob = compareParsedDates(parsedDob, refParsed) >= 0;
    checks.push({
      id: 'dob-plausibility',
      rule: 'Holder Date of Birth Plausibility',
      category: 'consistency',
      status: futureDob ? 'fail' : 'pass',
      detail: futureDob
        ? `Date of birth (${ocr.dateOfBirth}) is in the future.`
        : `Date of birth (${ocr.dateOfBirth}) is chronologically valid.`,
    });
  }

  // 5. MRZ validation & VIZ cross-check
  const mrzReport = verifyMrzAgainstOcr(ocr, category);
  checks.push(...mrzReport.checks);

  // 6. Watchlist & Blacklist lookup
  const normalizedName = (ocr.fullName || `${ocr.givenNames} ${ocr.surname}`)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

  for (const entry of watchlist) {
    const entryDoc = normalizeDocNumber(entry.documentNumber);
    const entryName = entry.fullName.trim().toUpperCase().replace(/\s+/g, ' ');
    if (primaryId && entryDoc && primaryId === entryDoc) {
      watchlistMatches.push({
        entryId: entry.id,
        matchedOn: 'document_number',
        reason: entry.reason,
        severity: entry.severity,
        detail: `Document ${primaryId} matched watchlist record (${entry.reason.replace(/_/g, ' ')}): ${entry.notes}`,
      });
    } else if (normalizedName && entryName && normalizedName === entryName) {
      watchlistMatches.push({
        entryId: entry.id,
        matchedOn: 'identity_alias',
        reason: entry.reason,
        severity: entry.severity,
        detail: `Holder name '${ocr.fullName}' matched watchlist alert (${entry.reason.replace(/_/g, ' ')}): ${entry.notes}`,
      });
    }
  }

  // 7. Multiple identities using the same document number in prior screenings
  if (primaryId) {
    const conflictingPrior = priorScreenings.find((rec) => {
      const recDoc = normalizeDocNumber(rec.ocr.documentNumber || rec.ocr.visaNumber || '');
      const recName = (rec.ocr.fullName || `${rec.ocr.givenNames} ${rec.ocr.surname}`)
        .trim()
        .toUpperCase()
        .replace(/\s+/g, ' ');
      return recDoc === primaryId && recName && normalizedName && recName !== normalizedName;
    });

    if (conflictingPrior) {
      watchlistMatches.push({
        entryId: conflictingPrior.id,
        matchedOn: 'duplicate_document_conflict',
        reason: 'multi_identity_alert',
        severity: 'critical',
        detail: `Document ${primaryId} was previously screened under different identity '${conflictingPrior.ocr.fullName}' (Case ${conflictingPrior.id}).`,
      });
    }
  }

  checks.push({
    id: 'watchlist-lookup',
    rule: 'Watchlist, Blacklist & Multi-Identity Cross-Check',
    category: 'watchlist',
    status: watchlistMatches.length > 0 ? 'fail' : 'pass',
    detail:
      watchlistMatches.length > 0
        ? `${watchlistMatches.length} alert(s): ${watchlistMatches.map((m) => m.detail).join(' | ')}`
        : 'No matches against stolen, revoked, blacklisted, or duplicate-identity registries.',
  });

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    overallStatus: hasFail ? 'invalid' : hasWarn ? 'warnings' : 'valid',
    mrzValid: mrzReport.mrzValid,
    isExpired,
    watchlistMatches,
    checks,
  };
}

export function computeRiskAssessment(params: {
  validation: Module2ValidationResult;
  tampering: Module3TamperingResult;
  faceVerification: Module4FaceResult;
  elaSummary: ElaSummary | null;
  processingTimeMs: number;
}): ScreeningRiskAssessment {
  const { validation, tampering, faceVerification, elaSummary, processingTimeMs } = params;

  let score = 0;
  const drivers: string[] = [];

  // Module 2 contribution (up to 55 pts, watchlist critical can push straight to >=85)
  const failCount = validation.checks.filter((c) => c.status === 'fail').length;
  const warnCount = validation.checks.filter((c) => c.status === 'warn').length;
  score += Math.min(45, failCount * 22 + warnCount * 8);

  if (validation.isExpired) {
    drivers.push('document expired');
  }
  if (validation.mrzValid === false) {
    drivers.push('MRZ validation/consistency failure');
  }
  if (validation.watchlistMatches.length > 0) {
    const hasCritical = validation.watchlistMatches.some((m) => m.severity === 'critical');
    score += hasCritical ? 55 : 40;
    drivers.push('watchlist or multi-identity alert');
  }

  // Module 3 tampering contribution (up to 55 pts)
  const tamperContrib = Math.round(tampering.tamperingScore * 0.55);
  score += tamperContrib;
  if (tampering.tamperingDetected) {
    const activeVectors = tampering.signals
      .filter((s) => s.severity === 'medium' || s.severity === 'high')
      .map((s) => s.label.toLowerCase());
    if (activeVectors.length > 0) {
      drivers.push(`tampering signals (${activeVectors.join(', ')})`);
    } else {
      drivers.push('document tampering anomaly');
    }
  }
  if (tampering.metadata.suspiciousSoftwareDetected) {
    score += 15;
    drivers.push(`editing software signature (${tampering.metadata.suspiciousSoftwareDetected})`);
  }
  if (elaSummary && elaSummary.hotspotPercentage >= 3.5) {
    score += 10;
    drivers.push(`ELA compression hotspot (${elaSummary.hotspotPercentage.toFixed(1)}%)`);
  }

  // Module 4 face verification contribution (up to 50 pts)
  if (faceVerification.performed) {
    if (faceVerification.matchStatus === 'mismatch') {
      score += 48;
      drivers.push(`biometric face mismatch (${faceVerification.similarityScore}% similarity)`);
    } else if (faceVerification.matchStatus === 'inconclusive') {
      score += 20;
      drivers.push(`inconclusive face match (${faceVerification.similarityScore}%)`);
    }
    if (faceVerification.livenessCheck === 'fail') {
      score += 22;
      drivers.push('portrait presentation/spoof risk');
    }
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));

  let riskLevel: RiskLevel = 'low';
  let recommendedDecision: RecommendedDecision = 'clear';
  if (clampedScore >= 65) {
    riskLevel = 'critical';
    recommendedDecision = 'hold_escalate';
  } else if (clampedScore >= 40) {
    riskLevel = 'high';
    recommendedDecision = 'hold_escalate';
  } else if (clampedScore >= 20) {
    riskLevel = 'elevated';
    recommendedDecision = 'secondary_inspection';
  }

  const summary =
    drivers.length === 0
      ? 'All OCR, ICAO 9303 validation, tampering forensic, and biometric checks passed within nominal thresholds.'
      : `Elevated screening risk driven by ${drivers.join('; ')}.`;

  return {
    riskScore: clampedScore,
    riskLevel,
    recommendedDecision,
    summary,
    processingTimeMs,
  };
}

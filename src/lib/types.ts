export type DocumentCategory =
  | 'passport'
  | 'visa'
  | 'national_id'
  | 'driving_license'
  | 'permit';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export type TamperingVector =
  | 'photo_replacement'
  | 'text_manipulation'
  | 'stamp_forgery'
  | 'metadata_anomaly';

export type TamperingSeverity = 'none' | 'low' | 'medium' | 'high';

export type RiskLevel = 'low' | 'elevated' | 'high' | 'critical';

export type RecommendedDecision = 'clear' | 'secondary_inspection' | 'hold_escalate';

export type OfficerDecision = 'pending' | 'approved' | 'secondary' | 'detained';

export interface ExtractedDocumentFields {
  detectedCategory: DocumentCategory;
  fullName: string;
  surname: string;
  givenNames: string;
  documentNumber: string;
  nationality: string;
  issuingCountry: string;
  dateOfBirth: string;
  dateOfIssue: string;
  dateOfExpiry: string;
  gender: string;
  placeOfBirth: string;
  permitClass: string;
  visaNumber: string;
  visaType: string;
  entryValidation: string;
  stayDuration: string;
  validFrom: string;
  validUntil: string;
  mrzLine1: string;
  mrzLine2: string;
  extractionConfidence: number;
  ocrNotes: string;
}

export interface WatchlistEntry {
  id: string;
  documentNumber: string;
  fullName: string;
  nationality: string;
  reason: 'stolen_passport' | 'revoked_visa' | 'interpol_notice' | 'expired_blacklisted' | 'multi_identity_alert';
  severity: 'high' | 'critical';
  addedAt: string;
  notes: string;
}

export interface WatchlistMatch {
  entryId: string;
  matchedOn: 'document_number' | 'identity_alias' | 'duplicate_document_conflict';
  reason: string;
  severity: 'high' | 'critical';
  detail: string;
}

export interface ValidationCheckResult {
  id: string;
  rule: string;
  category: 'format' | 'expiry' | 'mrz' | 'consistency' | 'watchlist';
  status: CheckStatus;
  detail: string;
}

export interface Module2ValidationResult {
  overallStatus: 'valid' | 'warnings' | 'invalid';
  mrzValid: boolean | null;
  isExpired: boolean;
  watchlistMatches: WatchlistMatch[];
  checks: ValidationCheckResult[];
}

export interface TamperingRegionHint {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TamperingSignal {
  vector: TamperingVector;
  label: string;
  severity: TamperingSeverity;
  confidence: number;
  finding: string;
  regionHint?: TamperingRegionHint;
}

export interface MetadataForensics {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  width: number | null;
  height: number | null;
  sha256: string;
  jpegComment: string | null;
  exifSoftware: string | null;
  exifMake: string | null;
  exifDateTime: string | null;
  hasExif: boolean;
  hasAdobeXmp: boolean;
  suspiciousSoftwareDetected: string | null;
  anomalies: string[];
}

export interface ElaSummary {
  meanDiff: number;
  peakDiff: number;
  hotspotPercentage: number;
  suspiciousRegionLabel: string | null;
}

export interface Module3TamperingResult {
  tamperingDetected: boolean;
  tamperingScore: number;
  signals: TamperingSignal[];
  metadata: MetadataForensics;
  elaSummary: ElaSummary | null;
}

export interface Module4FaceResult {
  performed: boolean;
  matchStatus: 'match' | 'inconclusive' | 'mismatch' | 'not_applicable';
  similarityScore: number;
  livenessCheck: 'pass' | 'warn' | 'fail' | 'not_checked';
  observations: string[];
  discrepancies: string[];
}

export interface ScreeningRiskAssessment {
  riskScore: number;
  riskLevel: RiskLevel;
  recommendedDecision: RecommendedDecision;
  summary: string;
  processingTimeMs: number;
}

export interface ScreeningRecord {
  id: string;
  checkpointId: string;
  officerName: string;
  createdAt: string;
  documentType: DocumentCategory;
  documentLabel: string;
  documentPreviewUrl: string;
  portraitPreviewUrl: string | null;
  ocr: ExtractedDocumentFields;
  validation: Module2ValidationResult;
  tampering: Module3TamperingResult;
  faceVerification: Module4FaceResult;
  assessment: ScreeningRiskAssessment;
  officerDecision: OfficerDecision;
  officerNotes: string;
}

export interface AnalyzeScreeningRequest {
  documentType: DocumentCategory;
  documentLabel?: string;
  documentImageBase64: string;
  documentMimeType: string;
  documentFileName?: string;
  portraitImageBase64?: string | null;
  portraitMimeType?: string | null;
  checkpointId?: string;
  officerName?: string;
  elaSummary?: ElaSummary | null;
}

import fs from 'node:fs';
import path from 'node:path';
import type { OfficerDecision, ScreeningRecord, WatchlistEntry } from '../src/lib/types.ts';

interface PersistedData {
  screenings: ScreeningRecord[];
  watchlist: WatchlistEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'screening-store.json');

const SEED_WATCHLIST: WatchlistEntry[] = [
  {
    id: 'WL-2041',
    documentNumber: 'XP9034128',
    fullName: 'DARIUSZ KOWALSKI',
    nationality: 'POLAND',
    reason: 'stolen_passport',
    severity: 'critical',
    addedAt: '2026-10-14T09:15:00Z',
    notes: 'Reported stolen blank/issued booklet batch from Warsaw central registry.',
  },
  {
    id: 'WL-2042',
    documentNumber: 'VSA4401928',
    fullName: 'TARIQ AL-MANSOOR',
    nationality: 'JORDAN',
    reason: 'revoked_visa',
    severity: 'high',
    addedAt: '2026-11-02T14:30:00Z',
    notes: 'Multiple-entry business visa revoked following consulate discrepancy audit.',
  },
  {
    id: 'WL-2043',
    documentNumber: 'NID8831204',
    fullName: 'SERGEI VOLKOV',
    nationality: 'ALTURIA',
    reason: 'expired_blacklisted',
    severity: 'high',
    addedAt: '2026-09-21T11:00:00Z',
    notes: 'Document flagged for repeated altered DOB presentation at northern crossing.',
  },
  {
    id: 'WL-2044',
    documentNumber: 'BR7710293',
    fullName: 'LUCAS MENDES',
    nationality: 'BRAZIL',
    reason: 'interpol_notice',
    severity: 'critical',
    addedAt: '2026-11-10T16:45:00Z',
    notes: 'Active travel document invalidation notice.',
  },
];

const SEED_SCREENINGS: ScreeningRecord[] = [
  {
    id: 'SCR-88412',
    checkpointId: 'LHR-T3-B04',
    officerName: 'Insp. R. Chen',
    createdAt: '2026-11-18T05:12:00Z',
    documentType: 'passport',
    documentLabel: 'Diplomatic / Biometric Passport — Lane B04',
    documentPreviewUrl: '',
    portraitPreviewUrl: null,
    ocr: {
      detectedCategory: 'passport',
      fullName: 'CLAIRE MOREAU',
      surname: 'MOREAU',
      givenNames: 'CLAIRE',
      documentNumber: 'FR9920184',
      nationality: 'FRANCE',
      issuingCountry: 'FRA',
      dateOfBirth: '03 MAR 1989',
      dateOfIssue: '11 JUN 2022',
      dateOfExpiry: '11 JUN 2032',
      gender: 'F',
      placeOfBirth: 'LYON',
      permitClass: '',
      visaNumber: '',
      visaType: '',
      entryValidation: '',
      stayDuration: '',
      validFrom: '',
      validUntil: '',
      mrzLine1: 'P<FRAMOREAU<<CLAIRE<<<<<<<<<<<<<<<<<<<<<<<<<',
      mrzLine2: 'FR99201841FRA8903038F3206114<<<<<<<<<<<<<<02',
      extractionConfidence: 0.99,
      ocrNotes: 'Clear OCR-B MRZ and VIZ alignment.',
    },
    validation: {
      overallStatus: 'valid',
      mrzValid: true,
      isExpired: false,
      watchlistMatches: [],
      checks: [
        {
          id: 'format-required',
          rule: 'Mandatory Identity Fields Completeness',
          category: 'format',
          status: 'pass',
          detail: "Extracted holder 'CLAIRE MOREAU' and ID 'FR9920184'.",
        },
        {
          id: 'expiry-status',
          rule: 'Document Validity & Expiration Window',
          category: 'expiry',
          status: 'pass',
          detail: 'Document valid through 11 JUN 2032.',
        },
        {
          id: 'mrz-doc-digit',
          rule: 'MRZ Document Number Check Digit',
          category: 'mrz',
          status: 'pass',
          detail: 'All ICAO 9303 check digits verified.',
        },
      ],
    },
    tampering: {
      tamperingDetected: false,
      tamperingScore: 5,
      signals: [
        {
          vector: 'photo_replacement',
          label: 'Photo Replacement',
          severity: 'none',
          confidence: 96,
          finding: 'Consistent polycarbonate laser-engraved edges and uniform background grain.',
        },
        {
          vector: 'text_manipulation',
          label: 'Text Manipulation',
          severity: 'none',
          confidence: 95,
          finding: 'Uniform baseline kerning and intact guilloche security pattern behind text.',
        },
        {
          vector: 'stamp_forgery',
          label: 'Stamp Forgery Detection',
          severity: 'none',
          confidence: 94,
          finding: 'No anomalous digital stamp overlays detected.',
        },
        {
          vector: 'metadata_anomaly',
          label: 'Image Metadata Analysis',
          severity: 'none',
          confidence: 98,
          finding: 'Direct checkpoint scanner capture with no editing software signatures.',
        },
      ],
      metadata: {
        fileName: 'lhr_b04_fr9920184.jpg',
        fileSizeBytes: 482910,
        mimeType: 'image/jpeg',
        width: 1200,
        height: 900,
        sha256: '4b2f8c1e90a4d118c3b8e9a12d5432c8b0f4e2a1778c1d5e9f3a2b1c4d5e6f70',
        jpegComment: null,
        exifSoftware: null,
        exifMake: 'Fujitsu Scanner',
        exifDateTime: '2026:11:18 05:11:58',
        hasExif: true,
        hasAdobeXmp: false,
        suspiciousSoftwareDetected: null,
        anomalies: [],
      },
      elaSummary: { meanDiff: 1.8, peakDiff: 14, hotspotPercentage: 0.3, suspiciousRegionLabel: null },
    },
    faceVerification: {
      performed: true,
      matchStatus: 'match',
      similarityScore: 96,
      livenessCheck: 'pass',
      observations: [
        'Interpupillary ratio and nasal bridge geometry match passport portrait.',
        'Natural specular reflections and skin micro-texture consistent with live kiosk capture.',
      ],
      discrepancies: [],
    },
    assessment: {
      riskScore: 4,
      riskLevel: 'low',
      recommendedDecision: 'clear',
      summary: 'All OCR, ICAO 9303 validation, tampering forensic, and biometric checks passed within nominal thresholds.',
      processingTimeMs: 1840,
    },
    officerDecision: 'approved',
    officerNotes: 'Cleared at primary kiosk.',
  },
  {
    id: 'SCR-88409',
    checkpointId: 'JFK-T4-A12',
    officerName: 'Off. M. Alvarez',
    createdAt: '2026-11-18T04:48:00Z',
    documentType: 'visa',
    documentLabel: 'Entry Visa — Altered Stamp & Metadata',
    documentPreviewUrl: '',
    portraitPreviewUrl: null,
    ocr: {
      detectedCategory: 'visa',
      fullName: 'TARIQ AL-MANSOOR',
      surname: 'AL-MANSOOR',
      givenNames: 'TARIQ',
      documentNumber: 'VSA4401928',
      nationality: 'JORDAN',
      issuingCountry: 'MER',
      dateOfBirth: '19 SEP 1984',
      dateOfIssue: '10 AUG 2026',
      dateOfExpiry: '10 AUG 2027',
      gender: 'M',
      placeOfBirth: 'AMMAN',
      permitClass: '',
      visaNumber: 'VSA4401928',
      visaType: 'MULTIPLE ENTRY BUSINESS',
      entryValidation: 'multiple',
      stayDuration: '90 DAYS',
      validFrom: '10 AUG 2026',
      validUntil: '10 AUG 2027',
      mrzLine1: 'VSTRPMERIDIAN<<AL<MANSOOR<<TARIQ<<<<<<<<<<<<',
      mrzLine2: 'VSA4401928<4JOR8409193M2708106<<<<<<<<<<<<02',
      extractionConfidence: 0.94,
      ocrNotes: 'Red entry stamp ink edge exhibits sharp digital aliasing.',
    },
    validation: {
      overallStatus: 'invalid',
      mrzValid: true,
      isExpired: false,
      watchlistMatches: [
        {
          entryId: 'WL-2042',
          matchedOn: 'document_number',
          reason: 'revoked_visa',
          severity: 'high',
          detail: 'Document VSA4401928 matched watchlist record (revoked visa): Multiple-entry business visa revoked following consulate discrepancy audit.',
        },
      ],
      checks: [
        {
          id: 'watchlist-lookup',
          rule: 'Watchlist, Blacklist & Multi-Identity Cross-Check',
          category: 'watchlist',
          status: 'fail',
          detail: 'Visa VSA4401928 flagged as revoked in consulate registry.',
        },
      ],
    },
    tampering: {
      tamperingDetected: true,
      tamperingScore: 78,
      signals: [
        {
          vector: 'photo_replacement',
          label: 'Photo Replacement',
          severity: 'none',
          confidence: 88,
          finding: 'Visa portrait photo appears integrated with security backing.',
        },
        {
          vector: 'text_manipulation',
          label: 'Text Manipulation',
          severity: 'medium',
          confidence: 76,
          finding: 'Stay duration numerals show minor compression halo compared to adjacent header.',
        },
        {
          vector: 'stamp_forgery',
          label: 'Stamp Forgery Detection',
          severity: 'high',
          confidence: 92,
          finding: 'Entry stamp exhibits uniform digital RGB ink saturation without paper fiber bleed.',
        },
        {
          vector: 'metadata_anomaly',
          label: 'Image Metadata Analysis',
          severity: 'high',
          confidence: 95,
          finding: 'Adobe Photoshop signature detected in image metadata header.',
        },
      ],
      metadata: {
        fileName: 'visa_scan_upload.jpg',
        fileSizeBytes: 312400,
        mimeType: 'image/jpeg',
        width: 1120,
        height: 840,
        sha256: '91e7a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f',
        jpegComment: 'Edited with Adobe Photoshop 25.4',
        exifSoftware: 'Adobe Photoshop',
        exifMake: null,
        exifDateTime: null,
        hasExif: false,
        hasAdobeXmp: true,
        suspiciousSoftwareDetected: 'Adobe Photoshop',
        anomalies: [
          'Image editor trace detected in file metadata: Adobe Photoshop',
          'Embedded Adobe XMP editing history packet present.',
        ],
      },
      elaSummary: {
        meanDiff: 9.4,
        peakDiff: 74,
        hotspotPercentage: 6.2,
        suspiciousRegionLabel: 'Lower-right stamp quadrant',
      },
    },
    faceVerification: {
      performed: false,
      matchStatus: 'not_applicable',
      similarityScore: 0,
      livenessCheck: 'not_checked',
      observations: ['No live kiosk portrait attached to remote pre-clearance submission.'],
      discrepancies: [],
    },
    assessment: {
      riskScore: 92,
      riskLevel: 'critical',
      recommendedDecision: 'hold_escalate',
      summary: 'Elevated screening risk driven by watchlist or multi-identity alert; tampering signals (text manipulation, stamp forgery detection, image metadata analysis); editing software signature (Adobe Photoshop).',
      processingTimeMs: 2150,
    },
    officerDecision: 'detained',
    officerNotes: 'Escalated to fraud unit; physical stamp absent under UV inspection.',
  },
];

class ScreeningStore {
  private screenings: ScreeningRecord[] = [];
  private watchlist: WatchlistEntry[] = [];

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedData;
        if (Array.isArray(parsed.screenings) && Array.isArray(parsed.watchlist)) {
          this.screenings = parsed.screenings;
          this.watchlist = parsed.watchlist;
          return;
        }
      }
    } catch {
      // Fallback to deterministic seed
    }
    this.screenings = [...SEED_SCREENINGS];
    this.watchlist = [...SEED_WATCHLIST];
    this.save();
  }

  private save() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const payload: PersistedData = {
        screenings: this.screenings.slice(0, 60),
        watchlist: this.watchlist,
      };
      fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2), 'utf-8');
    } catch {
      // Non-fatal in ephemeral containers
    }
  }

  getScreenings(): ScreeningRecord[] {
    return this.screenings;
  }

  addScreening(record: ScreeningRecord): ScreeningRecord {
    this.screenings = [record, ...this.screenings];
    this.save();
    return record;
  }

  updateDecision(id: string, officerDecision: OfficerDecision, officerNotes: string): ScreeningRecord | null {
    const idx = this.screenings.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    const updated: ScreeningRecord = {
      ...this.screenings[idx],
      officerDecision,
      officerNotes,
    };
    this.screenings[idx] = updated;
    this.save();
    return updated;
  }

  getWatchlist(): WatchlistEntry[] {
    return this.watchlist;
  }

  addWatchlistEntry(entry: Omit<WatchlistEntry, 'id' | 'addedAt'>): WatchlistEntry {
    const created: WatchlistEntry = {
      ...entry,
      id: `WL-${Math.floor(1000 + Math.random() * 9000)}`,
      addedAt: new Date().toISOString(),
    };
    this.watchlist = [created, ...this.watchlist];
    this.save();
    return created;
  }

  removeWatchlistEntry(id: string): boolean {
    const before = this.watchlist.length;
    this.watchlist = this.watchlist.filter((w) => w.id !== id);
    if (this.watchlist.length !== before) {
      this.save();
      return true;
    }
    return false;
  }
}

export const screeningStore = new ScreeningStore();

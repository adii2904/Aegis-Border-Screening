import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  DocumentCategory,
  ElaSummary,
  ExtractedDocumentFields,
  MetadataForensics,
  Module4FaceResult,
  TamperingSignal,
} from '../src/lib/types.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface GeminiScreeningOutput {
  ocr: ExtractedDocumentFields;
  tamperingScore: number;
  tamperingDetected: boolean;
  signals: TamperingSignal[];
  faceVerification: Module4FaceResult;
}

const SCREENING_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    ocr: {
      type: Type.OBJECT,
      properties: {
        detectedCategory: {
          type: Type.STRING,
          description: "One of: passport, visa, national_id, driving_license, permit",
        },
        fullName: { type: Type.STRING },
        surname: { type: Type.STRING },
        givenNames: { type: Type.STRING },
        documentNumber: { type: Type.STRING },
        nationality: { type: Type.STRING },
        issuingCountry: { type: Type.STRING },
        dateOfBirth: { type: Type.STRING, description: "Exact visual printed DOB text" },
        dateOfIssue: { type: Type.STRING },
        dateOfExpiry: { type: Type.STRING, description: "Exact visual printed expiry date text" },
        gender: { type: Type.STRING },
        placeOfBirth: { type: Type.STRING },
        permitClass: { type: Type.STRING },
        visaNumber: { type: Type.STRING },
        visaType: { type: Type.STRING },
        entryValidation: { type: Type.STRING },
        stayDuration: { type: Type.STRING },
        validFrom: { type: Type.STRING },
        validUntil: { type: Type.STRING },
        mrzLine1: { type: Type.STRING, description: "Exact first MRZ line if present, else empty string" },
        mrzLine2: { type: Type.STRING, description: "Exact second MRZ line if present, else empty string" },
        extractionConfidence: { type: Type.NUMBER, description: "0.0 to 1.0" },
        ocrNotes: { type: Type.STRING },
      },
      required: [
        'detectedCategory',
        'fullName',
        'documentNumber',
        'dateOfBirth',
        'dateOfExpiry',
        'mrzLine1',
        'mrzLine2',
        'extractionConfidence',
      ],
    },
    tamperingAssessment: {
      type: Type.OBJECT,
      properties: {
        tamperingDetected: { type: Type.BOOLEAN },
        tamperingScore: {
          type: Type.NUMBER,
          description: "0 to 100 risk score representing likelihood of physical or digital alteration",
        },
        photoReplacement: {
          type: Type.OBJECT,
          properties: {
            severity: { type: Type.STRING, description: "none, low, medium, or high" },
            confidence: { type: Type.NUMBER, description: "0 to 100" },
            finding: { type: Type.STRING },
            hasRegionHint: { type: Type.BOOLEAN },
            x: { type: Type.NUMBER, description: "0-100 percentage left coordinate if suspicious" },
            y: { type: Type.NUMBER, description: "0-100 percentage top coordinate if suspicious" },
            w: { type: Type.NUMBER, description: "0-100 percentage width if suspicious" },
            h: { type: Type.NUMBER, description: "0-100 percentage height if suspicious" },
          },
          required: ['severity', 'confidence', 'finding', 'hasRegionHint'],
        },
        textManipulation: {
          type: Type.OBJECT,
          properties: {
            severity: { type: Type.STRING, description: "none, low, medium, or high" },
            confidence: { type: Type.NUMBER, description: "0 to 100" },
            finding: { type: Type.STRING },
            hasRegionHint: { type: Type.BOOLEAN },
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            w: { type: Type.NUMBER },
            h: { type: Type.NUMBER },
          },
          required: ['severity', 'confidence', 'finding', 'hasRegionHint'],
        },
        stampForgery: {
          type: Type.OBJECT,
          properties: {
            severity: { type: Type.STRING, description: "none, low, medium, or high" },
            confidence: { type: Type.NUMBER, description: "0 to 100" },
            finding: { type: Type.STRING },
            hasRegionHint: { type: Type.BOOLEAN },
            x: { type: Type.NUMBER },
            y: { type: Type.NUMBER },
            w: { type: Type.NUMBER },
            h: { type: Type.NUMBER },
          },
          required: ['severity', 'confidence', 'finding', 'hasRegionHint'],
        },
      },
      required: ['tamperingDetected', 'tamperingScore', 'photoReplacement', 'textManipulation', 'stampForgery'],
    },
    faceVerification: {
      type: Type.OBJECT,
      properties: {
        performed: { type: Type.BOOLEAN },
        matchStatus: {
          type: Type.STRING,
          description: "match, inconclusive, mismatch, or not_applicable",
        },
        similarityScore: { type: Type.NUMBER, description: "0 to 100" },
        livenessCheck: { type: Type.STRING, description: "pass, warn, fail, or not_checked" },
        observations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        discrepancies: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['performed', 'matchStatus', 'similarityScore', 'livenessCheck', 'observations', 'discrepancies'],
    },
  },
  required: ['ocr', 'tamperingAssessment', 'faceVerification'],
};

function sanitizeCategory(raw: string, fallback: DocumentCategory): DocumentCategory {
  const norm = (raw || '').toLowerCase().trim();
  if (norm === 'passport' || norm === 'visa' || norm === 'national_id' || norm === 'driving_license' || norm === 'permit') {
    return norm;
  }
  return fallback;
}

function sanitizeSeverity(raw: string): 'none' | 'low' | 'medium' | 'high' {
  const norm = (raw || '').toLowerCase().trim();
  if (norm === 'low' || norm === 'medium' || norm === 'high') return norm;
  return 'none';
}

export async function runMultimodalDocumentScreening(params: {
  documentType: DocumentCategory;
  documentBase64: string;
  documentMimeType: string;
  portraitBase64?: string | null;
  portraitMimeType?: string | null;
  metadata: MetadataForensics;
  elaSummary: ElaSummary | null;
}): Promise<GeminiScreeningOutput> {
  const ai = getAiClient();

  const hasPortrait = Boolean(params.portraitBase64 && params.portraitMimeType);

  const systemInstruction = [
    'You are an expert forensic border document examiner and biometric verification engine.',
    'Examine the provided travel/identity document image (Image 1) and, if provided, the live checkpoint traveler portrait (Image 2).',
    'Perform three precise tasks:',
    '1. OCR EXTRACTION: Transcribe all printed visual fields verbatim (do NOT auto-correct visual fields to match MRZ — if the printed DOB says 1988 while the MRZ says 920514, transcribe BOTH accurately so downstream cross-checks catch the tampering). Transcribe MRZ lines character-for-character including "<" fillers.',
    '2. TAMPERING FORENSICS: Carefully inspect Image 1 for physical or digital alteration:',
    '   - Photo Replacement: Check for pasted portrait edges, sharp rectangular halos, lighting direction mismatch, different noise grain or color temperature on the face photo versus the card background, or occluded security watermarks.',
    '   - Text Manipulation: Check for mismatched font family, thicker/blurred digits, misaligned baselines, white/gray rectangular patch masking behind dates/names, or broken guilloche wave patterns around DOB, Name, Document Number, or Expiry.',
    '   - Stamp Forgery: Check entry/exit stamps or official seals for unnatural uniform digital vector colors, copy-paste duplication, clipped borders, or pixelation inconsistent with surrounding paper.',
    '   Provide percentage regionHint coordinates (x, y, w, h in 0-100) whenever severity is medium or high.',
    '3. FACE VERIFICATION: If Image 2 (live traveler portrait) is present, compare the face on Image 1 against Image 2. Evaluate facial bone structure, inter-ocular distance, brow ridge, nose bridge, lip shape, chin/jawline, hairline, and age consistency. Return matchStatus="match" with similarityScore 80-99 only when clearly the same person; return "mismatch" with similarityScore 5-45 when clearly different individuals; return "inconclusive" if blurry/obscured. If Image 2 is absent, set performed=false and matchStatus="not_applicable".',
  ].join('\n');

  const contextLines = [
    `Expected Document Type Hint: ${params.documentType}`,
    `Binary Metadata Summary: ${params.metadata.width ?? '?'}x${params.metadata.height ?? '?'}px, mime=${params.metadata.mimeType}, hasExif=${params.metadata.hasExif}, suspiciousSoftware=${params.metadata.suspiciousSoftwareDetected ?? 'none'}, jpegComment=${params.metadata.jpegComment ?? 'none'}`,
    params.elaSummary
      ? `Error Level Analysis (ELA) Summary: meanDiff=${params.elaSummary.meanDiff.toFixed(2)}, peakDiff=${params.elaSummary.peakDiff}, hotspotPercentage=${params.elaSummary.hotspotPercentage.toFixed(2)}%, region=${params.elaSummary.suspiciousRegionLabel ?? 'none'}`
      : 'Error Level Analysis (ELA) Summary: not supplied',
    hasPortrait
      ? 'Image 1 is the identity document. Image 2 is the live traveler portrait at the checkpoint kiosk. Perform full Face Verification between Image 1 and Image 2.'
      : 'Only Image 1 (identity document) is provided. Set faceVerification.performed = false and matchStatus = "not_applicable".',
  ].join('\n');

  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [
    {
      inlineData: {
        mimeType: params.documentMimeType,
        data: params.documentBase64,
      },
    },
  ];

  if (hasPortrait && params.portraitBase64 && params.portraitMimeType) {
    parts.push({
      inlineData: {
        mimeType: params.portraitMimeType,
        data: params.portraitBase64,
      },
    });
  }

  parts.push({ text: contextLines });

  const modelPlan = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown = null;
  for (let attempt = 0; attempt < modelPlan.length; attempt += 1) {
    const model = modelPlan[attempt];
    const timeoutMs = attempt === 0 ? 12000 : 25000;
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: SCREENING_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        }),
        new Promise<never>((_resolve, reject) =>
          setTimeout(
            () => reject(new Error(`Model ${model} timed out after ${timeoutMs}ms (503 UNAVAILABLE)`)),
            timeoutMs
          )
        ),
      ]);

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Model returned an empty screening response.');
      }

      const parsed = JSON.parse(rawText);
      const rawOcr = parsed.ocr ?? {};
      const ocr: ExtractedDocumentFields = {
        detectedCategory: sanitizeCategory(rawOcr.detectedCategory, params.documentType),
        fullName: String(rawOcr.fullName ?? '').trim(),
        surname: String(rawOcr.surname ?? '').trim(),
        givenNames: String(rawOcr.givenNames ?? '').trim(),
        documentNumber: String(rawOcr.documentNumber ?? '').trim(),
        nationality: String(rawOcr.nationality ?? '').trim(),
        issuingCountry: String(rawOcr.issuingCountry ?? '').trim(),
        dateOfBirth: String(rawOcr.dateOfBirth ?? '').trim(),
        dateOfIssue: String(rawOcr.dateOfIssue ?? '').trim(),
        dateOfExpiry: String(rawOcr.dateOfExpiry ?? '').trim(),
        gender: String(rawOcr.gender ?? '').trim(),
        placeOfBirth: String(rawOcr.placeOfBirth ?? '').trim(),
        permitClass: String(rawOcr.permitClass ?? '').trim(),
        visaNumber: String(rawOcr.visaNumber ?? '').trim(),
        visaType: String(rawOcr.visaType ?? '').trim(),
        entryValidation: String(rawOcr.entryValidation ?? '').trim(),
        stayDuration: String(rawOcr.stayDuration ?? '').trim(),
        validFrom: String(rawOcr.validFrom ?? '').trim(),
        validUntil: String(rawOcr.validUntil ?? '').trim(),
        mrzLine1: String(rawOcr.mrzLine1 ?? '').trim(),
        mrzLine2: String(rawOcr.mrzLine2 ?? '').trim(),
        extractionConfidence:
          typeof rawOcr.extractionConfidence === 'number'
            ? Math.max(0, Math.min(1, rawOcr.extractionConfidence))
            : 0.9,
        ocrNotes: String(rawOcr.ocrNotes ?? '').trim(),
      };

      const t = parsed.tamperingAssessment ?? {};
      const buildSignal = (
        vector: TamperingSignal['vector'],
        label: string,
        rawSig: Record<string, unknown> | undefined
      ): TamperingSignal => {
        const sev = sanitizeSeverity(String(rawSig?.severity ?? 'none'));
        const hasHint =
          Boolean(rawSig?.hasRegionHint) &&
          typeof rawSig?.x === 'number' &&
          typeof rawSig?.y === 'number' &&
          typeof rawSig?.w === 'number' &&
          typeof rawSig?.h === 'number';
        return {
          vector,
          label,
          severity: sev,
          confidence: Math.max(0, Math.min(100, Math.round(Number(rawSig?.confidence ?? 85)))),
          finding: String(rawSig?.finding ?? 'No manipulation indicators observed.'),
          ...(hasHint
            ? {
                regionHint: {
                  label,
                  x: Math.max(0, Math.min(95, Number(rawSig?.x))),
                  y: Math.max(0, Math.min(95, Number(rawSig?.y))),
                  w: Math.max(5, Math.min(100, Number(rawSig?.w))),
                  h: Math.max(5, Math.min(100, Number(rawSig?.h))),
                },
              }
            : {}),
        };
      };

      const signals: TamperingSignal[] = [
        buildSignal('photo_replacement', 'Photo Replacement', t.photoReplacement),
        buildSignal('text_manipulation', 'Text Manipulation', t.textManipulation),
        buildSignal('stamp_forgery', 'Stamp Forgery Detection', t.stampForgery),
        {
          vector: 'metadata_anomaly',
          label: 'Image Metadata Analysis',
          severity: params.metadata.suspiciousSoftwareDetected
            ? 'high'
            : params.metadata.anomalies.length > 0
              ? 'low'
              : 'none',
          confidence: params.metadata.suspiciousSoftwareDetected ? 96 : 90,
          finding:
            params.metadata.anomalies.length > 0
              ? params.metadata.anomalies.join(' ')
              : 'No editing software signatures or structural metadata anomalies detected.',
        },
      ];

      let tamperingScore = Math.max(0, Math.min(100, Math.round(Number(t.tamperingScore ?? 0))));
      if (params.metadata.suspiciousSoftwareDetected && tamperingScore < 65) {
        tamperingScore = Math.max(tamperingScore, 68);
      }
      if (params.elaSummary && params.elaSummary.hotspotPercentage >= 4.0 && tamperingScore < 55) {
        tamperingScore = Math.max(tamperingScore, 58);
      }
      const tamperingDetected =
        Boolean(t.tamperingDetected) ||
        tamperingScore >= 35 ||
        signals.some((s) => s.severity === 'medium' || s.severity === 'high');

      const rawFace = parsed.faceVerification ?? {};
      const matchStatusRaw = String(rawFace.matchStatus ?? 'not_applicable').toLowerCase();
      const matchStatus: Module4FaceResult['matchStatus'] =
        !hasPortrait
          ? 'not_applicable'
          : matchStatusRaw === 'match' || matchStatusRaw === 'inconclusive' || matchStatusRaw === 'mismatch'
            ? matchStatusRaw
            : 'inconclusive';

      const livenessRaw = String(rawFace.livenessCheck ?? 'not_checked').toLowerCase();
      const livenessCheck: Module4FaceResult['livenessCheck'] =
        !hasPortrait
          ? 'not_checked'
          : livenessRaw === 'pass' || livenessRaw === 'warn' || livenessRaw === 'fail'
            ? livenessRaw
            : 'pass';

      const faceVerification: Module4FaceResult = {
        performed: hasPortrait,
        matchStatus,
        similarityScore: hasPortrait
          ? Math.max(0, Math.min(100, Math.round(Number(rawFace.similarityScore ?? 0))))
          : 0,
        livenessCheck,
        observations: Array.isArray(rawFace.observations)
          ? rawFace.observations.map((x: unknown) => String(x))
          : [],
        discrepancies: Array.isArray(rawFace.discrepancies)
          ? rawFace.discrepancies.map((x: unknown) => String(x))
          : [],
      };

      return {
        ocr,
        tamperingScore,
        tamperingDetected,
        signals,
        faceVerification,
      };
    } catch (err) {
      lastError = err;
      if (attempt < modelPlan.length - 1) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini screening request failed.');
}

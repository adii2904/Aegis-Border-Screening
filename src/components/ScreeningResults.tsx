import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Fingerprint,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { OfficerDecision, ScreeningRecord } from '../lib/types.ts';

interface ScreeningResultsProps {
  record: ScreeningRecord;
  onUpdateDecision: (id: string, decision: OfficerDecision, notes: string) => Promise<void>;
}

type ResultTab = 'ocr' | 'validation' | 'tampering' | 'face';

export const ScreeningResults: React.FC<ScreeningResultsProps> = ({
  record,
  onUpdateDecision,
}) => {
  const [activeTab, setActiveTab] = useState<ResultTab>('ocr');
  const [notes, setNotes] = useState(record.officerNotes || '');
  const [savingDecision, setSavingDecision] = useState(false);

  const { ocr, validation, tampering, faceVerification, assessment } = record;

  const decisionConfig = {
    clear: {
      label: 'Clear for Entry',
      tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      scoreTone: 'text-emerald-700',
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />,
    },
    secondary_inspection: {
      label: 'Secondary Inspection',
      tone: 'bg-amber-50 border-amber-200 text-amber-900',
      scoreTone: 'text-amber-700',
      icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
    },
    hold_escalate: {
      label: 'Hold & Escalate',
      tone: 'bg-red-50 border-red-200 text-red-900',
      scoreTone: 'text-red-700',
      icon: <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />,
    },
  }[assessment.recommendedDecision];

  const handleDecision = async (decision: OfficerDecision) => {
    setSavingDecision(true);
    try {
      await onUpdateDecision(record.id, decision, notes);
    } finally {
      setSavingDecision(false);
    }
  };

  const ocrRows: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Full Name', value: ocr.fullName || `${ocr.givenNames} ${ocr.surname}`.trim() },
    { label: 'Document Category', value: ocr.detectedCategory.replace(/_/g, ' ').toUpperCase() },
    { label: 'Document / Passport No.', value: ocr.documentNumber, mono: true },
    { label: 'Nationality / Issuing State', value: [ocr.nationality, ocr.issuingCountry].filter(Boolean).join(' · ') },
    { label: 'Date of Birth', value: ocr.dateOfBirth, mono: true },
    { label: 'Date of Expiry', value: ocr.dateOfExpiry || ocr.validUntil, mono: true },
    { label: 'Gender', value: ocr.gender },
    { label: 'Date of Issue / Valid From', value: ocr.dateOfIssue || ocr.validFrom, mono: true },
    ...(ocr.visaNumber || ocr.detectedCategory === 'visa'
      ? [
          { label: 'Visa Number', value: ocr.visaNumber || ocr.documentNumber, mono: true },
          { label: 'Visa Type', value: ocr.visaType },
          { label: 'Entry Validation', value: ocr.entryValidation },
          { label: 'Stay Duration', value: ocr.stayDuration },
        ]
      : []),
    ...(ocr.permitClass ? [{ label: 'Permit Class', value: ocr.permitClass }] : []),
    ...(ocr.placeOfBirth ? [{ label: 'Place of Birth', value: ocr.placeOfBirth }] : []),
  ].filter((row) => Boolean(row.value));

  return (
    <div className="flex flex-col gap-5" data-testid="screening-results">
      {/* Composite Risk Score & Recommendation Banner */}
      <div className={`border rounded-lg p-4 ${decisionConfig.tone}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {decisionConfig.icon}
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-medium opacity-80">
                <span className="font-mono tabular-nums">{record.id}</span>
                <span aria-hidden="true">·</span>
                <span>{record.checkpointId}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {(assessment.processingTimeMs / 1000).toFixed(2)}s
                </span>
              </div>
              <h2 className="text-lg font-semibold mt-0.5">{decisionConfig.label}</h2>
              <p className="text-sm mt-1 leading-relaxed opacity-90">{assessment.summary}</p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-xs font-medium opacity-75">Composite Risk Score</div>
            <div
              data-testid="risk-score-value"
              className={`text-3xl font-bold font-mono tabular-nums ${decisionConfig.scoreTone}`}
            >
              {assessment.riskScore}
              <span className="text-base font-normal opacity-60">/100</span>
            </div>
          </div>
        </div>

        {/* Officer Disposition Bar */}
        <div className="mt-4 pt-3 border-t border-black/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-[220px]">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add officer checkpoint note..."
              aria-label="Officer checkpoint note"
              className="flex-1 min-w-[180px] bg-white/90 border border-slate-300 rounded-md px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('approved')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                record.officerDecision === 'approved'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Approve Entry
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('secondary')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                record.officerDecision === 'secondary'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Refer Secondary
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('detained')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                record.officerDecision === 'detained'
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Detain & Escalate
            </button>
          </div>
        </div>
      </div>

      {/* 4-Module Segmented Navigation */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div
          role="tablist"
          aria-label="Screening analysis modules"
          className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 bg-slate-50/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ocr'}
            onClick={() => setActiveTab('ocr')}
            className={`px-3 py-3 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'ocr'
                ? 'border-blue-700 text-blue-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>1. OCR Extraction</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'validation'}
            onClick={() => setActiveTab('validation')}
            className={`px-3 py-3 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'validation'
                ? 'border-blue-700 text-blue-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              2. Validation (
              {validation.overallStatus === 'valid'
                ? 'Pass'
                : validation.overallStatus === 'warnings'
                  ? 'Warn'
                  : 'Fail'}
              )
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'tampering'}
            onClick={() => setActiveTab('tampering')}
            className={`px-3 py-3 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'tampering'
                ? 'border-blue-700 text-blue-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5 shrink-0" />
            <span>
              3. Tampering ({tampering.tamperingDetected ? 'Alert' : 'Clean'})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'face'}
            onClick={() => setActiveTab('face')}
            className={`px-3 py-3 text-xs font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'face'
                ? 'border-blue-700 text-blue-800 bg-white'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              4. Face (
              {!faceVerification.performed
                ? 'N/A'
                : faceVerification.matchStatus === 'match'
                  ? `${faceVerification.similarityScore}%`
                  : faceVerification.matchStatus}
              )
            </span>
          </button>
        </div>

        <div className="p-5">
          {/* Module 1: OCR Extraction */}
          {activeTab === 'ocr' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Automated Visual & MRZ Transcription</span>
                <span className="font-mono tabular-nums">
                  Confidence {(ocr.extractionConfidence * 100).toFixed(0)}%
                </span>
              </div>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-200">
                    {ocrRows.map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/60">
                        <th
                          scope="row"
                          className="w-48 px-3.5 py-2.5 text-left text-xs font-medium text-slate-500 bg-slate-50/60"
                        >
                          {row.label}
                        </th>
                        <td
                          className={`px-3.5 py-2.5 text-slate-900 ${
                            row.mono ? 'font-mono tabular-nums text-xs' : 'font-medium'
                          }`}
                        >
                          {row.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {(ocr.mrzLine1 || ocr.mrzLine2) && (
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1.5">
                    Machine-Readable Zone (MRZ)
                  </div>
                  <pre className="bg-slate-900 text-slate-100 font-mono text-xs p-3 rounded-md overflow-x-auto leading-relaxed">
                    {ocr.mrzLine1}
                    {ocr.mrzLine2 ? `\n${ocr.mrzLine2}` : ''}
                  </pre>
                </div>
              )}

              {ocr.ocrNotes ? (
                <p className="text-xs text-slate-600 leading-relaxed">{ocr.ocrNotes}</p>
              ) : null}
            </div>
          )}

          {/* Module 2: Document Validation */}
          {activeTab === 'validation' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>ICAO 9303 Standards, Expiry & Watchlist Cross-Checks</span>
                <span>
                  MRZ Status:{' '}
                  <strong className="text-slate-900">
                    {validation.mrzValid === true
                      ? 'Verified'
                      : validation.mrzValid === false
                        ? 'Failed'
                        : 'Not Applicable'}
                  </strong>
                </span>
              </div>

              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {validation.checks.map((chk) => (
                  <li key={chk.id} className="p-3.5 flex items-start gap-3">
                    {chk.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    ) : chk.status === 'warn' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900">{chk.rule}</span>
                        <span
                          className={`text-xs font-semibold uppercase ${
                            chk.status === 'pass'
                              ? 'text-emerald-700'
                              : chk.status === 'warn'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {chk.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{chk.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Module 3: Tampering Detection */}
          {activeTab === 'tampering' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Multi-Vector Visual & Metadata Forensics</span>
                <span className="font-mono tabular-nums">
                  Tampering Index:{' '}
                  <strong
                    className={
                      tampering.tamperingScore >= 35 ? 'text-red-700' : 'text-emerald-700'
                    }
                  >
                    {tampering.tamperingScore}/100
                  </strong>
                </span>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {tampering.signals.map((sig) => {
                  const isAlert = sig.severity === 'medium' || sig.severity === 'high';
                  return (
                    <div key={sig.vector} className="p-3.5 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        {isAlert ? (
                          <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        ) : sig.severity === 'low' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <div className="text-sm font-medium text-slate-900">{sig.label}</div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {sig.finding}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-semibold uppercase ${
                            sig.severity === 'high'
                              ? 'text-red-700'
                              : sig.severity === 'medium'
                                ? 'text-amber-700'
                                : sig.severity === 'low'
                                  ? 'text-amber-600'
                                  : 'text-emerald-700'
                          }`}
                        >
                          {sig.severity === 'none' ? 'Clear' : `${sig.severity} risk`}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                          {sig.confidence}% conf
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {tampering.metadata.anomalies.length > 0 && (
                <div className="border border-amber-200 bg-amber-50/60 rounded-md p-3.5">
                  <div className="text-xs font-semibold text-amber-900 mb-1.5">
                    Binary Metadata & EXIF Anomalies
                  </div>
                  <ul className="list-disc pl-4 text-xs text-amber-900/90 space-y-1">
                    {tampering.metadata.anomalies.map((anom, i) => (
                      <li key={i}>{anom}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Module 4: Face Verification */}
          {activeTab === 'face' && (
            <div className="flex flex-col gap-4">
              {!faceVerification.performed ? (
                <div className="border border-slate-200 rounded-md p-6 text-center text-slate-600">
                  <UserCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-900">
                    Biometric Face Comparison Not Performed
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Attach or capture a live traveler portrait in the left panel and re-run screening to verify identity ownership against the document portrait.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between border border-slate-200 rounded-md p-4">
                    <div>
                      <div className="text-xs text-slate-500">Biometric Verdict</div>
                      <div
                        className={`text-base font-semibold mt-0.5 ${
                          faceVerification.matchStatus === 'match'
                            ? 'text-emerald-700'
                            : faceVerification.matchStatus === 'mismatch'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {faceVerification.matchStatus === 'match'
                          ? 'Identity Match Verified'
                          : faceVerification.matchStatus === 'mismatch'
                            ? 'Identity Mismatch — Possible Impersonation'
                            : 'Inconclusive Facial Comparison'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Similarity</div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        {faceVerification.similarityScore}%
                      </div>
                    </div>
                  </div>

                  {faceVerification.observations.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 mb-2">
                        Facial Geometry Observations
                      </h4>
                      <ul className="list-disc pl-5 text-xs text-slate-600 space-y-1.5">
                        {faceVerification.observations.map((obs, idx) => (
                          <li key={idx}>{obs}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {faceVerification.discrepancies.length > 0 && (
                    <div className="border border-red-200 bg-red-50/70 rounded-md p-3.5">
                      <h4 className="text-xs font-semibold text-red-900 mb-1.5">
                        Identified Facial Discrepancies
                      </h4>
                      <ul className="list-disc pl-4 text-xs text-red-900/90 space-y-1">
                        {faceVerification.discrepancies.map((d, idx) => (
                          <li key={idx}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

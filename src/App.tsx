import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ClipboardList,
  Download,
  Menu,
  Play,
  RotateCcw,
  ScanSearch,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AuditTrailView } from './components/AuditTrailView.tsx';
import { CameraModal } from './components/CameraModal.tsx';
import { ForensicInspector } from './components/ForensicInspector.tsx';
import { ScreeningResults } from './components/ScreeningResults.tsx';
import { WatchlistView } from './components/WatchlistView.tsx';
import { computeImageEla, fileToImagePayload } from './lib/ela.ts';
import { loadPresetPayloads, SCREENING_PRESETS } from './lib/presets.ts';
import type {
  DocumentCategory,
  ElaSummary,
  OfficerDecision,
  ScreeningRecord,
  WatchlistEntry,
} from './lib/types.ts';

type NavView = 'workbench' | 'audit' | 'watchlist';

interface LoadedMedia {
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}

const CHECKPOINTS = ['LHR-T3-B04', 'JFK-T4-A12', 'FRA-Z1-K09', 'SIN-T1-C02'];

const DOCUMENT_TYPES: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'passport', label: 'Passport' },
  { value: 'visa', label: 'Entry Visa' },
  { value: 'national_id', label: 'National ID' },
  { value: 'driving_license', label: 'Driving License' },
  { value: 'permit', label: 'Travel Permit' },
];

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json') && text.trimStart().startsWith('<')) {
    throw new Error(
      `Screening API returned an HTML page instead of JSON (HTTP ${res.status}). Please refresh the page and retry.`
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      text
        ? `Invalid response from screening server (HTTP ${res.status}).`
        : `Empty response from screening server (HTTP ${res.status}).`
    );
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('workbench');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [checkpointId, setCheckpointId] = useState(CHECKPOINTS[0]);

  const [screenings, setScreenings] = useState<ScreeningRecord[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);

  // Active workbench intake state
  const [selectedPresetId, setSelectedPresetId] = useState<string>('clean_passport');
  const [documentType, setDocumentType] = useState<DocumentCategory>('passport');
  const [documentLabel, setDocumentLabel] = useState<string>('Valid Biometric Passport (Marcus Vance)');
  const [documentMedia, setDocumentMedia] = useState<LoadedMedia | null>(null);
  const [portraitMedia, setPortraitMedia] = useState<LoadedMedia | null>(null);
  const [elaPreviewUrl, setElaPreviewUrl] = useState<string | null>(null);
  const [elaSummary, setElaSummary] = useState<ElaSummary | null>(null);

  const [currentResult, setCurrentResult] = useState<ScreeningRecord | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Load initial audit log & watchlist from backend
  useEffect(() => {
    Promise.all([
      fetch('/api/screenings').then((r) => parseJsonResponse<{ screenings?: ScreeningRecord[] }>(r)),
      fetch('/api/watchlist').then((r) => parseJsonResponse<{ watchlist?: WatchlistEntry[] }>(r)),
    ])
      .then(([scrData, wlData]) => {
        if (Array.isArray(scrData?.screenings)) setScreenings(scrData.screenings);
        if (Array.isArray(wlData?.watchlist)) setWatchlist(wlData.watchlist);
      })
      .catch(() => {
        // Initial fetch failure is non-blocking; user can still screen
      });
  }, []);

  const applyDocumentMedia = useCallback(async (media: LoadedMedia) => {
    setDocumentMedia(media);
    setCurrentResult(null);
    setErrorMessage(null);
    try {
      const ela = await computeImageEla(media.dataUrl);
      setElaPreviewUrl(ela.elaDataUrl);
      setElaSummary(ela.summary);
    } catch {
      setElaPreviewUrl(null);
      setElaSummary(null);
    }
  }, []);

  const handleSelectPreset = useCallback(
    async (presetId: string) => {
      setSelectedPresetId(presetId);
      setErrorMessage(null);
      setCurrentResult(null);
      try {
        const loaded = await loadPresetPayloads(presetId);
        setDocumentType(loaded.category);
        setDocumentLabel(loaded.label);
        setPortraitMedia(loaded.portrait);
        await applyDocumentMedia(loaded.document);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load specimen preset.');
      }
    },
    [applyDocumentMedia]
  );

  // Preload initial clean passport specimen so platen is immediately populated
  useEffect(() => {
    handleSelectPreset('clean_passport');
  }, [handleSelectPreset]);

  const handleUploadDocument = async (file: File) => {
    try {
      setSelectedPresetId('custom');
      setDocumentLabel(`Uploaded ${documentType.replace(/_/g, ' ')} — ${file.name}`);
      const payload = await fileToImagePayload(file);
      await applyDocumentMedia(payload);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to read document file.');
    }
  };

  const handleUploadPortrait = async (file: File) => {
    try {
      const payload = await fileToImagePayload(file);
      setPortraitMedia(payload);
      setCurrentResult(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to read portrait file.');
    }
  };

  const handleRunScreening = async () => {
    if (!documentMedia) {
      setErrorMessage('Please upload or select an identity document image first.');
      return;
    }
    setAnalyzing(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/screenings/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType,
          documentLabel,
          documentImageBase64: documentMedia.base64,
          documentMimeType: documentMedia.mimeType,
          documentFileName: documentMedia.fileName,
          portraitImageBase64: portraitMedia?.base64 ?? null,
          portraitMimeType: portraitMedia?.mimeType ?? null,
          checkpointId,
          officerName: 'Insp. K. Vance',
          elaSummary,
        }),
      });
      const data = await parseJsonResponse<{ screening?: ScreeningRecord; error?: string }>(res);
      if (!res.ok || !data.screening) {
        throw new Error(data?.error || `Screening failed with status ${res.status}`);
      }
      const record = data.screening;
      setCurrentResult(record);
      setScreenings((prev) => [record, ...prev]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to complete document screening.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateDecision = async (
    id: string,
    officerDecision: OfficerDecision,
    officerNotes: string
  ) => {
    const res = await fetch(`/api/screenings/${id}/decision`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ officerDecision, officerNotes }),
    });
    const data = await parseJsonResponse<{ screening?: ScreeningRecord; error?: string }>(res);
    if (!res.ok || !data.screening) {
      throw new Error(data?.error || 'Failed to update officer decision.');
    }
    const updated = data.screening;
    setScreenings((prev) => prev.map((s) => (s.id === id ? updated : s)));
    if (currentResult?.id === id) {
      setCurrentResult(updated);
    }
  };

  const handleAddWatchlist = async (entry: {
    documentNumber: string;
    fullName: string;
    nationality: string;
    reason: WatchlistEntry['reason'];
    severity: 'high' | 'critical';
    notes: string;
  }) => {
    const res = await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    const data = await parseJsonResponse<{ entry?: WatchlistEntry; error?: string }>(res);
    if (!res.ok || !data.entry) throw new Error(data?.error || 'Failed to add watchlist entry.');
    setWatchlist((prev) => [data.entry!, ...prev]);
  };

  const handleDeleteWatchlist = async (id: string) => {
    const res = await fetch(`/api/watchlist/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setWatchlist((prev) => prev.filter((w) => w.id !== id));
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'CaseID',
      'Timestamp',
      'Checkpoint',
      'HolderName',
      'DocumentType',
      'DocumentNumber',
      'RiskScore',
      'Recommendation',
      'OfficerDecision',
    ];
    const rows = screenings.map((s) => [
      s.id,
      s.createdAt,
      s.checkpointId,
      `"${(s.ocr.fullName || '').replace(/"/g, '""')}"`,
      s.documentType,
      s.ocr.documentNumber || s.ocr.visaNumber || '',
      s.assessment.riskScore,
      s.assessment.recommendedDecision,
      s.officerDecision,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aegis-screening-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    const total = screenings.length;
    const held = screenings.filter(
      (s) => s.assessment.recommendedDecision === 'hold_escalate'
    ).length;
    const avgMs =
      total > 0
        ? Math.round(
            screenings.reduce((acc, s) => acc + s.assessment.processingTimeMs, 0) / total
          )
        : 0;
    return { total, held, avgMs };
  }, [screenings]);

  const breadcrumbLabel =
    activeView === 'workbench'
      ? 'Checkpoints / Document Screening Workbench'
      : activeView === 'audit'
        ? 'Checkpoints / Screening Audit Trail'
        : 'Registry / Watchlist & Validation Rules';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar Navigation (Desktop fixed 240px, Mobile drawer) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-slate-900 text-slate-100 flex flex-col justify-between border-r border-slate-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className="w-5 h-5 text-blue-400 shrink-0" />
              <span className="font-semibold text-base tracking-tight text-white whitespace-nowrap truncate">
                Aegis Screening
              </span>
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav aria-label="Primary navigation" className="p-3 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveView('workbench');
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'workbench'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <ScanSearch className="w-4 h-4 shrink-0" />
              <span>Screen Document</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('audit');
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'audit'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <ClipboardList className="w-4 h-4 shrink-0" />
                <span>Screening Log</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {screenings.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('watchlist');
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                activeView === 'watchlist'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Watchlist & Rules</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {watchlist.length}
              </span>
            </button>
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800 flex flex-col gap-3">
          <div>
            <label
              htmlFor="checkpoint-select"
              className="block text-xs font-medium text-slate-400 mb-1"
            >
              Active Lane / Kiosk
            </label>
            <select
              id="checkpoint-select"
              value={checkpointId}
              onChange={(e) => setCheckpointId(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 text-slate-100 rounded-md px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CHECKPOINTS.map((cp) => (
                <option key={cp} value={cp}>
                  {cp}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs text-slate-400 flex items-center justify-between font-mono tabular-nums">
            <span>Alerts Logged</span>
            <span className="text-slate-200">{stats.held}</span>
          </div>
          <div className="text-xs text-slate-400 flex items-center justify-between font-mono tabular-nums">
            <span>Avg Turnaround</span>
            <span className="text-slate-200">{(stats.avgMs / 1000).toFixed(1)}s</span>
          </div>
        </div>
      </aside>

      {/* Mobile Nav Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb Left, Primary Action(s) Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
              {breadcrumbLabel}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeView === 'audit' ? (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveView('workbench');
                  handleSelectPreset('clean_passport');
                }}
                className="px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Desk
              </button>
            )}
            <button
              type="button"
              disabled={analyzing || !documentMedia}
              onClick={() => {
                if (activeView !== 'workbench') setActiveView('workbench');
                else handleRunScreening();
              }}
              className="px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {analyzing ? 'Screening...' : activeView === 'workbench' ? 'Run Screening' : 'New Screening'}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'workbench' && (
            <div className="flex flex-col gap-6">
              {/* Specimen Cases & Document Category Bar */}
              <section
                aria-label="Document intake and specimen presets"
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Checkpoint Specimen Cases & Intake
                    </h2>
                    <p className="text-xs text-slate-500">
                      Select a preloaded border test case or upload a custom Passport, Visa, ID, License, or Permit below.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="doc-category-select" className="text-xs font-medium text-slate-600">
                      Document Type:
                    </label>
                    <select
                      id="doc-category-select"
                      value={documentType}
                      onChange={(e) => setDocumentType(e.target.value as DocumentCategory)}
                      className="border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-medium bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {DOCUMENT_TYPES.map((dt) => (
                        <option key={dt.value} value={dt.value}>
                          {dt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {SCREENING_PRESETS.map((preset) => {
                    const active = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`text-left p-2.5 rounded-md border transition-colors flex flex-col justify-between gap-1 ${
                          active
                            ? 'border-blue-700 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {preset.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{preset.subtitle}</div>
                        <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                          {preset.expectedSignal} · {preset.hasPortrait ? 'With Face' : 'Doc Only'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {errorMessage && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-900 rounded-lg p-4 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    <div className="text-sm">{errorMessage}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunScreening}
                    className="px-3 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-md hover:bg-red-800 shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Split Screening Workbench */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5">
                  <ForensicInspector
                    documentPreviewUrl={documentMedia?.dataUrl ?? null}
                    documentFileName={documentMedia?.fileName ?? ''}
                    elaPreviewUrl={elaPreviewUrl}
                    elaSummary={elaSummary}
                    portraitPreviewUrl={portraitMedia?.dataUrl ?? null}
                    metadata={currentResult?.tampering.metadata ?? null}
                    signals={currentResult?.tampering.signals ?? []}
                    onUploadDocument={handleUploadDocument}
                    onUploadPortrait={handleUploadPortrait}
                    onClearPortrait={() => {
                      setPortraitMedia(null);
                      setCurrentResult(null);
                    }}
                    onOpenCamera={() => setCameraOpen(true)}
                  />
                </div>

                <div className="lg:col-span-7">
                  {analyzing ? (
                    <div
                      aria-busy="true"
                      className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col gap-4"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            Running 4-Module Document Screening
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Extracting OCR/MRZ fields, verifying ICAO 9303 rules & watchlists, inspecting tampering vectors, and matching facial geometry...
                          </p>
                        </div>
                      </div>
                      <div className="space-y-3 animate-pulse">
                        <div className="h-20 bg-slate-100 rounded-md" />
                        <div className="h-10 bg-slate-100 rounded-md" />
                        <div className="h-44 bg-slate-100 rounded-md" />
                      </div>
                    </div>
                  ) : currentResult ? (
                    <ScreeningResults
                      record={currentResult}
                      onUpdateDecision={handleUpdateDecision}
                    />
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-lg p-8 flex flex-col items-start gap-5">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900">
                          Ready to Screen Document
                        </h2>
                        <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-xl">
                          Loaded <span className="font-medium text-slate-900">{documentLabel}</span>. Run the automated screening pipeline to execute all four border inspection modules in one pass:
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                        <div className="border border-slate-200 rounded-md p-3.5">
                          <div className="text-xs font-semibold text-slate-900">
                            Module 1 · OCR Extraction
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Extracts passport, visa, ID, license, permit fields and verbatim MRZ lines.
                          </p>
                        </div>
                        <div className="border border-slate-200 rounded-md p-3.5">
                          <div className="text-xs font-semibold text-slate-900">
                            Module 2 · Document Validation
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Verifies ICAO 9303 check digits, expiry, VIZ-vs-MRZ consistency, and watchlists.
                          </p>
                        </div>
                        <div className="border border-slate-200 rounded-md p-3.5">
                          <div className="text-xs font-semibold text-slate-900">
                            Module 3 · Tampering Detection
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Screens photo splices, text alterations, forged stamps, ELA hotspots, and EXIF metadata.
                          </p>
                        </div>
                        <div className="border border-slate-200 rounded-md p-3.5">
                          <div className="text-xs font-semibold text-slate-900">
                            Module 4 · Face Verification
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            Compares document portrait against live kiosk traveler photo to prevent impersonation.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!documentMedia}
                        onClick={handleRunScreening}
                        className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-md inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <Play className="w-4 h-4" />
                        Run 4-Module Screening
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeView === 'audit' && (
            <AuditTrailView
              screenings={screenings}
              onUpdateDecision={handleUpdateDecision}
            />
          )}

          {activeView === 'watchlist' && (
            <WatchlistView
              watchlist={watchlist}
              onAddEntry={handleAddWatchlist}
              onDeleteEntry={handleDeleteWatchlist}
            />
          )}
        </main>
      </div>

      <CameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(payload) => {
          setPortraitMedia(payload);
          setCurrentResult(null);
        }}
      />
    </div>
  );
}

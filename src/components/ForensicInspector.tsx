import React, { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  FileImage,
  Layers,
  ScanSearch,
  Upload,
  UserCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ElaSummary, MetadataForensics, TamperingSignal } from '../lib/types.ts';

interface ForensicInspectorProps {
  documentPreviewUrl: string | null;
  documentFileName: string;
  elaPreviewUrl: string | null;
  elaSummary: ElaSummary | null;
  portraitPreviewUrl: string | null;
  metadata: MetadataForensics | null;
  signals: TamperingSignal[];
  onUploadDocument: (file: File) => void;
  onUploadPortrait: (file: File) => void;
  onClearPortrait: () => void;
  onOpenCamera: () => void;
}

type InspectorMode = 'original' | 'ela' | 'regions';

export const ForensicInspector: React.FC<ForensicInspectorProps> = ({
  documentPreviewUrl,
  documentFileName,
  elaPreviewUrl,
  elaSummary,
  portraitPreviewUrl,
  metadata,
  signals,
  onUploadDocument,
  onUploadPortrait,
  onClearPortrait,
  onOpenCamera,
}) => {
  const [mode, setMode] = useState<InspectorMode>('original');
  const [zoomed, setZoomed] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  const regionSignals = signals.filter(
    (s) => s.regionHint && (s.severity === 'medium' || s.severity === 'high' || s.severity === 'low')
  );

  const handleCopyHash = () => {
    if (!metadata?.sha256) return;
    navigator.clipboard?.writeText(metadata.sha256).catch(() => {});
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 1800);
  };

  const activeImage =
    mode === 'ela' && elaPreviewUrl ? elaPreviewUrl : documentPreviewUrl;

  return (
    <div className="flex flex-col gap-5">
      {/* Document Scanner Frame */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <ScanSearch className="w-4 h-4 text-slate-600 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">
              Document Optical Platen
            </span>
            {documentFileName ? (
              <span className="text-xs text-slate-500 font-mono truncate max-w-[180px]">
                · {documentFileName}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Forensic view mode"
              className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'original'}
                onClick={() => setMode('original')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'original'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Original
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ela'}
                disabled={!elaPreviewUrl}
                onClick={() => setMode('ela')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  mode === 'ela'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ELA Heatmap
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'regions'}
                disabled={!documentPreviewUrl}
                onClick={() => setMode('regions')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  mode === 'regions'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Overlays ({regionSignals.length})
              </button>
            </div>

            <button
              type="button"
              aria-label={zoomed ? 'Zoom out document' : 'Zoom in document'}
              onClick={() => setZoomed((z) => !z)}
              disabled={!documentPreviewUrl}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors disabled:opacity-40"
            >
              {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="relative bg-slate-900 min-h-[300px] flex items-center justify-center overflow-auto p-4">
          {activeImage ? (
            <div
              className={`relative transition-transform duration-200 origin-center ${
                zoomed ? 'scale-150 my-12' : 'scale-100'
              }`}
            >
              <img
                src={activeImage}
                alt="Identity document scan"
                referrerPolicy="no-referrer"
                className="max-h-[380px] w-auto object-contain rounded border border-slate-700"
              />
              {mode === 'regions' &&
                regionSignals.map((sig) =>
                  sig.regionHint ? (
                    <div
                      key={sig.vector}
                      style={{
                        left: `${sig.regionHint.x}%`,
                        top: `${sig.regionHint.y}%`,
                        width: `${sig.regionHint.w}%`,
                        height: `${sig.regionHint.h}%`,
                      }}
                      className="absolute border-2 border-red-500 bg-red-500/15 pointer-events-none"
                    >
                      <span className="inline-block bg-red-600 text-white text-[10px] font-medium px-1.5 py-0.5 leading-none">
                        {sig.label}
                      </span>
                    </div>
                  ) : null
                )}
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center cursor-pointer text-slate-300 hover:text-white transition-colors">
              <FileImage className="w-10 h-10 text-slate-400" />
              <div>
                <p className="text-sm font-medium">Drop or select identity document image</p>
                <p className="text-xs text-slate-400 mt-1">
                  Passport, Visa, National ID, Driving License, or Entry Permit (JPEG / PNG / WebP)
                </p>
              </div>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadDocument(f);
                }}
              />
            </label>
          )}
        </div>

        {/* Footer Upload + ELA Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-200 bg-white text-xs text-slate-600">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:text-blue-800 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Document</span>
              <input
                type="file"
                accept="image/*"
                aria-label="Upload Document Image"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadDocument(f);
                }}
              />
            </label>
            {elaSummary ? (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  |
                </span>
                <span className="font-mono tabular-nums">
                  ELA Mean {elaSummary.meanDiff.toFixed(1)} · Peak {elaSummary.peakDiff} · Hotspots{' '}
                  {elaSummary.hotspotPercentage.toFixed(1)}%
                </span>
              </>
            ) : null}
          </div>

          {mode === 'ela' && elaSummary?.suspiciousRegionLabel ? (
            <span className="text-amber-700 font-medium flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" />
              {elaSummary.suspiciousRegionLabel}
            </span>
          ) : null}
        </div>
      </div>

      {/* Traveler Portrait & File Forensics Strip */}
      <div className="flex flex-col gap-4">
        {/* Live Portrait Input */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">Traveler Live Portrait</h3>
            </div>
            {portraitPreviewUrl ? (
              <button
                type="button"
                onClick={onClearPortrait}
                aria-label="Remove traveler portrait"
                className="text-xs text-slate-500 hover:text-red-600 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                Clear
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <div className="w-20 h-20 rounded-md border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
              {portraitPreviewUrl ? (
                <img
                  src={portraitPreviewUrl}
                  alt="Traveler kiosk portrait"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserCheck className="w-7 h-7 text-slate-400" />
              )}
            </div>
            <div className="flex flex-col gap-2 min-w-0">
              <p className="text-xs text-slate-500 leading-relaxed">
                {portraitPreviewUrl
                  ? 'Attached for Module 4 biometric comparison.'
                  : 'Attach or capture traveler face for Module 4 matching.'}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <label className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <span>Upload Face</span>
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Upload Traveler Portrait"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadPortrait(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={onOpenCamera}
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Kiosk Cam
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* File & EXIF Binary Metadata */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Binary & EXIF Metadata</h3>
          {metadata ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              <div>
                <dt className="text-slate-500">Dimensions</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {metadata.width && metadata.height
                    ? `${metadata.width}×${metadata.height}px`
                    : 'Unparsed'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Size / Format</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {(metadata.fileSizeBytes / 1024).toFixed(1)} KB
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Software / Marker</dt>
                <dd
                  className={`font-mono truncate ${
                    metadata.suspiciousSoftwareDetected
                      ? 'text-red-700 font-semibold'
                      : 'text-slate-900'
                  }`}
                >
                  {metadata.exifSoftware || metadata.exifMake || 'None detected'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">SHA-256</dt>
                <dd className="flex items-center gap-1 font-mono text-slate-900">
                  <span className="truncate">{metadata.sha256.slice(0, 10)}…</span>
                  <button
                    type="button"
                    onClick={handleCopyHash}
                    aria-label="Copy SHA-256 hash"
                    className="text-slate-400 hover:text-slate-700 shrink-0"
                  >
                    {copiedHash ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">
              Run screening to inspect JPEG/PNG headers, EXIF software tags, Adobe XMP packets, and SHA-256 integrity digest.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

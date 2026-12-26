import React, { useMemo, useState } from 'react';
import { Search, ShieldAlert, ShieldCheck, AlertTriangle, X } from 'lucide-react';
import type { OfficerDecision, ScreeningRecord } from '../lib/types.ts';
import { ScreeningResults } from './ScreeningResults.tsx';

interface AuditTrailViewProps {
  screenings: ScreeningRecord[];
  onUpdateDecision: (id: string, decision: OfficerDecision, notes: string) => Promise<void>;
}

type FilterMode = 'all' | 'clear' | 'secondary_inspection' | 'hold_escalate';

export const AuditTrailView: React.FC<AuditTrailViewProps> = ({
  screenings,
  onUpdateDecision,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return screenings.filter((rec) => {
      if (filter !== 'all' && rec.assessment.recommendedDecision !== filter) return false;
      if (!q) return true;
      return (
        rec.id.toLowerCase().includes(q) ||
        rec.ocr.fullName.toLowerCase().includes(q) ||
        rec.ocr.documentNumber.toLowerCase().includes(q) ||
        rec.checkpointId.toLowerCase().includes(q)
      );
    });
  }, [screenings, query, filter]);

  const selectedRecord = screenings.find((s) => s.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by holder name, document no., case ID..."
            aria-label="Search screening audit log"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter screening disposition"
          className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
        >
          {(
            [
              { id: 'all', label: `All (${screenings.length})` },
              { id: 'clear', label: 'Clear' },
              { id: 'secondary_inspection', label: 'Secondary' },
              { id: 'hold_escalate', label: 'Hold / Escalate' },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Case ID</th>
                <th className="py-3 px-4">Traveler / Holder</th>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Checkpoint</th>
                <th className="py-3 px-4 text-right">Risk Score</th>
                <th className="py-3 px-4">System Finding</th>
                <th className="py-3 px-4">Officer Action</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 text-sm">
                    No screening records match your current search or filter.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const recBadge =
                    rec.assessment.recommendedDecision === 'clear'
                      ? {
                          text: 'Clear',
                          cls: 'text-emerald-700',
                          icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
                        }
                      : rec.assessment.recommendedDecision === 'secondary_inspection'
                        ? {
                            text: 'Secondary',
                            cls: 'text-amber-700',
                            icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
                          }
                        : {
                            text: 'Hold / Escalate',
                            cls: 'text-red-700',
                            icon: <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />,
                          };

                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {rec.id}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {rec.ocr.fullName || 'Unidentified'}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <span className="uppercase font-medium text-slate-800">
                          {rec.documentType.replace(/_/g, ' ')}
                        </span>{' '}
                        <span className="font-mono text-slate-500">
                          · {rec.ocr.documentNumber || rec.ocr.visaNumber || '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {rec.checkpointId}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-right tabular-nums text-slate-900 whitespace-nowrap">
                        {rec.assessment.riskScore}/100
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${recBadge.cls}`}>
                          {recBadge.icon}
                          {recBadge.text}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs capitalize text-slate-700 whitespace-nowrap">
                        {rec.officerDecision}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedId(rec.id)}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
                        >
                          View Dossier
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Forensic Case Detail Panel */}
      {selectedRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Case dossier ${selectedRecord.id}`}
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
        >
          <div className="bg-slate-50 w-full max-w-3xl h-full overflow-y-auto border-l border-slate-200 p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-mono text-slate-500">
                  {selectedRecord.id} · {new Date(selectedRecord.createdAt).toLocaleString()}
                </div>
                <h3 className="text-lg font-semibold text-slate-900 mt-0.5">
                  {selectedRecord.ocr.fullName || selectedRecord.documentLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close dossier"
                className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ScreeningResults record={selectedRecord} onUpdateDecision={onUpdateDecision} />
          </div>
        </div>
      )}
    </div>
  );
};

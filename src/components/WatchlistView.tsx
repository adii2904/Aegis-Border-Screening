import React, { useState } from 'react';
import { AlertTriangle, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type { WatchlistEntry } from '../lib/types.ts';

interface WatchlistViewProps {
  watchlist: WatchlistEntry[];
  onAddEntry: (entry: {
    documentNumber: string;
    fullName: string;
    nationality: string;
    reason: WatchlistEntry['reason'];
    severity: 'high' | 'critical';
    notes: string;
  }) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
}

const VALIDATION_STANDARDS = [
  {
    code: 'ICAO-9303-MRZ',
    rule: 'Modulo-10 7-3-1 Check Digit Verification',
    scope: 'Passports & Machine-Readable Visas',
    action: 'Verify document number, DOB, and expiry check digits against MRZ string.',
  },
  {
    code: 'VIZ-MRZ-XREF',
    rule: 'Visual Zone vs. MRZ Cross-Consistency',
    scope: 'All MRZ-bearing travel documents',
    action: 'Detect altered visual DOB, expiry, sex, or document numbers.',
  },
  {
    code: 'EXP-CHRONO',
    rule: 'Validity & Chronological Window',
    scope: 'Passports, Visas, IDs, Licenses, Permits',
    action: 'Block expired credentials and flag impossible issue/expiry/DOB chronology.',
  },
  {
    code: 'MULTI-ID-DUP',
    rule: 'Duplicate Document / Multi-Identity Conflict',
    scope: 'Cross-checkpoint historical audit log',
    action: 'Flag same document number presented under different traveler names.',
  },
];

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  watchlist,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [documentNumber, setDocumentNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [nationality, setNationality] = useState('');
  const [reason, setReason] = useState<WatchlistEntry['reason']>('stolen_passport');
  const [severity, setSeverity] = useState<'high' | 'critical'>('critical');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentNumber.trim() || !fullName.trim()) {
      setFormError('Document number and full name are required.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onAddEntry({
        documentNumber: documentNumber.trim().toUpperCase(),
        fullName: fullName.trim().toUpperCase(),
        nationality: nationality.trim().toUpperCase() || 'UNKNOWN',
        reason,
        severity,
        notes: notes.trim() || 'Flagged via checkpoint watchlist console.',
      });
      setDocumentNumber('');
      setFullName('');
      setNationality('');
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save watchlist entry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Add Watchlist Record Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Register Blacklisted or Stolen Document
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Entries added here are checked live by Module 2 during every document screening.
            </p>
          </div>
        </div>

        {formError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="wl-docnum" className="block text-xs font-medium text-slate-700 mb-1">
              Document Number
            </label>
            <input
              id="wl-docnum"
              type="text"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="e.g. MR8492014"
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="wl-name" className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="wl-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. MARCUS VANCE"
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="wl-nat" className="block text-xs font-medium text-slate-700 mb-1">
              Nationality
            </label>
            <input
              id="wl-nat"
              type="text"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="e.g. MERIDIAN"
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="wl-reason" className="block text-xs font-medium text-slate-700 mb-1">
              Alert Category
            </label>
            <select
              id="wl-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as WatchlistEntry['reason'])}
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="stolen_passport">Stolen Passport</option>
              <option value="revoked_visa">Revoked Visa</option>
              <option value="expired_blacklisted">Expired / Blacklisted</option>
              <option value="interpol_notice">Interpol Notice</option>
              <option value="multi_identity_alert">Multi-Identity Alert</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="wl-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Intelligence / Bulletin Notes
            </label>
            <input
              id="wl-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reason for watchlisting or issuing authority bulletin..."
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label htmlFor="wl-sev" className="block text-xs font-medium text-slate-700 mb-1">
              Severity
            </label>
            <select
              id="wl-sev"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'high' | 'critical')}
              className="border border-slate-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            Add Watchlist Alert
          </button>
        </div>
      </form>

      {/* Active Watchlist Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Active Blacklist & Watchlist Registry ({watchlist.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Document No.</th>
                <th className="py-2.5 px-4">Holder Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Notes</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {watchlist.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                    {item.id}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {item.documentNumber}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {item.fullName}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                    {item.reason.replace(/_/g, ' ')}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold uppercase ${
                        item.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {item.severity === 'critical' ? (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {item.severity}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 max-w-xs truncate">
                    {item.notes}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(item.id)}
                      aria-label={`Remove watchlist entry ${item.documentNumber}`}
                      className="text-slate-400 hover:text-red-600 p-1 rounded transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Validation Standards Reference */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Enforced Module 2 Validation Ruleset
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Rule Code</th>
                <th className="py-2.5 px-4">Standard Check</th>
                <th className="py-2.5 px-4">Scope</th>
                <th className="py-2.5 px-4">Enforcement Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {VALIDATION_STANDARDS.map((std) => (
                <tr key={std.code}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {std.code}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {std.rule}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{std.scope}</td>
                  <td className="py-2.5 px-4 text-slate-600">{std.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

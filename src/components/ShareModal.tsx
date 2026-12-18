import { useMemo, useState } from 'react';
import { Calendar, Check, Copy, Download, FileJson, Upload, X } from 'lucide-react';
import type { Poll } from '@/types/poll';
import { formatDuration, formatFullDateTime } from '@/lib/datetime';
import { downloadIcsFile, downloadTextFile, resolveExportOption, slugifyFilename } from '@/lib/ics';
import { exportPollJson, importPollJson } from '@/lib/poll-store';

interface ShareModalProps {
  readonly poll: Poll;
  readonly onClose: () => void;
  readonly onImportPoll: (poll: Poll) => void;
}

export function ShareModal({ poll, onClose, onImportPoll }: ShareModalProps) {
  const defaultOption = useMemo(() => resolveExportOption(poll), [poll]);
  const [selectedOptionId, setSelectedOptionId] = useState(defaultOption?.id ?? '');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const jsonPayload = useMemo(() => exportPollJson(poll), [poll]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleDownloadJson = () => {
    downloadTextFile(
      `${slugifyFilename(poll.title)}.rallly.json`,
      jsonPayload,
      'application/json;charset=utf-8',
    );
  };

  const handleImportSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setImportError(null);
    try {
      const imported = importPollJson(importText);
      onImportPoll(imported);
      onClose();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const imported = importPollJson(text);
      onImportPoll(imported);
      onClose();
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Export and import poll"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Export &amp; Portable Share</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Calendar .ics Export */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Calendar className="h-4 w-4 text-indigo-600" />
              <span>Calendar Invite (.ics)</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Download an RFC 5545 calendar file for Apple Calendar, Google Calendar, or Outlook.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <select
                value={selectedOptionId}
                onChange={(e) => setSelectedOptionId(e.target.value)}
                aria-label="Select time slot for .ics export"
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {poll.options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {formatFullDateTime(opt.startIso, poll.primaryTimeZone)} (
                    {formatDuration(opt.durationMinutes)})
                    {poll.finalizedOptionId === opt.id ? ' — Finalized' : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => downloadIcsFile(poll, selectedOptionId || undefined)}
                data-testid="rallly-modal-download-ics-btn"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .ics</span>
              </button>
            </div>
          </div>

          {/* Portable JSON Export */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileJson className="h-4 w-4 text-slate-600" />
              <span>Export Portable Poll JSON</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Share this poll offline with teammates or back it up as a self-contained JSON file.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download .json
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied JSON
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Import JSON */}
          <form onSubmit={handleImportSubmit} className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Upload className="h-4 w-4 text-slate-600" />
                <span>Import Poll JSON</span>
              </div>
              <label className="cursor-pointer rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                Choose file
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='Paste exported Rallly poll JSON here...'
              className="mt-2.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
            {importError ? (
              <p className="mt-1.5 text-xs font-medium text-rose-600">{importError}</p>
            ) : null}
            <div className="mt-2.5 flex justify-end">
              <button
                type="submit"
                disabled={!importText.trim()}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                Import Poll
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

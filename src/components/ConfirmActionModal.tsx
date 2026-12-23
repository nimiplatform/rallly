import { AlertTriangle, CalendarCheck2, X } from 'lucide-react';
import { useState } from 'react';
import type { RalllyParticipant } from '@/core/rallly-types';

export type PendingConfirmAction =
  | {
      readonly kind: 'schedule';
      readonly pollId: string;
      readonly pollTitle: string;
      readonly optionId: string;
      readonly optionLabel: string;
      readonly participants: readonly RalllyParticipant[];
    }
  | {
      readonly kind: 'delete';
      readonly pollId: string;
      readonly pollTitle: string;
    };

interface ConfirmActionModalProps {
  readonly action: PendingConfirmAction;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onCancel: () => void;
  readonly onConfirmSchedule: (payload: {
    optionId: string;
    notify: 'none' | 'all' | 'selected';
    notifyParticipantIds: readonly string[];
  }) => Promise<void>;
  readonly onConfirmDelete: (pollId: string) => Promise<void>;
}

export function ConfirmActionModal({
  action,
  busy,
  error,
  onCancel,
  onConfirmSchedule,
  onConfirmDelete,
}: ConfirmActionModalProps) {
  const [notify, setNotify] = useState<'none' | 'all' | 'selected'>('none');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggleParticipant = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={action.kind === 'schedule' ? 'Confirm Schedule Poll' : 'Confirm Delete Poll'}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {action.kind === 'schedule' ? (
              <CalendarCheck2 className="h-5 w-5 text-indigo-600" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-rose-600" />
            )}
            <h2 className="text-base font-semibold text-slate-900">
              {action.kind === 'schedule' ? 'Finalize & Schedule Poll' : 'Delete Poll Permanently'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {action.kind === 'schedule' ? (
          <div className="mt-4 space-y-4 text-sm text-slate-600">
            <p>
              Finalize <strong className="text-slate-900">{action.pollTitle}</strong> on{' '}
              <strong className="text-indigo-700">{action.optionLabel}</strong>? This closes voting
              on your Rallly server and sets the poll status to <strong>scheduled</strong>.
            </p>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Email Notifications
              </p>
              <label className="flex items-center gap-2 text-slate-800">
                <input
                  type="radio"
                  name="notify"
                  checked={notify === 'none'}
                  onChange={() => setNotify('none')}
                />
                Do not email participants (<span className="font-mono text-xs">notify: none</span>)
              </label>
              <label className="flex items-center gap-2 text-slate-800">
                <input
                  type="radio"
                  name="notify"
                  checked={notify === 'all'}
                  onChange={() => setNotify('all')}
                />
                Email all participants with an email address
              </label>
              {action.participants.length > 0 ? (
                <label className="flex items-center gap-2 text-slate-800">
                  <input
                    type="radio"
                    name="notify"
                    checked={notify === 'selected'}
                    onChange={() => setNotify('selected')}
                  />
                  Email selected participants
                </label>
              ) : null}

              {notify === 'selected' ? (
                <div className="mt-2 max-h-32 space-y-1.5 overflow-y-auto border-t border-slate-200 pt-2">
                  {action.participants.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={() => toggleParticipant(p.id)}
                      />
                      <span>
                        {p.name} {p.email ? `(${p.email})` : '(no email)'}
                      </span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-600">
            Permanently delete <strong className="text-slate-900">{action.pollTitle}</strong> from
            your Rallly server? All options, invites, and votes for this poll will be removed.
          </p>
        )}

        {error ? (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </div>
        ) : null}

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          {action.kind === 'schedule' ? (
            <button
              type="button"
              disabled={busy || (notify === 'selected' && selectedIds.length === 0)}
              onClick={() =>
                void onConfirmSchedule({
                  optionId: action.optionId,
                  notify,
                  notifyParticipantIds: selectedIds,
                })
              }
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? 'Scheduling...' : 'Confirm Schedule'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onConfirmDelete(action.pollId)}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy ? 'Deleting...' : 'Confirm Delete'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

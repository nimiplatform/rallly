import { useState } from 'react';
import { Calendar, Clock, Plus, Trash2, X } from 'lucide-react';
import type { CreateRalllyPollInput, RalllyPollKind } from '@/core/rallly-types';

interface CreatePollModalProps {
  readonly initialDraft?: CreateRalllyPollInput | null;
  readonly submitting: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirmCreate: (input: CreateRalllyPollInput) => Promise<void>;
}

function defaultUpcomingDates(): string[] {
  const base = new Date();
  const out: string[] = [];
  for (let i = 1; i <= 3; i += 1) {
    const dt = new Date(base.getTime() + i * 86_400_000);
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export function CreatePollModal({
  initialDraft,
  submitting,
  error,
  onClose,
  onConfirmCreate,
}: CreatePollModalProps) {
  const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [kind, setKind] = useState<RalllyPollKind>(initialDraft?.kind ?? 'time');
  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [description, setDescription] = useState(initialDraft?.description ?? '');
  const [location, setLocation] = useState(initialDraft?.location ?? '');
  const [timeZone, setTimeZone] = useState(
    initialDraft?.kind === 'time' && initialDraft.timeZone ? initialDraft.timeZone : defaultTz,
  );
  const [duration, setDuration] = useState(
    initialDraft?.kind === 'time' && initialDraft.duration ? initialDraft.duration : 60,
  );
  const [dateOptions, setDateOptions] = useState<string[]>(() =>
    initialDraft?.kind === 'date'
      ? initialDraft.options.map((o) => o.date)
      : defaultUpcomingDates(),
  );
  const [timeOptions, setTimeOptions] = useState<string[]>(() =>
    initialDraft?.kind === 'time'
      ? initialDraft.options.map((o) => o.startTime.slice(0, 16))
      : defaultUpcomingDates().map((d) => `${d}T10:00`),
  );
  const [allowTentativeVotes, setAllowTentativeVotes] = useState(true);
  const [requireEmail, setRequireEmail] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const buildPayload = (): CreateRalllyPollInput | null => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Poll title is required.');
      return null;
    }

    if (kind === 'date') {
      const cleaned = [...new Set(dateOptions.map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/u.test(d)))];
      if (cleaned.length === 0) {
        setValidationError('Add at least one valid YYYY-MM-DD calendar date.');
        return null;
      }
      setValidationError(null);
      return {
        title: trimmedTitle,
        kind: 'date',
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
        allowTentativeVotes,
        requireEmail,
        options: cleaned.map((date) => ({ date })),
      };
    }

    const cleanedTimes = [
      ...new Set(
        timeOptions
          .map((t) => t.trim())
          .filter((t) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u.test(t))
          .map((t) => (t.length === 16 ? `${t}:00` : t)),
      ),
    ];
    if (cleanedTimes.length === 0) {
      setValidationError('Add at least one valid date & start time slot.');
      return null;
    }
    const safeDuration = Math.max(15, Math.min(1440, Math.round(duration || 60)));
    setValidationError(null);
    return {
      title: trimmedTitle,
      kind: 'time',
      ...(description.trim() ? { description: description.trim() } : {}),
      ...(location.trim() ? { location: location.trim() } : {}),
      timeZone: timeZone.trim() || 'UTC',
      duration: safeDuration,
      allowTentativeVotes,
      requireEmail,
      options: cleanedTimes.map((startTime) => ({ startTime })),
    };
  };

  const handleReview = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = buildPayload();
    if (payload) {
      setReviewing(true);
    }
  };

  const handleConfirm = async () => {
    const payload = buildPayload();
    if (!payload) return;
    await onConfirmCreate(payload);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create Rallly Poll"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {reviewing ? 'Confirm New Rallly Poll' : 'Create Live Rallly Poll'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {reviewing ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-950">
              <p className="font-medium">Ready to publish to your Rallly server</p>
              <p className="mt-1 text-indigo-800">
                Confirming will create a live poll via <span className="font-mono">POST /polls</span>{' '}
                and generate a real shareable voting link.
              </p>
            </div>
            <dl className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Title</dt>
                <dd className="font-medium text-slate-900">{title.trim()}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Kind</dt>
                <dd className="font-medium text-slate-900">
                  {kind === 'date' ? 'Calendar Dates (All Day)' : `Time Slots (${duration} min · ${timeZone})`}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Options</dt>
                <dd className="font-medium text-slate-900">
                  {kind === 'date' ? dateOptions.length : timeOptions.length} option(s)
                </dd>
              </div>
            </dl>
            {error ? (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                {error}
              </div>
            ) : null}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setReviewing(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to Edit
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirm()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? 'Creating Poll...' : 'Confirm & Create Poll'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReview} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setKind('time')}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition ${
                  kind === 'time' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Clock className="h-4 w-4" />
                Time Slots
              </button>
              <button
                type="button"
                onClick={() => setKind('date')}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition ${
                  kind === 'date' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Calendar className="h-4 w-4" />
                Calendar Dates
              </button>
            </div>

            <div>
              <label htmlFor="poll-title" className="block text-sm font-medium text-slate-700">
                Title
              </label>
              <input
                id="poll-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Q3 Roadmap Sync"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="poll-location" className="block text-sm font-medium text-slate-700">
                  Location (optional)
                </label>
                <input
                  id="poll-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Room B / Video Call"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              {kind === 'time' ? (
                <div>
                  <label htmlFor="poll-duration" className="block text-sm font-medium text-slate-700">
                    Duration (minutes)
                  </label>
                  <input
                    id="poll-duration"
                    type="number"
                    min={15}
                    max={1440}
                    step={15}
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              ) : null}
            </div>

            {kind === 'time' ? (
              <div>
                <label htmlFor="poll-tz" className="block text-sm font-medium text-slate-700">
                  IANA Time Zone
                </label>
                <input
                  id="poll-tz"
                  value={timeZone}
                  onChange={(e) => setTimeZone(e.target.value)}
                  placeholder="America/New_York"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="poll-desc" className="block text-sm font-medium text-slate-700">
                Description (optional)
              </label>
              <textarea
                id="poll-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Agenda or scheduling notes"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700">
                  {kind === 'date' ? 'Candidate Dates' : 'Candidate Start Times'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (kind === 'date') {
                      const next = defaultUpcomingDates()[0]!;
                      setDateOptions((prev) => [...prev, next]);
                    } else {
                      const next = `${defaultUpcomingDates()[0]!}T14:00`;
                      setTimeOptions((prev) => [...prev, next]);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Option
                </button>
              </div>
              <div className="space-y-2">
                {(kind === 'date' ? dateOptions : timeOptions).map((value, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type={kind === 'date' ? 'date' : 'datetime-local'}
                      value={value}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (kind === 'date') {
                          setDateOptions((prev) => prev.map((v, i) => (i === idx ? next : v)));
                        } else {
                          setTimeOptions((prev) => prev.map((v, i) => (i === idx ? next : v)));
                        }
                      }}
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={(kind === 'date' ? dateOptions.length : timeOptions.length) <= 1}
                      onClick={() => {
                        if (kind === 'date') {
                          setDateOptions((prev) => prev.filter((_, i) => i !== idx));
                        } else {
                          setTimeOptions((prev) => prev.filter((_, i) => i !== idx));
                        }
                      }}
                      aria-label="Remove option"
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-sm text-slate-700">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowTentativeVotes}
                  onChange={(e) => setAllowTentativeVotes(e.target.checked)}
                />
                Allow &ldquo;If need be&rdquo; votes
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={requireEmail}
                  onChange={(e) => setRequireEmail(e.target.checked)}
                />
                Require participant email
              </label>
            </div>

            {validationError || error ? (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                {validationError ?? error}
              </div>
            ) : null}

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Review &amp; Confirm
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

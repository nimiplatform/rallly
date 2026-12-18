import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { Poll, PollOption } from '@/types/poll';
import {
  COMMON_TIME_ZONES,
  getBrowserTimeZone,
  isoToWallTimeParts,
  wallTimeInZoneToIso,
} from '@/lib/datetime';
import { createId, type CreatePollInput, type UpdatePollMetaInput } from '@/lib/poll-store';

interface PollModalProps {
  readonly mode: 'create' | 'edit';
  readonly poll?: Poll;
  readonly onClose: () => void;
  readonly onCreate: (input: CreatePollInput) => void;
  readonly onUpdate: (patch: UpdatePollMetaInput) => void;
}

interface EditableSlotRow {
  readonly id: string;
  readonly date: string;
  readonly time: string;
  readonly durationMinutes: number;
}

function defaultDateOffsets(): EditableSlotRow[] {
  const tomorrow = new Date(Date.now() + 86_400_000);
  const day2 = new Date(Date.now() + 2 * 86_400_000);
  return [
    { id: createId('opt'), date: tomorrow.toISOString().slice(0, 10), time: '10:00', durationMinutes: 60 },
    { id: createId('opt'), date: tomorrow.toISOString().slice(0, 10), time: '14:00', durationMinutes: 60 },
    { id: createId('opt'), date: day2.toISOString().slice(0, 10), time: '10:00', durationMinutes: 60 },
  ];
}

export function PollModal({ mode, poll, onClose, onCreate, onUpdate }: PollModalProps) {
  const initialPrimaryTz = poll?.primaryTimeZone ?? getBrowserTimeZone();
  const [title, setTitle] = useState(poll?.title ?? '');
  const [description, setDescription] = useState(poll?.description ?? '');
  const [location, setLocation] = useState(poll?.location ?? 'Video Call');
  const [organizer, setOrganizer] = useState(poll?.organizer ?? '');
  const [primaryTimeZone, setPrimaryTimeZone] = useState(initialPrimaryTz);
  const [secondaryTimeZone, setSecondaryTimeZone] = useState(poll?.secondaryTimeZone ?? '');

  const [slots, setSlots] = useState<EditableSlotRow[]>(() => {
    if (mode === 'edit' && poll) {
      return poll.options.map((opt) => {
        const parts = isoToWallTimeParts(opt.startIso, poll.primaryTimeZone);
        return {
          id: opt.id,
          date: parts.date,
          time: parts.time,
          durationMinutes: opt.durationMinutes,
        };
      });
    }
    return defaultDateOffsets();
  });

  const addSlotRow = () => {
    const last = slots.at(-1);
    setSlots((prev) => [
      ...prev,
      {
        id: createId('opt'),
        date: last?.date ?? new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
        time: '15:00',
        durationMinutes: last?.durationMinutes ?? 60,
      },
    ]);
  };

  const updateSlotRow = (id: string, patch: Partial<EditableSlotRow>) => {
    setSlots((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeSlotRow = (id: string) => {
    if (slots.length <= 1) return;
    setSlots((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || slots.length === 0) return;

    const normalizedOptions: PollOption[] = slots.map((row) => ({
      id: row.id,
      startIso: wallTimeInZoneToIso(row.date, row.time, primaryTimeZone),
      durationMinutes: row.durationMinutes,
    }));

    if (mode === 'create') {
      onCreate({
        title,
        description,
        location,
        organizer: organizer || 'Host',
        primaryTimeZone,
        secondaryTimeZone,
        options: normalizedOptions,
        participants: organizer.trim()
          ? [{ name: organizer.trim(), timeZone: primaryTimeZone }]
          : [],
      });
    } else {
      onUpdate({
        title,
        description,
        location,
        organizer,
        primaryTimeZone,
        secondaryTimeZone,
        options: normalizedOptions,
      });
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Create new poll' : 'Edit poll'}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {mode === 'create' ? 'Create New Poll' : 'Edit Poll'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Monthly Team Sync"
              data-testid="rallly-modal-title-input"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda, context, or meeting goals..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Organizer</label>
              <input
                type="text"
                value={organizer}
                onChange={(e) => setOrganizer(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Location</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Zoom, Meet, or Room"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Primary Timezone
              </label>
              <select
                value={primaryTimeZone}
                onChange={(e) => setPrimaryTimeZone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                {COMMON_TIME_ZONES.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Secondary Timezone (optional)
              </label>
              <select
                value={secondaryTimeZone}
                onChange={(e) => setSecondaryTimeZone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">None</option>
                {COMMON_TIME_ZONES.filter((tz) => tz.id !== primaryTimeZone).map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Candidate Date &amp; Time Slots ({slots.length})
              </label>
              <button
                type="button"
                onClick={addSlotRow}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Slot
              </button>
            </div>

            <div className="space-y-2">
              {slots.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2"
                >
                  <input
                    type="date"
                    required
                    value={row.date}
                    onChange={(e) => updateSlotRow(row.id, { date: e.target.value })}
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="time"
                    required
                    value={row.time}
                    onChange={(e) => updateSlotRow(row.id, { time: e.target.value })}
                    className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <select
                    value={row.durationMinutes}
                    onChange={(e) =>
                      updateSlotRow(row.id, { durationMinutes: Number(e.target.value) })
                    }
                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900"
                  >
                    <option value={30}>30m</option>
                    <option value={45}>45m</option>
                    <option value={60}>1h</option>
                    <option value={90}>1h 30m</option>
                    <option value={120}>2h</option>
                  </select>
                  <button
                    type="button"
                    disabled={slots.length <= 1}
                    onClick={() => removeSlotRow(row.id)}
                    aria-label="Remove slot"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="rallly-modal-save-btn"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {mode === 'create' ? 'Create Poll' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import {
  CalendarCheck2,
  Download,
  MapPin,
  Pencil,
  RotateCcw,
  User,
} from 'lucide-react';
import type { Poll } from '@/types/poll';
import {
  formatDuration,
  formatFullDateTime,
  formatSecondarySlotTime,
} from '@/lib/datetime';
import { VoteGlyph } from './VoteIcon';

interface PollHeaderCardProps {
  readonly poll: Poll;
  readonly onEditPoll: () => void;
  readonly onReopenPoll: () => void;
  readonly onDownloadIcs: (optionId?: string) => void;
}

export function PollHeaderCard({
  poll,
  onEditPoll,
  onReopenPoll,
  onDownloadIcs,
}: PollHeaderCardProps) {
  const finalizedOption =
    poll.status === 'finalized' && poll.finalizedOptionId
      ? poll.options.find((opt) => opt.id === poll.finalizedOptionId) ?? null
      : null;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
      {/* Iconic Rallly indigo top accent bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-indigo-500 to-violet-500" />

      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1
              data-testid="rallly-poll-title"
              className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl"
            >
              {poll.title}
            </h1>
            {poll.description ? (
              <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
                {poll.description}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onEditPoll}
            data-testid="rallly-edit-poll-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Poll
          </button>
        </div>

        {/* Metadata */}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
          {poll.organizer ? (
            <div className="inline-flex items-center gap-1.5">
              <User className="h-4 w-4 text-slate-400" />
              <span>Organized by {poll.organizer}</span>
            </div>
          ) : null}
          {poll.location ? (
            <div className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-slate-400" />
              <span>{poll.location}</span>
            </div>
          ) : null}
        </div>

        {/* Finalized confirmation banner */}
        {finalizedOption ? (
          <div
            data-testid="rallly-finalized-banner"
            className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                  Meeting Time Finalized
                </div>
                <div className="mt-0.5 text-sm font-semibold text-slate-950">
                  {formatFullDateTime(finalizedOption.startIso, poll.primaryTimeZone)} ·{' '}
                  {formatDuration(finalizedOption.durationMinutes)}
                </div>
                {poll.secondaryTimeZone && poll.secondaryTimeZone !== poll.primaryTimeZone ? (
                  <div className="text-xs text-emerald-900/80">
                    {formatSecondarySlotTime(
                      finalizedOption.startIso,
                      poll.primaryTimeZone,
                      poll.secondaryTimeZone,
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onDownloadIcs(finalizedOption.id)}
                data-testid="rallly-download-ics-btn"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download .ics Invite
              </button>
              <button
                type="button"
                onClick={onReopenPoll}
                data-testid="rallly-reopen-poll-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100/60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen Poll
              </button>
            </div>
          </div>
        ) : null}

        {/* Response Options Legend */}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="font-semibold text-slate-800">Response options</span>
              <span className="inline-flex items-center gap-1.5">
                <VoteGlyph choice="yes" size="sm" />
                <span>Yes</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <VoteGlyph choice="ifNeedBe" size="sm" />
                <span>If need be</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <VoteGlyph choice="no" size="sm" />
                <span>No</span>
              </span>
            </div>
            <span className="text-xs text-slate-400">
              Click any matrix cell to cycle availability
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

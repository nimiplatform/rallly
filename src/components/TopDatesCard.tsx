import { CalendarCheck2, Download, Star } from 'lucide-react';
import type { Poll, RankedPollOption } from '@/types/poll';
import {
  formatDayNumber,
  formatDuration,
  formatMonthShort,
  formatSecondarySlotTime,
  formatTime,
  formatWeekday,
} from '@/lib/datetime';

interface TopDatesCardProps {
  readonly poll: Poll;
  readonly ranked: readonly RankedPollOption[];
  readonly onFinalizeOption: (optionId: string) => void;
  readonly onDownloadIcs: (optionId: string) => void;
}

export function TopDatesCard({
  poll,
  ranked,
  onFinalizeOption,
  onDownloadIcs,
}: TopDatesCardProps) {
  const contenders = ranked.filter((item) => item.availableCount > 0).slice(0, 3);
  if (contenders.length === 0 || poll.status === 'finalized') {
    return null;
  }

  const total = Math.max(1, poll.participants.length);
  const leader = contenders[0];

  return (
    <section
      data-testid="rallly-top-dates"
      className="rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
          <h2 className="text-sm font-semibold text-slate-900">Top Consensus Slots</h2>
          {leader.isTied ? (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200/70">
              Tied for #1
            </span>
          ) : null}
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          Ranked across {poll.participants.length} participants
        </span>
      </div>

      <ul className="divide-y divide-slate-100">
        {contenders.map((item, idx) => {
          const yesPct = Math.round((item.yesCount / total) * 100);
          const ifNeedBePct = Math.round((item.ifNeedBeCount / total) * 100);
          const secondary = formatSecondarySlotTime(
            item.option.startIso,
            poll.primaryTimeZone,
            poll.secondaryTimeZone,
          );

          return (
            <li
              key={item.option.id}
              className={`flex flex-wrap items-center gap-4 px-5 py-3.5 ${
                item.isBest ? 'bg-indigo-50/35' : ''
              }`}
            >
              {/* Date Tile */}
              <div
                className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-center ${
                  item.isBest
                    ? 'border-indigo-200 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-800'
                }`}
              >
                <span className="text-[10px] font-semibold uppercase leading-none opacity-85">
                  {formatMonthShort(item.option.startIso, poll.primaryTimeZone)}
                </span>
                <span className="mt-0.5 text-base font-bold leading-none tabular-nums">
                  {formatDayNumber(item.option.startIso, poll.primaryTimeZone)}
                </span>
              </div>

              {/* Slot Timing */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {formatWeekday(item.option.startIso, poll.primaryTimeZone)},{' '}
                    {formatTime(item.option.startIso, poll.primaryTimeZone)}
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
                    {formatDuration(item.option.durationMinutes)}
                  </span>
                  {item.isBest ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      Best consensus
                    </span>
                  ) : null}
                </div>
                {secondary ? (
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">{secondary}</div>
                ) : null}
                {/* Availability Progress Bar */}
                <div className="mt-2 flex items-center gap-3">
                  <div className="flex h-2 w-36 overflow-hidden rounded-full bg-slate-100 sm:w-48">
                    {yesPct > 0 ? (
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${yesPct}%` }}
                      />
                    ) : null}
                    {ifNeedBePct > 0 ? (
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${ifNeedBePct}%` }}
                      />
                    ) : null}
                  </div>
                  <span className="text-xs text-slate-600 tabular-nums">
                    <strong className="font-semibold text-slate-900">
                      {item.availableCount}/{poll.participants.length}
                    </strong>{' '}
                    ({item.yesCount} Yes
                    {item.ifNeedBeCount > 0 ? `, ${item.ifNeedBeCount} If need be` : ''})
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadIcs(item.option.id)}
                  title="Download .ics calendar invite"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.ics</span>
                </button>
                <button
                  type="button"
                  onClick={() => onFinalizeOption(item.option.id)}
                  data-testid={idx === 0 ? 'rallly-finalize-best-btn' : `rallly-finalize-${item.option.id}`}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    item.isBest
                      ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                  <span>Finalize</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

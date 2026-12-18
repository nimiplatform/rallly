import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Globe,
  Plus,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Poll, PollOption, RankedPollOption, VoteChoice } from '@/types/poll';
import {
  COMMON_TIME_ZONES,
  formatDateKey,
  formatDayNumber,
  formatDuration,
  formatMonthYear,
  formatSecondarySlotTime,
  formatTime,
  formatWeekday,
  getInitials,
  shortTimeZoneCity,
  wallTimeInZoneToIso,
} from '@/lib/datetime';
import { VoteGlyph, voteLabel } from './VoteIcon';

interface PollMatrixProps {
  readonly poll: Poll;
  readonly ranked: readonly RankedPollOption[];
  readonly onCycleVote: (participantId: string, optionId: string) => void;
  readonly onAddParticipant: (input: {
    readonly name: string;
    readonly timeZone?: string;
    readonly votes: Record<string, VoteChoice>;
  }) => void;
  readonly onRemoveParticipant: (participantId: string) => void;
  readonly onAddOption: (input: { readonly startIso: string; readonly durationMinutes: number }) => void;
  readonly onRemoveOption: (optionId: string) => void;
  readonly onFinalizeOption: (optionId: string) => void;
  readonly onChangeTimeZones: (primaryTimeZone: string, secondaryTimeZone: string) => void;
}

interface MonthGroup {
  readonly label: string;
  readonly colSpan: number;
}

interface DateGroup {
  readonly key: string;
  readonly weekday: string;
  readonly dayNumber: string;
  readonly options: PollOption[];
}

export function PollMatrix({
  poll,
  ranked,
  onCycleVote,
  onAddParticipant,
  onRemoveParticipant,
  onAddOption,
  onRemoveOption,
  onFinalizeOption,
  onChangeTimeZones,
}: PollMatrixProps) {
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [newName, setNewName] = useState('');
  const [newParticipantTz, setNewParticipantTz] = useState(poll.primaryTimeZone);
  const [draftVotes, setDraftVotes] = useState<Record<string, VoteChoice>>({});

  const [addingSlot, setAddingSlot] = useState(false);
  const [slotDate, setSlotDate] = useState(() => {
    const last = poll.options.at(-1);
    if (last) return formatDateKey(last.startIso, poll.primaryTimeZone);
    return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  });
  const [slotTime, setSlotTime] = useState('10:00');
  const [slotDuration, setSlotDuration] = useState(60);

  const rankedById = useMemo(
    () => new Map(ranked.map((item) => [item.option.id, item])),
    [ranked],
  );

  const sortedOptions = useMemo(
    () =>
      [...poll.options].sort(
        (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime(),
      ),
    [poll.options],
  );

  const { monthGroups, dateGroups } = useMemo(() => {
    const months: MonthGroup[] = [];
    const dates: DateGroup[] = [];

    for (const opt of sortedOptions) {
      const mLabel = formatMonthYear(opt.startIso, poll.primaryTimeZone).toUpperCase();
      const prevMonth = months.at(-1);
      if (prevMonth && prevMonth.label === mLabel) {
        months[months.length - 1] = { ...prevMonth, colSpan: prevMonth.colSpan + 1 };
      } else {
        months.push({ label: mLabel, colSpan: 1 });
      }

      const dKey = formatDateKey(opt.startIso, poll.primaryTimeZone);
      const prevDate = dates.at(-1);
      if (prevDate && prevDate.key === dKey) {
        prevDate.options.push(opt);
      } else {
        dates.push({
          key: dKey,
          weekday: formatWeekday(opt.startIso, poll.primaryTimeZone),
          dayNumber: formatDayNumber(opt.startIso, poll.primaryTimeZone),
          options: [opt],
        });
      }
    }

    return { monthGroups: months, dateGroups: dates };
  }, [sortedOptions, poll.primaryTimeZone]);

  const toggleDraftVote = (optionId: string) => {
    setDraftVotes((prev) => {
      const cur = prev[optionId];
      const next = { ...prev };
      if (cur === undefined) next[optionId] = 'yes';
      else if (cur === 'yes') next[optionId] = 'ifNeedBe';
      else if (cur === 'ifNeedBe') next[optionId] = 'no';
      else delete next[optionId];
      return next;
    });
  };

  const handleSaveParticipant = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddParticipant({
      name: trimmed,
      timeZone: newParticipantTz,
      votes: draftVotes,
    });
    setNewName('');
    setDraftVotes({});
    setAddingParticipant(false);
  };

  const handleSaveSlot = (event: React.FormEvent) => {
    event.preventDefault();
    if (!slotDate || !slotTime) return;
    onAddOption({
      startIso: wallTimeInZoneToIso(slotDate, slotTime, poll.primaryTimeZone),
      durationMinutes: slotDuration,
    });
    setAddingSlot(false);
  };

  const showSecondary =
    Boolean(poll.secondaryTimeZone) && poll.secondaryTimeZone !== poll.primaryTimeZone;

  return (
    <section
      data-testid="rallly-matrix"
      className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      {/* Matrix Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Participants</h2>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
            {poll.participants.length}
          </span>
          <button
            type="button"
            onClick={() => {
              setAddingParticipant((prev) => !prev);
              setNewParticipantTz(poll.primaryTimeZone);
            }}
            data-testid="rallly-add-participant-btn"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add participant</span>
          </button>
        </div>

        {/* Timezones + Add Slot */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1 text-slate-700">
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            <span className="sr-only">Primary timezone</span>
            <select
              aria-label="Primary timezone"
              value={poll.primaryTimeZone}
              onChange={(e) => onChangeTimeZones(e.target.value, poll.secondaryTimeZone)}
              className="bg-transparent font-medium text-slate-800 focus:outline-none"
            >
              {COMMON_TIME_ZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.city} ({tz.id})
                </option>
              ))}
              {!COMMON_TIME_ZONES.some((tz) => tz.id === poll.primaryTimeZone) ? (
                <option value={poll.primaryTimeZone}>{poll.primaryTimeZone}</option>
              ) : null}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-600">
            <span className="text-slate-400">Compare:</span>
            <select
              aria-label="Secondary timezone"
              value={poll.secondaryTimeZone}
              onChange={(e) => onChangeTimeZones(poll.primaryTimeZone, e.target.value)}
              className="bg-transparent font-medium text-slate-700 focus:outline-none"
            >
              <option value="">Off</option>
              {COMMON_TIME_ZONES.filter((tz) => tz.id !== poll.primaryTimeZone).map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.city}
                </option>
              ))}
              {poll.secondaryTimeZone &&
              poll.secondaryTimeZone !== poll.primaryTimeZone &&
              !COMMON_TIME_ZONES.some((tz) => tz.id === poll.secondaryTimeZone) ? (
                <option value={poll.secondaryTimeZone}>{poll.secondaryTimeZone}</option>
              ) : null}
            </select>
          </label>

          <span className="hidden text-slate-300 sm:inline">|</span>
          <span className="font-medium text-slate-500 tabular-nums">
            {poll.options.length} {poll.options.length === 1 ? 'option' : 'options'}
          </span>

          <button
            type="button"
            onClick={() => setAddingSlot((prev) => !prev)}
            data-testid="rallly-add-slot-btn"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Add slot</span>
          </button>
        </div>
      </div>

      {/* Inline Quick Add Slot Bar */}
      {addingSlot ? (
        <form
          onSubmit={handleSaveSlot}
          className="flex flex-wrap items-end gap-3 border-b border-indigo-100 bg-indigo-50/40 px-5 py-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-medium text-slate-700">Date</label>
            <input
              type="date"
              required
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Start time ({shortTimeZoneCity(poll.primaryTimeZone)})
            </label>
            <input
              type="time"
              required
              value={slotTime}
              onChange={(e) => setSlotTime(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">Duration</label>
            <select
              value={slotDuration}
              onChange={(e) => setSlotDuration(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value={30}>30 min</option>
              <option value={45}>45 min</option>
              <option value={60}>1 hour</option>
              <option value={90}>1h 30m</option>
              <option value={120}>2 hours</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Option
            </button>
            <button
              type="button"
              onClick={() => setAddingSlot(false)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {/* Responsive Matrix Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left">
          <thead>
            {/* Row 1: Month Year */}
            <tr className="border-b border-slate-200/80">
              <th
                rowSpan={3}
                className="w-56 min-w-52 border-r border-slate-200/80 bg-slate-50/40 px-5 py-3 align-bottom text-xs font-medium text-slate-400"
              >
                {showSecondary
                  ? `${shortTimeZoneCity(poll.primaryTimeZone)} / ${shortTimeZoneCity(poll.secondaryTimeZone)}`
                  : shortTimeZoneCity(poll.primaryTimeZone)}
              </th>
              {monthGroups.map((month, idx) => (
                <th
                  key={`${month.label}-${idx}`}
                  colSpan={month.colSpan}
                  className="border-r border-slate-200/70 bg-slate-50/40 px-3 py-2 text-[11px] font-semibold tracking-wider text-slate-500 last:border-r-0"
                >
                  {month.label}
                </th>
              ))}
            </tr>

            {/* Row 2: Weekday + Day Number */}
            <tr className="border-b border-slate-100">
              {dateGroups.map((group) => (
                <th
                  key={group.key}
                  colSpan={group.options.length}
                  className="border-r border-slate-200/70 px-3 pt-2.5 pb-1.5 text-center last:border-r-0"
                >
                  <div className="text-xs font-medium text-slate-500">{group.weekday}</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums">
                    {group.dayNumber}
                  </div>
                </th>
              ))}
            </tr>

            {/* Row 3: Time Slots + Consensus Totals */}
            <tr className="border-b border-slate-200/90">
              {sortedOptions.map((opt) => {
                const stats = rankedById.get(opt.id);
                const isBest = Boolean(stats?.isBest);
                const isFinalized =
                  poll.status === 'finalized' && poll.finalizedOptionId === opt.id;
                const secondary = formatSecondarySlotTime(
                  opt.startIso,
                  poll.primaryTimeZone,
                  poll.secondaryTimeZone,
                );

                return (
                  <th
                    key={opt.id}
                    data-testid={`option-col-${opt.id}`}
                    data-best={isBest ? 'true' : 'false'}
                    className={`group relative min-w-32 border-r border-slate-200/70 px-2.5 pt-2 pb-3 text-center align-top last:border-r-0 ${
                      isFinalized
                        ? 'bg-emerald-50/70'
                        : isBest
                          ? 'bg-indigo-50/55'
                          : 'bg-white'
                    }`}
                  >
                    {poll.options.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => onRemoveOption(opt.id)}
                        title="Remove time slot"
                        aria-label={`Remove ${formatTime(opt.startIso, poll.primaryTimeZone)} slot`}
                        className="absolute top-1.5 right-1.5 rounded p-0.5 text-slate-300 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : null}

                    <div className="text-xs font-semibold text-slate-900 tabular-nums">
                      {formatTime(opt.startIso, poll.primaryTimeZone)}
                    </div>

                    {secondary ? (
                      <div className="mt-0.5 text-[11px] font-normal text-slate-500 tabular-nums">
                        {secondary}
                      </div>
                    ) : null}

                    <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-normal text-slate-400 tabular-nums">
                      <Clock className="h-3 w-3" />
                      <span>{formatDuration(opt.durationMinutes)}</span>
                    </div>

                    {/* Vote count + best consensus indicator */}
                    <div className="mt-2 flex items-center justify-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                          isFinalized
                            ? 'bg-emerald-600 text-white'
                            : isBest
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isFinalized ? (
                          <Check className="h-3 w-3" />
                        ) : isBest ? (
                          <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                        ) : (
                          <Users className="h-3 w-3 text-slate-400" />
                        )}
                        <span>{stats?.availableCount ?? 0}</span>
                      </span>
                      {stats && stats.ifNeedBeCount > 0 ? (
                        <span
                          title={`${stats.ifNeedBeCount} if need be`}
                          className="h-2 w-2 rounded-full bg-amber-400"
                        />
                      ) : null}
                    </div>

                    {poll.status !== 'finalized' ? (
                      <button
                        type="button"
                        onClick={() => onFinalizeOption(opt.id)}
                        className="mt-2 text-[11px] font-medium text-indigo-600 opacity-0 transition-opacity hover:underline group-hover:opacity-100 focus:opacity-100"
                      >
                        Pick slot
                      </button>
                    ) : isFinalized ? (
                      <div className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                        Selected
                      </div>
                    ) : null}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {poll.participants.map((participant) => (
              <tr key={participant.id} className="group/row hover:bg-slate-50/50">
                <td className="border-r border-slate-200/80 px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
                        {getInitials(participant.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900">
                          {participant.name}
                        </div>
                        {participant.timeZone ? (
                          <div className="truncate text-[11px] text-slate-400">
                            {shortTimeZoneCity(participant.timeZone)}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveParticipant(participant.id)}
                      aria-label={`Remove ${participant.name}`}
                      className="rounded-md p-1 text-slate-300 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover/row:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>

                {sortedOptions.map((opt) => {
                  const choice = participant.votes[opt.id];
                  const stats = rankedById.get(opt.id);
                  const isBest = Boolean(stats?.isBest);
                  const isFinalized =
                    poll.status === 'finalized' && poll.finalizedOptionId === opt.id;

                  return (
                    <td
                      key={opt.id}
                      className={`border-r border-slate-100 p-0 text-center last:border-r-0 ${
                        isFinalized
                          ? 'bg-emerald-50/35'
                          : isBest
                            ? 'bg-indigo-50/25'
                            : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onCycleVote(participant.id, opt.id)}
                        data-testid={`vote-cell-${participant.id}-${opt.id}`}
                        data-vote={choice ?? 'none'}
                        aria-label={`${participant.name} for ${formatTime(opt.startIso, poll.primaryTimeZone)}: ${voteLabel(choice)}. Click to change.`}
                        className="group flex h-12 w-full items-center justify-center transition-colors hover:bg-slate-100/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
                      >
                        <VoteGlyph choice={choice} />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Inline Add Participant Row */}
            {addingParticipant ? (
              <tr className="bg-indigo-50/35">
                <td className="border-r border-slate-200/80 px-4 py-3">
                  <div className="space-y-2">
                    <input
                      type="text"
                      autoFocus
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveParticipant();
                        }
                      }}
                      placeholder="Participant name..."
                      data-testid="rallly-participant-name-input"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSaveParticipant}
                        data-testid="rallly-participant-save-btn"
                        disabled={!newName.trim()}
                        className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingParticipant(false);
                          setNewName('');
                          setDraftVotes({});
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </td>
                {sortedOptions.map((opt) => {
                  const choice = draftVotes[opt.id];
                  return (
                    <td
                      key={opt.id}
                      className="border-r border-slate-100 p-0 text-center last:border-r-0"
                    >
                      <button
                        type="button"
                        onClick={() => toggleDraftVote(opt.id)}
                        aria-label={`Set new participant availability for ${formatTime(opt.startIso, poll.primaryTimeZone)}: ${voteLabel(choice)}`}
                        className="group flex h-16 w-full items-center justify-center transition-colors hover:bg-indigo-100/50"
                      >
                        <VoteGlyph choice={choice} />
                      </button>
                    </td>
                  );
                })}
              </tr>
            ) : null}

            {poll.participants.length === 0 && !addingParticipant ? (
              <tr>
                <td
                  colSpan={sortedOptions.length + 1}
                  className="px-6 py-10 text-center text-sm text-slate-500"
                >
                  No participants yet. Click <strong>Add participant</strong> to start collecting
                  availability votes.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import type {
  AiPollDraft,
  Participant,
  Poll,
  PollComment,
  PollOption,
  VoteChoice,
} from '@/types/poll';
import { normalizeTimeZone } from './datetime';
import { createSeedPolls } from './seed';

export const POLLS_STORAGE_KEY = 'rallly.local.polls.v1';
export const ACTIVE_POLL_STORAGE_KEY = 'rallly.local.activePollId.v1';

export interface PollStoreState {
  readonly polls: Poll[];
  readonly activePollId: string;
}

export interface CreatePollInput {
  readonly title: string;
  readonly description?: string;
  readonly location?: string;
  readonly organizer?: string;
  readonly primaryTimeZone: string;
  readonly secondaryTimeZone?: string;
  readonly options: readonly {
    readonly startIso: string;
    readonly durationMinutes: number;
    readonly note?: string;
  }[];
  readonly participants?: readonly {
    readonly name: string;
    readonly role?: string;
    readonly timeZone?: string;
    readonly votes?: Record<string, VoteChoice>;
  }[];
}

export interface UpdatePollMetaInput {
  readonly title?: string;
  readonly description?: string;
  readonly location?: string;
  readonly organizer?: string;
  readonly primaryTimeZone?: string;
  readonly secondaryTimeZone?: string;
  readonly options?: PollOption[];
}

export function createId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function nextVoteChoice(current: VoteChoice | undefined): VoteChoice | undefined {
  if (current === undefined) return 'yes';
  if (current === 'yes') return 'ifNeedBe';
  if (current === 'ifNeedBe') return 'no';
  return undefined;
}

function isValidVoteChoice(value: unknown): value is VoteChoice {
  return value === 'yes' || value === 'ifNeedBe' || value === 'no';
}

function sanitizePoll(raw: unknown): Poll | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title) return null;

  const rawOptions = Array.isArray(record.options) ? record.options : [];
  const options: PollOption[] = [];
  for (const item of rawOptions) {
    if (!item || typeof item !== 'object') continue;
    const opt = item as Record<string, unknown>;
    const startIso = typeof opt.startIso === 'string' ? opt.startIso : '';
    const parsedDate = new Date(startIso);
    if (!startIso || Number.isNaN(parsedDate.getTime())) continue;
    const durationMinutes =
      typeof opt.durationMinutes === 'number' && Number.isFinite(opt.durationMinutes)
        ? Math.max(15, Math.min(720, Math.round(opt.durationMinutes)))
        : 60;
    options.push({
      id: typeof opt.id === 'string' && opt.id.trim() ? opt.id.trim() : createId('opt'),
      startIso: parsedDate.toISOString(),
      durationMinutes,
      ...(typeof opt.note === 'string' && opt.note.trim() ? { note: opt.note.trim() } : {}),
    });
  }
  if (options.length === 0) return null;

  const optionIds = new Set(options.map((opt) => opt.id));
  const rawParticipants = Array.isArray(record.participants) ? record.participants : [];
  const participants: Participant[] = [];
  for (const item of rawParticipants) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name) continue;
    const votes: Record<string, VoteChoice> = {};
    if (p.votes && typeof p.votes === 'object') {
      for (const [optId, choice] of Object.entries(p.votes as Record<string, unknown>)) {
        if (optionIds.has(optId) && isValidVoteChoice(choice)) {
          votes[optId] = choice;
        }
      }
    }
    participants.push({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : createId('part'),
      name,
      ...(typeof p.role === 'string' && p.role.trim() ? { role: p.role.trim() } : {}),
      ...(typeof p.timeZone === 'string' && p.timeZone.trim()
        ? { timeZone: normalizeTimeZone(p.timeZone) }
        : {}),
      votes,
    });
  }

  const rawComments = Array.isArray(record.comments) ? record.comments : [];
  const comments: PollComment[] = [];
  for (const item of rawComments) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const author = typeof c.author === 'string' ? c.author.trim() : '';
    const text = typeof c.text === 'string' ? c.text.trim() : '';
    if (!author || !text) continue;
    comments.push({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : createId('cmt'),
      author,
      text,
      createdAt:
        typeof c.createdAt === 'string' && !Number.isNaN(new Date(c.createdAt).getTime())
          ? c.createdAt
          : new Date().toISOString(),
    });
  }

  const finalizedOptionId =
    typeof record.finalizedOptionId === 'string' && optionIds.has(record.finalizedOptionId)
      ? record.finalizedOptionId
      : null;
  const status = record.status === 'finalized' && finalizedOptionId ? 'finalized' : 'open';
  const nowIso = new Date().toISOString();

  return {
    id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : createId('poll'),
    title,
    description: typeof record.description === 'string' ? record.description.trim() : '',
    location: typeof record.location === 'string' ? record.location.trim() : '',
    organizer: typeof record.organizer === 'string' ? record.organizer.trim() : '',
    primaryTimeZone: normalizeTimeZone(
      typeof record.primaryTimeZone === 'string' ? record.primaryTimeZone : undefined,
      'America/Los_Angeles',
    ),
    secondaryTimeZone:
      typeof record.secondaryTimeZone === 'string' && record.secondaryTimeZone.trim()
        ? normalizeTimeZone(record.secondaryTimeZone)
        : '',
    status,
    finalizedOptionId,
    options,
    participants,
    comments,
    createdAt:
      typeof record.createdAt === 'string' && !Number.isNaN(new Date(record.createdAt).getTime())
        ? record.createdAt
        : nowIso,
    updatedAt:
      typeof record.updatedAt === 'string' && !Number.isNaN(new Date(record.updatedAt).getTime())
        ? record.updatedAt
        : nowIso,
  };
}

export function loadPollStoreState(storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null): PollStoreState {
  const fallbackPolls = createSeedPolls();
  if (!storage) {
    return { polls: fallbackPolls, activePollId: fallbackPolls[0].id };
  }
  try {
    const rawPolls = storage.getItem(POLLS_STORAGE_KEY);
    const savedActiveId = storage.getItem(ACTIVE_POLL_STORAGE_KEY);
    if (!rawPolls) {
      return { polls: fallbackPolls, activePollId: fallbackPolls[0].id };
    }
    const parsed = JSON.parse(rawPolls);
    if (!Array.isArray(parsed)) {
      return { polls: fallbackPolls, activePollId: fallbackPolls[0].id };
    }
    const valid = parsed.map(sanitizePoll).filter((poll): poll is Poll => poll !== null);
    if (valid.length === 0) {
      return { polls: fallbackPolls, activePollId: fallbackPolls[0].id };
    }
    const activePollId =
      savedActiveId && valid.some((poll) => poll.id === savedActiveId)
        ? savedActiveId
        : valid[0].id;
    return { polls: valid, activePollId };
  } catch {
    return { polls: fallbackPolls, activePollId: fallbackPolls[0].id };
  }
}

export function persistPollStoreState(
  state: PollStoreState,
  storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): void {
  if (!storage) return;
  try {
    storage.setItem(POLLS_STORAGE_KEY, JSON.stringify(state.polls));
    storage.setItem(ACTIVE_POLL_STORAGE_KEY, state.activePollId);
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function createPollRecord(input: CreatePollInput): Poll {
  const nowIso = new Date().toISOString();
  const options: PollOption[] = [...input.options]
    .filter((opt) => !Number.isNaN(new Date(opt.startIso).getTime()))
    .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime())
    .map((opt) => ({
      id: createId('opt'),
      startIso: new Date(opt.startIso).toISOString(),
      durationMinutes: Math.max(15, Math.min(720, Math.round(opt.durationMinutes || 60))),
      ...(opt.note?.trim() ? { note: opt.note.trim() } : {}),
    }));

  if (options.length === 0) {
    throw new Error('A poll requires at least one valid date/time slot.');
  }

  const participants: Participant[] = (input.participants ?? [])
    .map((p) => ({
      id: createId('part'),
      name: p.name.trim(),
      ...(p.role?.trim() ? { role: p.role.trim() } : {}),
      ...(p.timeZone?.trim() ? { timeZone: normalizeTimeZone(p.timeZone) } : {}),
      votes: { ...(p.votes ?? {}) },
    }))
    .filter((p) => p.name.length > 0);

  return {
    id: createId('poll'),
    title: input.title.trim() || 'Untitled Meeting Poll',
    description: (input.description ?? '').trim(),
    location: (input.location ?? '').trim(),
    organizer: (input.organizer ?? '').trim() || 'Host',
    primaryTimeZone: normalizeTimeZone(input.primaryTimeZone, 'America/Los_Angeles'),
    secondaryTimeZone: input.secondaryTimeZone?.trim()
      ? normalizeTimeZone(input.secondaryTimeZone)
      : '',
    status: 'open',
    finalizedOptionId: null,
    options,
    participants,
    comments: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function createPollFromAiDraft(draft: AiPollDraft): Poll {
  return createPollRecord({
    title: draft.title,
    description: draft.description,
    location: draft.location,
    organizer: draft.organizer,
    primaryTimeZone: draft.primaryTimeZone,
    secondaryTimeZone: draft.secondaryTimeZone,
    options: draft.options,
    participants: draft.suggestedParticipants.map((name) => ({ name })),
  });
}

export function addPollToState(state: PollStoreState, poll: Poll): PollStoreState {
  return {
    polls: [poll, ...state.polls],
    activePollId: poll.id,
  };
}

export function updatePollInState(
  state: PollStoreState,
  pollId: string,
  updater: (poll: Poll) => Poll,
): PollStoreState {
  let changed = false;
  const polls = state.polls.map((poll) => {
    if (poll.id !== pollId) return poll;
    changed = true;
    return {
      ...updater(poll),
      updatedAt: new Date().toISOString(),
    };
  });
  return changed ? { ...state, polls } : state;
}

export function deletePollFromState(state: PollStoreState, pollId: string): PollStoreState {
  const remaining = state.polls.filter((poll) => poll.id !== pollId);
  if (remaining.length === 0) {
    const seeded = createSeedPolls();
    return { polls: seeded, activePollId: seeded[0].id };
  }
  const activePollId =
    state.activePollId === pollId ? remaining[0].id : state.activePollId;
  return { polls: remaining, activePollId };
}

export function updatePollMeta(poll: Poll, patch: UpdatePollMetaInput): Poll {
  const nextOptions = patch.options
    ? [...patch.options].sort(
        (a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime(),
      )
    : poll.options;
  const validOptionIds = new Set(nextOptions.map((opt) => opt.id));
  const finalizedOptionId =
    poll.finalizedOptionId && validOptionIds.has(poll.finalizedOptionId)
      ? poll.finalizedOptionId
      : null;

  return {
    ...poll,
    title: patch.title !== undefined ? patch.title.trim() || poll.title : poll.title,
    description: patch.description !== undefined ? patch.description.trim() : poll.description,
    location: patch.location !== undefined ? patch.location.trim() : poll.location,
    organizer: patch.organizer !== undefined ? patch.organizer.trim() : poll.organizer,
    primaryTimeZone:
      patch.primaryTimeZone !== undefined
        ? normalizeTimeZone(patch.primaryTimeZone, poll.primaryTimeZone)
        : poll.primaryTimeZone,
    secondaryTimeZone:
      patch.secondaryTimeZone !== undefined
        ? patch.secondaryTimeZone.trim()
          ? normalizeTimeZone(patch.secondaryTimeZone)
          : ''
        : poll.secondaryTimeZone,
    options: nextOptions,
    finalizedOptionId,
    status: finalizedOptionId ? poll.status : 'open',
    participants: poll.participants.map((participant) => {
      const cleanedVotes: Record<string, VoteChoice> = {};
      for (const [optId, vote] of Object.entries(participant.votes)) {
        if (validOptionIds.has(optId)) cleanedVotes[optId] = vote;
      }
      return { ...participant, votes: cleanedVotes };
    }),
  };
}

export function addOptionToPoll(
  poll: Poll,
  option: { startIso: string; durationMinutes: number; note?: string },
): Poll {
  const newOption: PollOption = {
    id: createId('opt'),
    startIso: new Date(option.startIso).toISOString(),
    durationMinutes: Math.max(15, Math.min(720, Math.round(option.durationMinutes || 60))),
    ...(option.note?.trim() ? { note: option.note.trim() } : {}),
  };
  return updatePollMeta(poll, { options: [...poll.options, newOption] });
}

export function removeOptionFromPoll(poll: Poll, optionId: string): Poll {
  if (poll.options.length <= 1) return poll;
  return updatePollMeta(poll, {
    options: poll.options.filter((opt) => opt.id !== optionId),
  });
}

export function addParticipantToPoll(
  poll: Poll,
  input: { name: string; role?: string; timeZone?: string; votes?: Record<string, VoteChoice> },
): Poll {
  const name = input.name.trim();
  if (!name) return poll;
  const participant: Participant = {
    id: createId('part'),
    name,
    ...(input.role?.trim() ? { role: input.role.trim() } : {}),
    ...(input.timeZone?.trim() ? { timeZone: normalizeTimeZone(input.timeZone) } : {}),
    votes: { ...(input.votes ?? {}) },
  };
  return {
    ...poll,
    participants: [...poll.participants, participant],
  };
}

export function removeParticipantFromPoll(poll: Poll, participantId: string): Poll {
  return {
    ...poll,
    participants: poll.participants.filter((p) => p.id !== participantId),
  };
}

export function setParticipantVote(
  poll: Poll,
  participantId: string,
  optionId: string,
  choice: VoteChoice | undefined,
): Poll {
  return {
    ...poll,
    participants: poll.participants.map((participant) => {
      if (participant.id !== participantId) return participant;
      const nextVotes = { ...participant.votes };
      if (choice === undefined) {
        delete nextVotes[optionId];
      } else {
        nextVotes[optionId] = choice;
      }
      return { ...participant, votes: nextVotes };
    }),
  };
}

export function cycleParticipantVote(
  poll: Poll,
  participantId: string,
  optionId: string,
): Poll {
  const participant = poll.participants.find((p) => p.id === participantId);
  if (!participant) return poll;
  return setParticipantVote(poll, participantId, optionId, nextVoteChoice(participant.votes[optionId]));
}

export function addCommentToPoll(poll: Poll, author: string, text: string): Poll {
  const cleanAuthor = author.trim();
  const cleanText = text.trim();
  if (!cleanAuthor || !cleanText) return poll;
  const comment: PollComment = {
    id: createId('cmt'),
    author: cleanAuthor,
    text: cleanText,
    createdAt: new Date().toISOString(),
  };
  return {
    ...poll,
    comments: [...poll.comments, comment],
  };
}

export function deleteCommentFromPoll(poll: Poll, commentId: string): Poll {
  return {
    ...poll,
    comments: poll.comments.filter((c) => c.id !== commentId),
  };
}

export function finalizePollOption(poll: Poll, optionId: string): Poll {
  if (!poll.options.some((opt) => opt.id === optionId)) return poll;
  return {
    ...poll,
    status: 'finalized',
    finalizedOptionId: optionId,
  };
}

export function reopenPoll(poll: Poll): Poll {
  return {
    ...poll,
    status: 'open',
    finalizedOptionId: null,
  };
}

export function exportPollJson(poll: Poll): string {
  return JSON.stringify(
    {
      format: 'rallly.poll/v1',
      exportedAt: new Date().toISOString(),
      poll,
    },
    null,
    2,
  );
}

export function importPollJson(rawJson: string): Poll {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON. Paste a valid Rallly poll export.');
  }
  const candidate =
    parsed && typeof parsed === 'object' && 'poll' in (parsed as Record<string, unknown>)
      ? (parsed as Record<string, unknown>).poll
      : parsed;
  const sanitized = sanitizePoll(candidate);
  if (!sanitized) {
    throw new Error('JSON does not contain a valid Rallly poll with a title and at least one time slot.');
  }
  // Assign a fresh poll ID so importing never collides with an existing local poll.
  return {
    ...sanitized,
    id: createId('poll'),
    updatedAt: new Date().toISOString(),
  };
}

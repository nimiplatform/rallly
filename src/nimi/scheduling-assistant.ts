import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import {
  formatPollOptionLabel,
  getVoteCount,
  resolveParticipantVoteForOption,
} from '@/core/rallly-api';
import {
  isDateOption,
  type CreateRalllyPollInput,
  type RalllyParticipant,
  type RalllyPoll,
  type RalllyPollResults,
} from '@/core/rallly-types';
import {
  getNimiAccountEpoch,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  requireNimiRuntime,
  type NimiRequireRuntimeBlockedResult,
  type RequireRuntimeFn,
} from './runtime';

export const SCHEDULER_SLOT_ID = 'scheduler';
export const SCHEDULER_MAX_TOKENS = 1600;

export type SchedulingAssistantMode = 'consensus-brief' | 'poll-draft';

export interface SchedulingAssistantContext {
  readonly serverLabel: string;
  readonly activePoll?: RalllyPoll | null;
  readonly results?: RalllyPollResults | null;
  readonly participants?: readonly RalllyParticipant[];
  readonly viewerTimeZone?: string;
}

export type SchedulingAssistantOutcome =
  | {
      readonly status: 'completed';
      readonly text: string;
      readonly parsedDraft?: CreateRalllyPollInput | null;
    }
  | {
      readonly status: 'cancelled';
      readonly partialText: string;
    }
  | {
      readonly status: 'connection-required';
      readonly blocked: NimiRequireRuntimeBlockedResult;
    }
  | {
      readonly status: 'failed';
      readonly message: string;
      readonly partialText: string;
    };

function summarizeLivePollContext(context: SchedulingAssistantContext): string {
  const { activePoll, results, participants = [], viewerTimeZone } = context;
  if (!activePoll) {
    return 'No specific Rallly poll is currently selected.';
  }

  const lines: string[] = [
    `Live Rallly Poll: "${activePoll.title}" (ID: ${activePoll.id})`,
    `Status: ${activePoll.status} | Kind: ${activePoll.kind} | Participants: ${activePoll.participantCount}`,
    ...(activePoll.location ? [`Location: ${activePoll.location}`] : []),
    ...(activePoll.description ? [`Description: ${activePoll.description}`] : []),
    `Share Link: ${activePoll.inviteUrl}`,
    '',
    'Options & Live Server Vote Tallies:',
  ];

  const optionRows = results?.options ?? [];
  if (optionRows.length > 0) {
    for (const opt of optionRows) {
      const label = formatPollOptionLabel(activePoll, opt, viewerTimeZone);
      const yes = getVoteCount(opt, 'yes');
      const maybe = getVoteCount(opt, 'ifNeedBe');
      const no = getVoteCount(opt, 'no');
      const extraVotes = opt.votes
        .filter((v) => v.type !== 'yes' && v.type !== 'ifNeedBe' && v.type !== 'no' && v.count > 0)
        .map((v) => `${v.type}=${v.count}`)
        .join(', ');
      const tag = opt.isTopChoice ? ' [TOP CHOICE]' : '';
      lines.push(
        `- ${label.primary} (${label.secondary})${tag}: yes=${yes}, ifNeedBe=${maybe}, no=${no}${extraVotes ? `, ${extraVotes}` : ''}`,
      );
    }
  } else {
    for (const opt of activePoll.options) {
      const label = formatPollOptionLabel(activePoll, opt, viewerTimeZone);
      lines.push(`- ${label.primary} (${label.secondary})`);
    }
  }

  if (participants.length > 0) {
    lines.push('', `Participants (${participants.length}):`);
    for (const participant of participants.slice(0, 30)) {
      const summary = activePoll.options
        .slice(0, 12)
        .map((opt) => {
          const vote = resolveParticipantVoteForOption(activePoll, participant, opt);
          const optTag = isDateOption(opt) ? opt.date : opt.startTime.slice(0, 16);
          return `${optTag}:${vote}`;
        })
        .join(', ');
      lines.push(`- ${participant.name}${participant.email ? ` <${participant.email}>` : ''}: ${summary}`);
    }
  }

  return lines.join('\n');
}

export function buildSchedulingAssistantMessages(options: {
  readonly mode: SchedulingAssistantMode;
  readonly prompt: string;
  readonly context: SchedulingAssistantContext;
}): readonly NimiLocalAppTextMessage[] {
  const { mode, context } = options;
  const tz = context.viewerTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';

  const systemText =
    mode === 'consensus-brief'
      ? [
          `You are the Rallly Scheduling Assistant connected to the user's real Rallly server "${context.serverLabel}".`,
          'Respond in the same language as the user prompt. Stay strictly grounded in the live Rallly server poll and votes below.',
          'NEVER invent participants, vote counts, dates, or meeting links that are not present in the live payload.',
          'Provide: 1) Best Option Recommendation with exact yes/ifNeedBe counts, 2) Trade-offs / Conflicts (who cannot make the top option), and 3) A short confirmation message ready to send once the organizer confirms scheduling.',
          '',
          summarizeLivePollContext(context),
        ].join('\n')
      : [
          `You are the Rallly Poll Architect connected to the user's real Rallly server "${context.serverLabel}".`,
          `User timezone: ${tz}. Today (ISO UTC): ${new Date().toISOString().slice(0, 10)}.`,
          'Convert the user request into a valid Rallly OpenAPI v1 poll JSON object wrapped in a ```json code block.',
          'For date polls use: {"title":"...","kind":"date","description":"...","location":"...","options":[{"date":"YYYY-MM-DD"}]}',
          'For time polls use: {"title":"...","kind":"time","description":"...","location":"...","timeZone":"IANA/Zone","duration":60,"options":[{"startTime":"YYYY-MM-DDTHH:mm:00"}]}',
          'Keep options concise (2 to 8 slots) and explain your suggested schedule briefly outside the JSON block.',
        ].join('\n');

  const defaultPrompt =
    mode === 'consensus-brief'
      ? 'Analyze the live poll results, recommend the strongest meeting slot, and draft a concise confirmation invite.'
      : 'Create a 60-minute team sync poll across three weekday morning slots next week.';

  return [
    { role: 'system', text: systemText },
    { role: 'user', text: options.prompt.trim().slice(0, 1600) || defaultPrompt },
  ];
}

export function parsePollDraftFromAssistantText(rawText: string): CreateRalllyPollInput | null {
  const match = rawText.match(/```(?:json)?\s*([\s\S]*?)```/iu);
  const candidate = match ? match[1] : rawText;
  if (!candidate) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.trim());
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title) return null;

  const description = typeof obj.description === 'string' && obj.description.trim()
    ? obj.description.trim()
    : undefined;
  const location = typeof obj.location === 'string' && obj.location.trim()
    ? obj.location.trim()
    : undefined;

  if (obj.kind === 'date' && Array.isArray(obj.options)) {
    const options = obj.options
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const date = typeof (item as Record<string, unknown>).date === 'string'
          ? String((item as Record<string, unknown>).date).trim()
          : '';
        return /^\d{4}-\d{2}-\d{2}$/u.test(date) ? { date } : null;
      })
      .filter((x): x is { date: string } => x !== null);
    if (options.length === 0) return null;
    return { title, kind: 'date', description, location, options };
  }

  if (obj.kind === 'time' && Array.isArray(obj.options)) {
    const timeZone = typeof obj.timeZone === 'string' && obj.timeZone.trim()
      ? obj.timeZone.trim()
      : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const rawDuration = typeof obj.duration === 'number' && Number.isFinite(obj.duration)
      ? Math.max(15, Math.min(1440, Math.round(obj.duration)))
      : 60;
    const options = obj.options
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const startTime = typeof rec.startTime === 'string' ? rec.startTime.trim() : '';
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/u.test(startTime)) return null;
        const itemDuration =
          typeof rec.duration === 'number' && Number.isFinite(rec.duration)
            ? Math.max(15, Math.min(1440, Math.round(rec.duration)))
            : undefined;
        return itemDuration !== undefined ? { startTime, duration: itemDuration } : { startTime };
      })
      .filter((x): x is { startTime: string; duration?: number } => x !== null);
    if (options.length === 0) return null;
    return {
      title,
      kind: 'time',
      description,
      location,
      timeZone,
      duration: rawDuration,
      options,
    };
  }

  return null;
}

export async function runSchedulingAssistantStream(options: {
  readonly mode: SchedulingAssistantMode;
  readonly prompt: string;
  readonly context: SchedulingAssistantContext;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly signal?: AbortSignal;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<SchedulingAssistantOutcome> {
  const capturedEpoch = getNimiAccountEpoch();
  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  const runtime = await requireFn({
    feature: 'AI Scheduling Assistant',
    action: 'ai',
    slotId: SCHEDULER_SLOT_ID,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (getNimiAccountEpoch() !== capturedEpoch) {
    return { status: 'cancelled', partialText: '' };
  }

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required', blocked: runtime };
  }

  const { scope } = runtime;
  if (scope.signal.aborted || options.signal?.aborted) {
    return { status: 'cancelled', partialText: '' };
  }

  const messages = buildSchedulingAssistantMessages({
    mode: options.mode,
    prompt: options.prompt,
    context: options.context,
  });

  let cancelled = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  options.signal?.addEventListener('abort', triggerCancel, { once: true });
  scope.signal.addEventListener('abort', triggerCancel, { once: true });

  let accumulated = '';
  try {
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: SCHEDULER_SLOT_ID },
      messages: [...messages],
      maxTokens: SCHEDULER_MAX_TOKENS,
      temperature: options.mode === 'poll-draft' ? 0.25 : 0.4,
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => stream.cancel();

    if (
      cancelled
      || scope.signal.aborted
      || options.signal?.aborted
      || getNimiAccountEpoch() !== capturedEpoch
    ) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: accumulated };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (
        cancelled
        || scope.signal.aborted
        || options.signal?.aborted
        || getNimiAccountEpoch() !== capturedEpoch
      ) {
        await stream.cancel().catch(() => undefined);
        return { status: 'cancelled', partialText: accumulated };
      }

      if (event.type === 'delta' && event.text) {
        accumulated += event.text;
        options.onDelta?.(event.text, accumulated);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Scheduling Assistant request failed'}${hint}`,
          partialText: accumulated,
        };
      } else if (event.type === 'completed') {
        break;
      }
    }

    if (
      cancelled
      || scope.signal.aborted
      || options.signal?.aborted
      || getNimiAccountEpoch() !== capturedEpoch
    ) {
      return { status: 'cancelled', partialText: accumulated };
    }

    const trimmed = accumulated.trim();
    if (!trimmed) {
      return {
        status: 'failed',
        message: 'AI Scheduling Assistant finished without returning any text.',
        partialText: accumulated,
      };
    }

    return {
      status: 'completed',
      text: trimmed,
      ...(options.mode === 'poll-draft'
        ? { parsedDraft: parsePollDraftFromAssistantText(trimmed) }
        : {}),
    };
  } catch (error) {
    if (
      cancelled
      || scope.signal.aborted
      || options.signal?.aborted
      || getNimiAccountEpoch() !== capturedEpoch
    ) {
      return { status: 'cancelled', partialText: accumulated };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', triggerCancel);
    scope.signal?.removeEventListener('abort', triggerCancel);
  }
}

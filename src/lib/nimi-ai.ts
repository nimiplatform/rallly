import {
  getNimiShell,
  isNimiConnectionRequiredResult,
  isNimiSlotReady,
  requireNimiRuntime,
  type NimiShellElement,
  type NimiShellSlotState,
} from '@nimiplatform/app-shell';
import type { NimiLocalAppTextTurnEvent } from '@nimiplatform/sdk/app';
import type { AiConsensusResult, AiPollDraft, AiPollOptionDraft, Poll } from '@/types/poll';
import { formatPollSummaryForPrompt, rankPollOptions } from './consensus';
import {
  formatFullDateTime,
  normalizeTimeZone,
  wallTimeInZoneToIso,
} from './datetime';

export const SCHEDULER_SLOT_ID = 'scheduler' as const;

export interface NimiStreamCallbacks {
  readonly onDelta?: (chunk: string, accumulated: string) => void;
}

export type NimiAiStreamOutcome<T> =
  | { readonly status: 'ok'; readonly data: T; readonly rawText: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'aborted' }
  | { readonly status: 'error'; readonly message: string };

export interface SlotPostureSummary {
  readonly ready: boolean;
  readonly posture: string;
}

/**
 * Reads actual Runtime slot posture values without guessing legacy strings.
 * Ready postures: `local-configured`, `cloud-configured`, `external-configured`.
 */
export function describeSlotPosture(slot: NimiShellSlotState | null | undefined): SlotPostureSummary {
  if (!slot) {
    return { ready: false, posture: 'not-configured' };
  }
  return {
    ready: isNimiSlotReady(slot),
    posture: slot.posture,
  };
}

/**
 * Passive lifecycle subscription:
 * - NEVER calls `requireNimiRuntime` on mount (keeps guest-preview silent on cold launch).
 * - NEVER clears local polls, votes, or drafts on transient disconnect (`scope: null`).
 * - ONLY aborts any in-flight AI generation stream when Runtime scope disconnects.
 */
export function subscribeNimiLifecycle(
  handlers: {
    readonly onAbortActiveStream: () => void;
  },
  root?: ParentNode,
): () => void {
  const target = root ?? (typeof document !== 'undefined' ? document : null);
  if (!target) return () => {};

  const handleScopeChange = (event: Event) => {
    const detail = (event as CustomEvent<{
      readonly scope: unknown | null;
      readonly retained?: boolean;
      readonly reason?: string;
    }>).detail;
    if (!detail || detail.scope === null) {
      handlers.onAbortActiveStream();
    }
  };

  let attachedShell: NimiShellElement | null = getNimiShell(target);
  const attach = (shell: NimiShellElement) => {
    shell.addEventListener('nimi:scope-change', handleScopeChange);
  };

  if (attachedShell) {
    attach(attachedShell);
  }

  const handleReady = () => {
    const shell = getNimiShell(target);
    if (shell && shell !== attachedShell) {
      attachedShell?.removeEventListener('nimi:scope-change', handleScopeChange);
      attachedShell = shell;
      attach(shell);
    }
  };

  const eventTarget: EventTarget | null =
    target === document ? document.documentElement : (target as EventTarget);
  eventTarget?.addEventListener('nimi:ready', handleReady);

  return () => {
    eventTarget?.removeEventListener('nimi:ready', handleReady);
    attachedShell?.removeEventListener('nimi:scope-change', handleScopeChange);
  };
}

function extractJsonObjectText(raw: string): string | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/iu);
  if (fenced?.[1]) {
    const trimmed = fenced[1].trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  }
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }
  return null;
}

function parseOptionDraft(
  item: unknown,
  primaryTimeZone: string,
): AiPollOptionDraft | null {
  if (!item || typeof item !== 'object') return null;
  const rec = item as Record<string, unknown>;
  const durationMinutes =
    typeof rec.durationMinutes === 'number' && Number.isFinite(rec.durationMinutes)
      ? Math.max(15, Math.min(480, Math.round(rec.durationMinutes)))
      : 60;
  const note = typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim() : undefined;

  if (typeof rec.startIso === 'string' && rec.startIso.trim()) {
    const parsed = new Date(rec.startIso.trim());
    if (!Number.isNaN(parsed.getTime())) {
      return {
        startIso: parsed.toISOString(),
        durationMinutes,
        ...(note ? { note } : {}),
      };
    }
  }

  if (typeof rec.date === 'string' && typeof rec.time === 'string') {
    const dateMatch = /^\d{4}-\d{2}-\d{2}$/u.test(rec.date.trim());
    const timeMatch = /^\d{2}:\d{2}$/u.test(rec.time.trim());
    if (dateMatch && timeMatch) {
      return {
        startIso: wallTimeInZoneToIso(rec.date.trim(), rec.time.trim(), primaryTimeZone),
        durationMinutes,
        ...(note ? { note } : {}),
      };
    }
  }

  return null;
}

/**
 * Parses streamed LLM output into a clean, validated AiPollDraft ready for one-click creation.
 */
export function parseGeneratedPollDraft(
  rawText: string,
  referenceDate: Date = new Date(),
  defaultTimeZone = 'America/Los_Angeles',
): AiPollDraft {
  const jsonSlice = extractJsonObjectText(rawText);
  if (!jsonSlice) {
    throw new Error('Could not find structured poll JSON in the assistant response.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch {
    throw new Error('Assistant returned incomplete JSON. Try regenerating.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Assistant poll payload must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const primaryTimeZone = normalizeTimeZone(
    typeof obj.primaryTimeZone === 'string' ? obj.primaryTimeZone : undefined,
    defaultTimeZone,
  );
  const secondaryTimeZone =
    typeof obj.secondaryTimeZone === 'string' && obj.secondaryTimeZone.trim()
      ? normalizeTimeZone(obj.secondaryTimeZone, '')
      : '';

  const rawOptions = Array.isArray(obj.options) ? obj.options : [];
  const options = rawOptions
    .map((entry) => parseOptionDraft(entry, primaryTimeZone))
    .filter((opt): opt is AiPollOptionDraft => opt !== null)
    .sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime());

  // Fallback: if model returned empty/invalid slots, synthesize 3 sensible next-day slots
  const finalOptions: AiPollOptionDraft[] =
    options.length > 0
      ? options
      : [1, 2, 3].map((dayOffset) => {
          const d = new Date(referenceDate.getTime() + dayOffset * 86_400_000);
          const ymd = d.toISOString().slice(0, 10);
          return {
            startIso: wallTimeInZoneToIso(ymd, '10:00', primaryTimeZone),
            durationMinutes: 60,
          };
        });

  const suggestedParticipants = Array.isArray(obj.suggestedParticipants)
    ? obj.suggestedParticipants
        .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
        .map((name) => name.trim())
        .slice(0, 12)
    : [];

  return {
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : 'Team Scheduling Poll',
    description:
      typeof obj.description === 'string' ? obj.description.trim() : '',
    location:
      typeof obj.location === 'string' && obj.location.trim()
        ? obj.location.trim()
        : 'Video Call',
    organizer:
      typeof obj.organizer === 'string' && obj.organizer.trim()
        ? obj.organizer.trim()
        : 'Host',
    primaryTimeZone,
    secondaryTimeZone:
      secondaryTimeZone && secondaryTimeZone !== primaryTimeZone ? secondaryTimeZone : '',
    options: finalOptions,
    suggestedParticipants,
  };
}

export function parseConsensusResult(rawText: string, poll: Poll): AiConsensusResult {
  const ranked = rankPollOptions(poll);
  const fallbackOption = ranked[0]?.option ?? poll.options[0];
  const fallbackLabel = fallbackOption
    ? formatFullDateTime(fallbackOption.startIso, poll.primaryTimeZone)
    : 'Top candidate slot';

  const jsonSlice = extractJsonObjectText(rawText);
  if (jsonSlice) {
    try {
      const parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
      const rawIdx =
        typeof parsed.recommendedOptionIndex === 'number' &&
        Number.isInteger(parsed.recommendedOptionIndex)
          ? parsed.recommendedOptionIndex
          : null;
      const clampedIdx =
        rawIdx !== null && rawIdx >= 1 && rawIdx <= ranked.length ? rawIdx : ranked.length > 0 ? 1 : null;
      const chosenOption = clampedIdx !== null ? ranked[clampedIdx - 1]?.option : fallbackOption;
      const recommendedLabel =
        typeof parsed.recommendedLabel === 'string' && parsed.recommendedLabel.trim()
          ? parsed.recommendedLabel.trim()
          : chosenOption
            ? formatFullDateTime(chosenOption.startIso, poll.primaryTimeZone)
            : fallbackLabel;

      const tradeoffs = Array.isArray(parsed.tradeoffs)
        ? parsed.tradeoffs
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
        : [];

      return {
        recommendedOptionIndex: clampedIdx,
        recommendedLabel,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : rawText.trim(),
        tradeoffs,
        inviteMessage:
          typeof parsed.inviteMessage === 'string' && parsed.inviteMessage.trim()
            ? parsed.inviteMessage.trim()
            : rawText.trim(),
        rawText,
      };
    } catch {
      // Fall back to raw prose presentation below
    }
  }

  return {
    recommendedOptionIndex: ranked.length > 0 ? 1 : null,
    recommendedLabel: fallbackLabel,
    summary: rawText.trim(),
    tradeoffs: [],
    inviteMessage: rawText.trim(),
    rawText,
  };
}

async function runSchedulerTextStream(
  feature: string,
  messages: readonly { readonly role: 'system' | 'user'; readonly text: string }[],
  callbacks: NimiStreamCallbacks,
  signal?: AbortSignal,
): Promise<NimiAiStreamOutcome<string>> {
  if (signal?.aborted) {
    return { status: 'aborted' };
  }

  const gate = await requireNimiRuntime({
    feature,
    action: 'ai',
    slotId: SCHEDULER_SLOT_ID,
    signal,
  });

  if (!gate.ok) {
    if (isNimiConnectionRequiredResult(gate)) {
      return { status: 'connection-required' };
    }
    return { status: 'error', message: 'AI runtime is currently unavailable.' };
  }

  const { scope } = gate;
  if (scope.signal.aborted || signal?.aborted) {
    return { status: 'aborted' };
  }

  let stream: Awaited<ReturnType<typeof scope.client.ai.text.streamTurn>> | null = null;
  let aborted = false;

  const cancelStream = () => {
    aborted = true;
    if (stream && typeof stream.cancel === 'function') {
      void stream.cancel().catch(() => {});
    }
  };

  signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    stream = await scope.client.ai.text.streamTurn({
      selection: { slotId: SCHEDULER_SLOT_ID },
      messages: [...messages],
      temperature: 0.3,
    });

    let accumulated = '';
    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || signal?.aborted || scope.signal.aborted) {
        return { status: 'aborted' };
      }
      if (event.type === 'delta') {
        accumulated += event.text;
        callbacks.onDelta?.(event.text, accumulated);
      } else if (event.type === 'failed') {
        const message =
          event.actionHint || event.reasonCode || 'AI scheduling generation failed.';
        return { status: 'error', message };
      }
    }

    if (aborted || signal?.aborted || scope.signal.aborted) {
      return { status: 'aborted' };
    }

    return { status: 'ok', data: accumulated, rawText: accumulated };
  } catch (error) {
    if (aborted || signal?.aborted || scope.signal.aborted) {
      return { status: 'aborted' };
    }
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}

export async function streamNaturalLanguagePoll(
  userPrompt: string,
  options: {
    readonly defaultTimeZone: string;
    readonly referenceDate?: Date;
    readonly signal?: AbortSignal;
  } & NimiStreamCallbacks,
): Promise<NimiAiStreamOutcome<AiPollDraft>> {
  const refDate = options.referenceDate ?? new Date();
  const refIso = refDate.toISOString();

  const systemPrompt = [
    'You are the Rallly AI Scheduling Assistant.',
    `Current reference UTC date/time: ${refIso}. Default timezone: ${options.defaultTimeZone}.`,
    'Convert the user request into a structured group meeting poll as STRICT JSON (no markdown commentary outside the JSON block).',
    'JSON schema:',
    '{',
    '  "title": "Concise meeting title",',
    '  "description": "1-2 sentence meeting purpose",',
    '  "location": "Zoom / Room / Video Call",',
    '  "organizer": "Host name or Team",',
    '  "primaryTimeZone": "Valid IANA timezone e.g. America/Los_Angeles",',
    '  "secondaryTimeZone": "Optional second IANA timezone e.g. Asia/Tokyo or empty string",',
    '  "options": [',
    '    { "startIso": "YYYY-MM-DDTHH:mm:ss.000Z", "durationMinutes": 60, "note": "Short overlap note" }',
    '  ],',
    '  "suggestedParticipants": ["Optional names if mentioned"]',
    '}',
    'Rules:',
    '- Generate 3 to 6 realistic upcoming candidate slots matching the requested days, times, and cross-timezone overlap.',
    '- All startIso timestamps MUST be valid future ISO-8601 UTC timestamps relative to the reference date.',
    '- Keep JSON valid and concise.',
  ].join('\n');

  const result = await runSchedulerTextStream(
    'Natural-Language Poll Builder',
    [
      { role: 'system', text: systemPrompt },
      { role: 'user', text: userPrompt.trim() },
    ],
    { onDelta: options.onDelta },
    options.signal,
  );

  if (result.status !== 'ok') {
    return result;
  }

  try {
    const draft = parseGeneratedPollDraft(result.data, refDate, options.defaultTimeZone);
    return { status: 'ok', data: draft, rawText: result.rawText };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function streamConsensusAndInvite(
  poll: Poll,
  options: {
    readonly signal?: AbortSignal;
  } & NimiStreamCallbacks,
): Promise<NimiAiStreamOutcome<AiConsensusResult>> {
  const pollSummary = formatPollSummaryForPrompt(poll);
  const systemPrompt = [
    'You are the Rallly AI Scheduling Assistant analyzing a live team availability poll.',
    'Recommend the fairest slot based on vote counts (Yes vs If need be vs No), timezone burden, and participant comments, and draft a ready-to-send confirmation message.',
    'Return STRICT JSON:',
    '{',
    '  "recommendedOptionIndex": 1,',
    '  "recommendedLabel": "Human-readable winning date/time across primary and secondary timezones",',
    '  "summary": "2-3 sentence rationale explaining why this slot is fairest",',
    '  "tradeoffs": ["Short bullet about any if-need-be or timezone compromise"],',
    '  "inviteMessage": "Ready-to-send confirmation email/Slack message including date, dual timezones, duration, and location"',
    '}',
  ].join('\n');

  const result = await runSchedulerTextStream(
    'Consensus & Invite Writer',
    [
      { role: 'system', text: systemPrompt },
      { role: 'user', text: pollSummary },
    ],
    { onDelta: options.onDelta },
    options.signal,
  );

  if (result.status !== 'ok') {
    return result;
  }

  const parsed = parseConsensusResult(result.data, poll);
  return { status: 'ok', data: parsed, rawText: result.rawText };
}

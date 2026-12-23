import {
  isDateOption,
  type CreateRalllyPollInput,
  type RalllyConnectionInfo,
  type RalllyOptionResult,
  type RalllyParticipant,
  type RalllyPoll,
  type RalllyPollInvite,
  type RalllyPollOption,
  type RalllyPollResults,
  type RalllyPollStatus,
  type ScheduleRalllyPollInput,
  type ScheduleRalllyPollResponse,
} from './rallly-types';

export const RALLLY_CONNECTION_ID_HEADER = 'x-rallly-connection-id';

export class RalllyApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfter?: string | null;

  constructor(message: string, status: number, code?: string, retryAfter?: string | null) {
    super(message);
    this.name = 'RalllyApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface RalllyRequestOptions {
  readonly fetchImpl?: typeof fetch;
  readonly signal?: AbortSignal;
}

function buildApiUrl(conn: RalllyConnectionInfo, path: string, query?: URLSearchParams): string {
  const base = conn.proxyBaseUrl.replace(/\/+$/u, '');
  const prefix = conn.apiPrefix.startsWith('/') ? conn.apiPrefix : `/${conn.apiPrefix}`;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const qs = query && query.toString() ? `?${query.toString()}` : '';
  return `${base}${prefix}${cleanPath}${qs}`;
}

async function requestJson<T>(
  conn: RalllyConnectionInfo,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  options: RalllyRequestOptions & {
    readonly query?: URLSearchParams;
    readonly body?: unknown;
  } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = {
    accept: 'application/json',
    [RALLLY_CONNECTION_ID_HEADER]: conn.connectionId,
  };
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  const response = await fetchImpl(buildApiUrl(conn, path, options.query), {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });

  if (!response.ok) {
    let code: string | undefined;
    let message = `Rallly API request failed (HTTP ${response.status})`;
    const retryAfter = response.headers.get('retry-after');
    try {
      const parsed = (await response.json()) as {
        error?: { code?: unknown; message?: unknown } | string;
        message?: unknown;
      };
      if (parsed && typeof parsed.error === 'object' && parsed.error !== null) {
        if (typeof parsed.error.code === 'string') code = parsed.error.code;
        if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
          message = parsed.error.message.trim();
        }
      } else if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        message = parsed.error.trim();
      } else if (typeof parsed?.message === 'string' && parsed.message.trim()) {
        message = parsed.message.trim();
      }
    } catch {
      // Ignore non-JSON error body.
    }
    throw new RalllyApiError(message, response.status, code, retryAfter);
  }

  return (await response.json()) as T;
}

export interface ListPollsParams {
  readonly status?: RalllyPollStatus;
  readonly cursor?: string;
  readonly limit?: number;
}

export interface ListPollsPage {
  readonly data: readonly RalllyPoll[];
  readonly nextCursor: string | null;
}

export async function listPolls(
  conn: RalllyConnectionInfo,
  params: ListPollsParams = {},
  options: RalllyRequestOptions = {},
): Promise<ListPollsPage> {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.cursor) query.set('cursor', params.cursor);
  if (params.limit) query.set('limit', String(params.limit));
  return requestJson<ListPollsPage>(conn, 'GET', '/polls', { ...options, query });
}

export async function getPoll(
  conn: RalllyConnectionInfo,
  pollId: string,
  options: RalllyRequestOptions = {},
): Promise<RalllyPoll> {
  const res = await requestJson<{ data: RalllyPoll }>(
    conn,
    'GET',
    `/polls/${encodeURIComponent(pollId)}`,
    options,
  );
  return res.data;
}

export async function getPollResults(
  conn: RalllyConnectionInfo,
  pollId: string,
  options: RalllyRequestOptions = {},
): Promise<RalllyPollResults> {
  const res = await requestJson<{ data: RalllyPollResults }>(
    conn,
    'GET',
    `/polls/${encodeURIComponent(pollId)}/results`,
    options,
  );
  return res.data;
}

export async function getPollParticipants(
  conn: RalllyConnectionInfo,
  pollId: string,
  options: RalllyRequestOptions = {},
): Promise<readonly RalllyParticipant[]> {
  const res = await requestJson<{ data: readonly RalllyParticipant[] }>(
    conn,
    'GET',
    `/polls/${encodeURIComponent(pollId)}/participants`,
    options,
  );
  return res.data;
}

export async function getPollInvites(
  conn: RalllyConnectionInfo,
  pollId: string,
  options: RalllyRequestOptions = {},
): Promise<readonly RalllyPollInvite[]> {
  const res = await requestJson<{ data: readonly RalllyPollInvite[] }>(
    conn,
    'GET',
    `/polls/${encodeURIComponent(pollId)}/invites`,
    options,
  );
  return res.data;
}

export async function createPoll(
  conn: RalllyConnectionInfo,
  input: CreateRalllyPollInput,
  options: RalllyRequestOptions = {},
): Promise<RalllyPoll> {
  const res = await requestJson<{ data: RalllyPoll }>(conn, 'POST', '/polls', {
    ...options,
    body: input,
  });
  return res.data;
}

export async function createPollInvite(
  conn: RalllyConnectionInfo,
  pollId: string,
  input: { readonly email: string; readonly name?: string },
  options: RalllyRequestOptions = {},
): Promise<RalllyPollInvite> {
  const payload: { email: string; name?: string } = { email: input.email.trim() };
  if (input.name?.trim()) {
    payload.name = input.name.trim();
  }
  const res = await requestJson<{ data: RalllyPollInvite }>(
    conn,
    'POST',
    `/polls/${encodeURIComponent(pollId)}/invites`,
    { ...options, body: payload },
  );
  return res.data;
}

export async function schedulePoll(
  conn: RalllyConnectionInfo,
  pollId: string,
  input: ScheduleRalllyPollInput,
  options: RalllyRequestOptions = {},
): Promise<ScheduleRalllyPollResponse> {
  const res = await requestJson<{ data: ScheduleRalllyPollResponse }>(
    conn,
    'POST',
    `/polls/${encodeURIComponent(pollId)}/schedule`,
    { ...options, body: input },
  );
  return res.data;
}

export async function deletePoll(
  conn: RalllyConnectionInfo,
  pollId: string,
  options: RalllyRequestOptions = {},
): Promise<{ readonly id: string; readonly deleted: true }> {
  const res = await requestJson<{ data: { id: string; deleted: true } }>(
    conn,
    'DELETE',
    `/polls/${encodeURIComponent(pollId)}`,
    options,
  );
  return res.data;
}

export function getVoteCount(option: RalllyOptionResult, voteType: string): number {
  return option.votes.find((v) => v.type === voteType)?.count ?? 0;
}

export function resolveParticipantVoteForOption(
  poll: RalllyPoll,
  participant: RalllyParticipant,
  option: RalllyPollOption,
): 'yes' | 'ifNeedBe' | 'no' {
  if (isDateOption(option)) {
    const matched = participant.availability.find(
      (span) => span.allDay && span.start.slice(0, 10) === option.date,
    );
    if (!matched) return 'no';
    return matched.modifiers.includes('ifNeedBe') ? 'ifNeedBe' : 'yes';
  }

  const targetStartMs = Date.parse(option.startTime);
  const targetEndMs = targetStartMs + option.duration * 60_000;
  const matched = participant.availability.find((span) => {
    if (span.allDay) return false;
    return Date.parse(span.start) === targetStartMs && Date.parse(span.end) === targetEndMs;
  });
  if (!matched) return 'no';
  return matched.modifiers.includes('ifNeedBe') ? 'ifNeedBe' : 'yes';
}

export function formatPollOptionLabel(
  poll: RalllyPoll,
  option: RalllyPollOption,
  viewerTimeZone?: string,
): { readonly primary: string; readonly secondary: string } {
  if (isDateOption(option)) {
    // Floating calendar date: NEVER shift through timezone.
    const [year, month, day] = option.date.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, day ?? 1));
    const formatted = new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(utcDate);
    return { primary: formatted, secondary: 'All day (floating date)' };
  }

  const start = new Date(option.startTime);
  const end = new Date(start.getTime() + option.duration * 60_000);
  const tz = poll.floating
    ? 'UTC'
    : poll.displayTimeZone ?? viewerTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  const datePart = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: tz,
  }).format(start);

  const timeFmt = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  });

  const tzLabel = poll.floating ? 'Local clock (floating)' : tz;
  return {
    primary: `${datePart} · ${timeFmt.format(start)}–${timeFmt.format(end)}`,
    secondary: `${option.duration} min · ${tzLabel}`,
  };
}

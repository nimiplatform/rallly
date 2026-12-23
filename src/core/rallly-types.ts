export type RalllyApiPrefix = '/api/v1' | '/v1';

export type RalllyPollStatus = 'open' | 'closed' | 'scheduled' | 'canceled';
export type RalllyPollKind = 'date' | 'time';

export interface RalllyDateOption {
  readonly id: string;
  readonly date: string; // Floating YYYY-MM-DD
}

export interface RalllyTimeOption {
  readonly id: string;
  readonly startTime: string; // ISO 8601 UTC instant (or wall clock when floating: true)
  readonly duration: number; // minutes
}

export type RalllyPollOption = RalllyDateOption | RalllyTimeOption;

export function isDateOption(option: RalllyPollOption): option is RalllyDateOption {
  return 'date' in option;
}

export interface RalllyPollOrganizer {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
}

export type RalllyConferencing =
  | { readonly provider: 'meet' | 'zoom' | 'teams' | 'webex' }
  | { readonly provider: 'custom'; readonly label: string; readonly uri?: string };

export interface RalllyPoll {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly location: string | null;
  readonly conferencing: RalllyConferencing | null;
  readonly timeZone: string | null;
  readonly displayTimeZone: string | null;
  readonly floating: boolean;
  readonly status: RalllyPollStatus;
  readonly kind: RalllyPollKind;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly organizer: RalllyPollOrganizer | null;
  readonly requireEmail: boolean;
  readonly hideParticipants: boolean;
  readonly hideScores: boolean;
  readonly disableComments: boolean;
  readonly allowTentativeVotes: boolean;
  readonly participantCount: number;
  readonly options: readonly RalllyPollOption[];
  readonly adminUrl: string;
  readonly inviteUrl: string;
}

export interface RalllyVoteCount {
  readonly type: string;
  readonly count: number;
}

export type RalllyOptionResult = RalllyPollOption & {
  readonly votes: readonly RalllyVoteCount[];
  readonly score: number;
  readonly isTopChoice: boolean;
};

export interface RalllyPollResults {
  readonly pollId: string;
  readonly kind: RalllyPollKind;
  readonly status: RalllyPollStatus;
  readonly participantCount: number;
  readonly options: readonly RalllyOptionResult[];
  readonly highScore: number;
}

export interface RalllyAvailabilitySpan {
  readonly start: string;
  readonly end: string;
  readonly allDay: boolean;
  readonly modifiers: readonly string[];
}

export interface RalllyParticipant {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly createdAt: string;
  readonly editUrl: string;
  readonly availability: readonly RalllyAvailabilitySpan[];
}

export interface RalllyPollInvite {
  readonly id: string;
  readonly pollId: string;
  readonly email: string;
  readonly name: string | null;
  readonly inviteUrl: string;
  readonly createdAt: string;
  readonly openedAt?: string | null;
  readonly participantId?: string | null;
}

export interface CreateDatePollInput {
  readonly title: string;
  readonly kind: 'date';
  readonly description?: string;
  readonly location?: string;
  readonly requireEmail?: boolean;
  readonly hideParticipants?: boolean;
  readonly hideScores?: boolean;
  readonly disableComments?: boolean;
  readonly allowTentativeVotes?: boolean;
  readonly options: readonly { readonly date: string }[];
}

export interface CreateTimePollInput {
  readonly title: string;
  readonly kind: 'time';
  readonly description?: string;
  readonly location?: string;
  readonly timeZone?: string;
  readonly displayTimeZone?: string | null;
  readonly duration?: number;
  readonly requireEmail?: boolean;
  readonly hideParticipants?: boolean;
  readonly hideScores?: boolean;
  readonly disableComments?: boolean;
  readonly allowTentativeVotes?: boolean;
  readonly options: readonly { readonly startTime: string; readonly duration?: number }[];
}

export type CreateRalllyPollInput = CreateDatePollInput | CreateTimePollInput;

export type ScheduleRalllyPollInput =
  | {
      readonly optionId: string;
      readonly notify: 'none' | 'all';
    }
  | {
      readonly optionId: string;
      readonly notify: 'selected';
      readonly notifyParticipantIds: readonly string[];
    };

export interface ScheduleRalllyPollResponse {
  readonly pollId: string;
  readonly optionId: string;
  readonly status: 'scheduled';
  readonly notifyParticipantIds: readonly string[];
}

export interface RalllyConnectionInfo {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly connectedAt: string;
  readonly connectionId: string;
  readonly sessionOnly: boolean;
  readonly proxyBaseUrl: string;
}

export interface RalllyReconnectHint {
  readonly serverUrl: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly reason: 'legacy-plaintext-purged' | 'encryption-unavailable' | 'session-only-reconnect';
}

export interface RalllyTestConnectionResult {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly samplePollCount: number;
  readonly hasMorePolls: boolean;
}

export interface RalllyHostBridge {
  getConnection(): Promise<RalllyConnectionInfo | null>;
  getReconnectHint(): Promise<RalllyReconnectHint | null>;
  testConnection(payload: { serverUrl: string; apiKey: string }): Promise<RalllyTestConnectionResult>;
  connect(payload: { serverUrl: string; apiKey: string }): Promise<RalllyConnectionInfo>;
  disconnect(): Promise<{ ok: boolean }>;
  openExternal(url: string): Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    ralllyNimiHost?: RalllyHostBridge;
  }
}

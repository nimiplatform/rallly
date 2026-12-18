export type VoteChoice = 'yes' | 'ifNeedBe' | 'no';

export interface PollOption {
  readonly id: string;
  readonly startIso: string;
  readonly durationMinutes: number;
  readonly note?: string;
}

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly role?: string;
  readonly timeZone?: string;
  readonly votes: Record<string, VoteChoice>;
}

export interface PollComment {
  readonly id: string;
  readonly author: string;
  readonly text: string;
  readonly createdAt: string;
}

export interface Poll {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly location: string;
  readonly organizer: string;
  readonly primaryTimeZone: string;
  readonly secondaryTimeZone: string;
  readonly status: 'open' | 'finalized';
  readonly finalizedOptionId: string | null;
  readonly options: PollOption[];
  readonly participants: Participant[];
  readonly comments: PollComment[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RankedPollOption {
  readonly option: PollOption;
  readonly yesCount: number;
  readonly ifNeedBeCount: number;
  readonly noCount: number;
  readonly availableCount: number;
  readonly score: number;
  readonly consensusRatio: number;
  readonly rank: number;
  readonly isBest: boolean;
  readonly isTied: boolean;
  readonly yesNames: string[];
  readonly ifNeedBeNames: string[];
  readonly noNames: string[];
}

export interface AiPollOptionDraft {
  readonly startIso: string;
  readonly durationMinutes: number;
  readonly note?: string;
}

export interface AiPollDraft {
  readonly title: string;
  readonly description: string;
  readonly location: string;
  readonly organizer: string;
  readonly primaryTimeZone: string;
  readonly secondaryTimeZone: string;
  readonly options: AiPollOptionDraft[];
  readonly suggestedParticipants: string[];
}

export interface AiConsensusResult {
  readonly recommendedOptionIndex: number | null;
  readonly recommendedLabel: string;
  readonly summary: string;
  readonly tradeoffs: string[];
  readonly inviteMessage: string;
  readonly rawText: string;
}

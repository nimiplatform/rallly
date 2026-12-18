import { describe, expect, it } from 'vitest';
import { formatPollSummaryForPrompt, getBestOptionIds, rankPollOptions } from '@/lib/consensus';
import { generatePollIcs } from '@/lib/ics';
import { createSeedPolls } from '@/lib/seed';
import type { Poll } from '@/types/poll';

function makePoll(overrides: Partial<Poll> = {}): Poll {
  return {
    id: 'poll-test-1',
    title: 'Design Critique; Q1, Review',
    description: 'Walk through wireframes\nAgree on next sprint.',
    location: 'Room 4B, SF',
    organizer: 'Maya Lin',
    primaryTimeZone: 'America/Los_Angeles',
    secondaryTimeZone: 'Asia/Tokyo',
    status: 'open',
    finalizedOptionId: null,
    options: [
      { id: 'opt-a', startIso: '2026-04-07T16:00:00.000Z', durationMinutes: 60 },
      { id: 'opt-b', startIso: '2026-04-08T16:00:00.000Z', durationMinutes: 45 },
      { id: 'opt-c', startIso: '2026-04-09T16:00:00.000Z', durationMinutes: 60 },
    ],
    participants: [
      {
        id: 'p1',
        name: 'Maya',
        votes: { 'opt-a': 'yes', 'opt-b': 'yes', 'opt-c': 'ifNeedBe' },
      },
      {
        id: 'p2',
        name: 'Kenji',
        votes: { 'opt-a': 'ifNeedBe', 'opt-b': 'yes', 'opt-c': 'ifNeedBe' },
      },
      {
        id: 'p3',
        name: 'Elena',
        votes: { 'opt-a': 'yes', 'opt-b': 'yes', 'opt-c': 'no' },
      },
    ],
    comments: [{ id: 'c1', author: 'Kenji', text: 'Option B works best.', createdAt: '2026-04-01T00:00:00.000Z' }],
    createdAt: '2026-04-01T00:00:00.000Z',
    updatedAt: '2026-04-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('rankPollOptions consensus scoring', () => {
  it('ranks firm Yes votes ahead of If-Need-Be at identical total availability', () => {
    const poll = makePoll();
    const ranked = rankPollOptions(poll);

    // opt-a: 3 available (2 yes, 1 ifNeedBe); opt-b: 3 available (3 yes, 0 ifNeedBe)
    expect(ranked[0].option.id).toBe('opt-b');
    expect(ranked[0].yesCount).toBe(3);
    expect(ranked[0].availableCount).toBe(3);
    expect(ranked[0].isBest).toBe(true);
    expect(ranked[0].isTied).toBe(false);
    expect(ranked[0].rank).toBe(1);

    expect(ranked[1].option.id).toBe('opt-a');
    expect(ranked[1].yesCount).toBe(2);
    expect(ranked[1].ifNeedBeCount).toBe(1);
    expect(ranked[1].isBest).toBe(false);
    expect(ranked[1].rank).toBe(2);

    expect(ranked[2].option.id).toBe('opt-c');
    expect(ranked[2].noCount).toBe(1);
    expect(ranked[2].rank).toBe(3);
  });

  it('marks tied top contenders as isBest and isTied', () => {
    const poll = makePoll({
      participants: [
        { id: 'p1', name: 'Maya', votes: { 'opt-a': 'yes', 'opt-b': 'yes' } },
        { id: 'p2', name: 'Kenji', votes: { 'opt-a': 'yes', 'opt-b': 'yes' } },
      ],
    });
    const ranked = rankPollOptions(poll);
    const bestIds = getBestOptionIds(poll);

    expect(bestIds).toEqual(new Set(['opt-a', 'opt-b']));
    expect(ranked[0].isBest).toBe(true);
    expect(ranked[0].isTied).toBe(true);
    expect(ranked[1].isBest).toBe(true);
    expect(ranked[1].isTied).toBe(true);
    expect(ranked[1].rank).toBe(1);
  });

  it('returns no best option when nobody is available yet', () => {
    const poll = makePoll({
      participants: [{ id: 'p1', name: 'Maya', votes: { 'opt-a': 'no' } }],
    });
    const bestIds = getBestOptionIds(poll);
    expect(bestIds.size).toBe(0);
  });

  it('identifies Wednesday 4:30 PM PT as unanimous #1 slot in seeded Q1 poll', () => {
    const [q1] = createSeedPolls(new Date('2026-03-20T12:00:00.000Z'));
    const ranked = rankPollOptions(q1);
    expect(ranked[0].option.id).toBe('opt-wed-1630');
    expect(ranked[0].yesCount).toBe(4);
    expect(ranked[0].consensusRatio).toBe(100);
    expect(ranked[0].isBest).toBe(true);

    const promptSummary = formatPollSummaryForPrompt(q1);
    expect(promptSummary).toContain('Q1 Architecture Review');
    expect(promptSummary).toContain('[TOP CONSENSUS]');
    expect(promptSummary).toContain('Kenji Sato:');
  });
});

describe('generatePollIcs RFC 5545 calendar export', () => {
  it('generates valid CRLF .ics with UTC timestamps, escaped fields, and CONFIRMED status for finalized poll', () => {
    const poll = makePoll({
      status: 'finalized',
      finalizedOptionId: 'opt-b',
    });
    const ics = generatePollIcs(poll, undefined, new Date('2026-04-01T08:30:00.000Z'));

    expect(ics.includes('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('BEGIN:VEVENT\r\n');
    expect(ics).toContain('DTSTAMP:20260401T083000Z\r\n');
    expect(ics).toContain('DTSTART:20260408T160000Z\r\n');
    expect(ics).toContain('DTEND:20260408T164500Z\r\n');
    expect(ics).toContain('SUMMARY:Design Critique\\; Q1\\, Review\r\n');
    expect(ics).toContain('LOCATION:Room 4B\\, SF\r\n');
    expect(ics).toContain('STATUS:CONFIRMED\r\n');
    expect(ics).toContain('END:VEVENT\r\nEND:VCALENDAR\r\n');
  });

  it('uses TENTATIVE status when exporting an unfinalized top slot', () => {
    const poll = makePoll({ status: 'open', finalizedOptionId: null });
    const ics = generatePollIcs(poll, undefined, new Date('2026-04-01T08:30:00.000Z'));

    expect(ics).toContain('DTSTART:20260408T160000Z\r\n');
    expect(ics).toContain('STATUS:TENTATIVE\r\n');
  });
});

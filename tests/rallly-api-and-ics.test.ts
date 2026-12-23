import { describe, expect, it, vi } from 'vitest';
import { generateRalllyPollIcs } from '@/core/ics';
import {
  createPoll,
  formatPollOptionLabel,
  listPolls,
  RALLLY_CONNECTION_ID_HEADER,
  resolveParticipantVoteForOption,
  schedulePoll,
} from '@/core/rallly-api';
import type { RalllyConnectionInfo, RalllyParticipant, RalllyPoll } from '@/core/rallly-types';

const MOCK_CONN: RalllyConnectionInfo = {
  serverUrl: 'https://rallly.example.com',
  serverOrigin: 'https://rallly.example.com',
  serverLabel: 'rallly.example.com',
  apiPrefix: '/api/v1',
  connectedAt: '2026-12-23T00:00:00.000Z',
  connectionId: 'conn-123',
  sessionOnly: false,
  proxyBaseUrl: 'https://rallly.invalid/_rallly_proxy/https/rallly.example.com',
};

const TIME_POLL: RalllyPoll = {
  id: 'poll_time_1',
  title: 'Architecture Review',
  description: 'Review Q1 milestones',
  location: 'Room A',
  conferencing: null,
  timeZone: 'UTC',
  displayTimeZone: 'UTC',
  floating: false,
  status: 'open',
  kind: 'time',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  organizer: { id: 'u1', name: 'Alice', email: 'alice@example.com', image: null },
  requireEmail: false,
  hideParticipants: false,
  hideScores: false,
  disableComments: true,
  allowTentativeVotes: true,
  participantCount: 1,
  options: [
    { id: 'opt_1', startTime: '2027-01-15T14:00:00.000Z', duration: 60 },
    { id: 'opt_2', startTime: '2027-01-16T15:00:00.000Z', duration: 60 },
  ],
  adminUrl: 'https://rallly.example.com/polls/poll_time_1',
  inviteUrl: 'https://rallly.example.com/invite/poll_time_1',
};

describe('Rallly OpenAPI v1 client & RFC 5545 .ics export', () => {
  it('calls real Rallly v1 paths with connectionId header', async () => {
    const fetchSpy = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get(RALLLY_CONNECTION_ID_HEADER)).toBe('conn-123');
      if (url.endsWith('/api/v1/polls?status=open&limit=20')) {
        return Response.json({ data: [TIME_POLL], nextCursor: null });
      }
      if (url.endsWith('/api/v1/polls') && init?.method === 'POST') {
        return Response.json({ data: TIME_POLL }, { status: 201 });
      }
      if (url.endsWith('/api/v1/polls/poll_time_1/schedule') && init?.method === 'POST') {
        return Response.json({
          data: {
            pollId: 'poll_time_1',
            optionId: 'opt_1',
            status: 'scheduled',
            notifyParticipantIds: [],
          },
        });
      }
      return new Response('not found', { status: 404 });
    });

    const page = await listPolls(
      MOCK_CONN,
      { status: 'open', limit: 20 },
      { fetchImpl: fetchSpy as unknown as typeof fetch },
    );
    expect(page.data).toHaveLength(1);
    expect(page.data[0]?.inviteUrl).toBe('https://rallly.example.com/invite/poll_time_1');

    const created = await createPoll(
      MOCK_CONN,
      {
        title: 'Architecture Review',
        kind: 'time',
        timeZone: 'UTC',
        duration: 60,
        options: [{ startTime: '2027-01-15T14:00:00' }],
      },
      { fetchImpl: fetchSpy as unknown as typeof fetch },
    );
    expect(created.id).toBe('poll_time_1');

    const scheduled = await schedulePoll(
      MOCK_CONN,
      'poll_time_1',
      { optionId: 'opt_1', notify: 'none' },
      { fetchImpl: fetchSpy as unknown as typeof fetch },
    );
    expect(scheduled.status).toBe('scheduled');
  });

  it('maps participant availability spans accurately and preserves floating calendar dates', () => {
    const participant: RalllyParticipant = {
      id: 'p1',
      name: 'Bob',
      email: 'bob@example.com',
      createdAt: '2026-12-21T00:00:00.000Z',
      editUrl: 'https://rallly.example.com/invite/poll_time_1?token=abc',
      availability: [
        {
          start: '2027-01-15T14:00:00.000Z',
          end: '2027-01-15T15:00:00.000Z',
          allDay: false,
          modifiers: [],
        },
        {
          start: '2027-01-16T15:00:00.000Z',
          end: '2027-01-16T16:00:00.000Z',
          allDay: false,
          modifiers: ['ifNeedBe'],
        },
      ],
    };
    expect(resolveParticipantVoteForOption(TIME_POLL, participant, TIME_POLL.options[0]!)).toBe('yes');
    expect(resolveParticipantVoteForOption(TIME_POLL, participant, TIME_POLL.options[1]!)).toBe(
      'ifNeedBe',
    );

    const datePoll: RalllyPoll = {
      ...TIME_POLL,
      kind: 'date',
      timeZone: null,
      displayTimeZone: null,
      options: [{ id: 'd1', date: '2027-03-01' }],
    };
    const label = formatPollOptionLabel(datePoll, datePoll.options[0]!, 'America/Los_Angeles');
    expect(label.primary).toContain('Mar 1, 2027');

    const timeIcs = generateRalllyPollIcs(TIME_POLL, TIME_POLL.options[0]!);
    expect(timeIcs).toContain('DTSTART:20270115T140000Z');
    expect(timeIcs).toContain('DTEND:20270115T150000Z');

    const dateIcs = generateRalllyPollIcs(datePoll, datePoll.options[0]!);
    expect(dateIcs).toContain('DTSTART;VALUE=DATE:20270301');
    expect(dateIcs).toContain('DTEND;VALUE=DATE:20270302');
  });
});

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import type { RalllyConnectionInfo, RalllyHostBridge, RalllyPoll } from '@/core/rallly-types';
import {
  attachPassiveNimiLifecycle,
  getNimiAccountEpoch,
  resetNimiAccountEpochForTests,
  type NimiAppSessionSnapshot,
  type NimiShellElement,
} from '@/nimi/runtime';
import { runSchedulingAssistantStream } from '@/nimi/scheduling-assistant';

const LIVE_CONN: RalllyConnectionInfo = {
  serverUrl: 'https://rallly.example.com',
  serverOrigin: 'https://rallly.example.com',
  serverLabel: 'rallly.example.com',
  apiPrefix: '/api/v1',
  connectedAt: '2026-12-23T00:00:00.000Z',
  connectionId: 'conn-abc',
  sessionOnly: false,
  proxyBaseUrl: 'https://rallly.invalid/_rallly_proxy/https/rallly.example.com',
};

const SAMPLE_LIVE_POLL: RalllyPoll = {
  id: 'poll_live_42',
  title: 'Sprint 14 Demo',
  description: 'Choose the best demo slot',
  location: 'Main Room',
  conferencing: null,
  timeZone: 'UTC',
  displayTimeZone: 'UTC',
  floating: false,
  status: 'open',
  kind: 'date',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  organizer: { id: 'org1', name: 'Clara', email: 'clara@example.com', image: null },
  requireEmail: false,
  hideParticipants: false,
  hideScores: false,
  disableComments: true,
  allowTentativeVotes: true,
  participantCount: 2,
  options: [
    { id: 'opt_a', date: '2027-02-10' },
    { id: 'opt_b', date: '2027-02-11' },
  ],
  adminUrl: 'https://rallly.example.com/polls/poll_live_42',
  inviteUrl: 'https://rallly.example.com/invite/poll_live_42',
};

afterEach(() => {
  cleanup();
  delete window.ralllyNimiHost;
  resetNimiAccountEpochForTests();
  vi.restoreAllMocks();
});

describe('Rallly Companion UI & honest disconnected startup', () => {
  it('starts honestly disconnected with zero fake polls when no server is configured', async () => {
    const host: RalllyHostBridge = {
      getConnection: vi.fn(async () => null),
      getReconnectHint: vi.fn(async () => null),
      testConnection: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(async () => ({ ok: true })),
      openExternal: vi.fn(async () => ({ ok: true })),
    };
    window.ralllyNimiHost = host;

    render(<App />);
    expect(await screen.findByText('Connect to Rallly Server')).toBeInTheDocument();
    expect(screen.getByText(/No demo polls or fake votes are loaded/u)).toBeInTheDocument();
  });

  it('loads real server polls, renders share link & votes, and requires explicit confirmation to schedule', async () => {
    const host: RalllyHostBridge = {
      getConnection: vi.fn(async () => LIVE_CONN),
      getReconnectHint: vi.fn(async () => null),
      testConnection: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(async () => ({ ok: true })),
      openExternal: vi.fn(async () => ({ ok: true })),
    };
    window.ralllyNimiHost = host;

    let scheduledCalled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v1/polls?')) {
        return Response.json({ data: [SAMPLE_LIVE_POLL], nextCursor: null });
      }
      if (url.endsWith('/api/v1/polls/poll_live_42/results')) {
        return Response.json({
          data: {
            pollId: 'poll_live_42',
            kind: 'date',
            status: scheduledCalled ? 'scheduled' : 'open',
            participantCount: 2,
            highScore: 200,
            options: [
              {
                id: 'opt_a',
                date: '2027-02-10',
                score: 200,
                isTopChoice: true,
                votes: [
                  { type: 'yes', count: 2 },
                  { type: 'ifNeedBe', count: 0 },
                  { type: 'no', count: 0 },
                ],
              },
            ],
          },
        });
      }
      if (url.endsWith('/api/v1/polls/poll_live_42/participants')) {
        return Response.json({
          data: [
            {
              id: 'p1',
              name: 'Dana',
              email: 'dana@example.com',
              createdAt: '2026-12-21T00:00:00.000Z',
              editUrl: 'https://rallly.example.com/invite/poll_live_42?token=1',
              availability: [
                {
                  start: '2027-02-10T00:00:00.000Z',
                  end: '2027-02-11T00:00:00.000Z',
                  allDay: true,
                  modifiers: [],
                },
              ],
            },
          ],
        });
      }
      if (url.endsWith('/api/v1/polls/poll_live_42/invites')) {
        return Response.json({ data: [] });
      }
      if (url.endsWith('/api/v1/polls/poll_live_42/schedule') && init?.method === 'POST') {
        scheduledCalled = true;
        return Response.json({
          data: {
            pollId: 'poll_live_42',
            optionId: 'opt_a',
            status: 'scheduled',
            notifyParticipantIds: [],
          },
        });
      }
      if (url.endsWith('/api/v1/polls/poll_live_42')) {
        return Response.json({
          data: { ...SAMPLE_LIVE_POLL, status: scheduledCalled ? 'scheduled' : 'open' },
        });
      }
      return new Response('not found', { status: 404 });
    });

    render(<App />);
    expect(await screen.findByText('https://rallly.example.com/invite/poll_live_42')).toBeInTheDocument();
    expect(await screen.findByText('Dana')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Schedule/u }));
    expect(scheduledCalled).toBe(false);
    expect(screen.getByText('Finalize & Schedule Poll')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Schedule' }));
    await waitFor(() => expect(scheduledCalled).toBe(true));
  });
});

describe('App Shell 0.28.0 lifecycle hard-cut (revoked, view.viewKey, monotonic accountEpoch)', () => {
  function makeMockShell(initial: NimiAppSessionSnapshot) {
    const target = new EventTarget();
    let snap = initial;
    const shell = Object.assign(target, {
      get snapshot() {
        return snap;
      },
      emitState(next: NimiAppSessionSnapshot) {
        snap = next;
        target.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: next } }));
      },
    });
    return shell as unknown as NimiShellElement & { emitState: (s: NimiAppSessionSnapshot) => void };
  }

  function snapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
    const ac = new AbortController();
    return {
      identity: { status: 'signed-in', user: null, viewKey: 'view-a', signal: ac.signal },
      runtime: { status: 'disconnected' },
      busy: 'none',
      issue: null,
      pendingRevocation: false,
      revoked: false,
      view: { viewKey: 'view-a', scope: null },
      webView: { viewKey: 'view-a', scope: null },
      ...overrides,
    };
  }

  it('preserves state on same-view transient disconnect and never treats view===null checking as revocation', () => {
    const cleared = vi.fn();
    const transient = vi.fn();
    const shell = makeMockShell(
      snapshot({
        identity: { status: 'checking' },
        view: null,
        webView: null,
      }),
    );

    const detach = attachPassiveNimiLifecycle({
      shell,
      onAccountSessionCleared: cleared,
      onTransientDisconnect: transient,
    });

    expect(cleared).not.toHaveBeenCalled();
    expect(getNimiAccountEpoch()).toBe(0);

    // Connect view-a, then transient disconnect on same view-a
    shell.emitState(snapshot({ view: { viewKey: 'view-a', scope: null }, runtime: { status: 'recovering' } }));
    expect(cleared).not.toHaveBeenCalled();
    expect(transient).toHaveBeenCalled();
    expect(getNimiAccountEpoch()).toBe(0);

    // Account switch to view-b MUST clear and bump epoch
    shell.emitState(
      snapshot({
        identity: { status: 'signed-in', user: null, viewKey: 'view-b', signal: new AbortController().signal },
        view: { viewKey: 'view-b', scope: null },
      }),
    );
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(getNimiAccountEpoch()).toBe(1);

    // Revocation MUST clear and bump epoch
    shell.emitState(snapshot({ revoked: true, view: null, webView: null }));
    expect(cleared).toHaveBeenCalledTimes(2);
    expect(getNimiAccountEpoch()).toBe(2);

    detach();
  });

  it('drops stale AI stream completion when accountEpoch advances mid-flight', async () => {
    const shell = makeMockShell(snapshot());
    const detach = attachPassiveNimiLifecycle({ shell });
    const deltas: string[] = [];

    const outcome = await runSchedulingAssistantStream({
      mode: 'consensus-brief',
      prompt: 'Summarize',
      context: { serverLabel: 'rallly.example.com', activePoll: SAMPLE_LIVE_POLL },
      onDelta: (d) => deltas.push(d),
      requireRuntimeFn: async () => {
        const ac = new AbortController();
        return {
          ok: true,
          scope: {
            viewKey: 'view-a',
            signal: ac.signal,
            features: {} as never,
            client: {
              ai: {
                text: {
                  streamTurn: async () => {
                    const cancel = vi.fn(async () => undefined);
                    async function* gen() {
                      yield { type: 'delta', text: 'first ' };
                      shell.emitState(snapshot({ revoked: true, view: null, webView: null }));
                      yield { type: 'delta', text: 'stale-after-revocation' };
                      yield { type: 'completed' };
                    }
                    return Object.assign(gen(), { cancel });
                  },
                },
              },
            } as never,
          },
        };
      },
    });

    expect(outcome.status).toBe('cancelled');
    expect(deltas).toEqual(['first ']);
    detach();
  });
});

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NimiRequireRuntimeResult, NimiShellSlotState } from '@nimiplatform/app-shell';

const mocks = vi.hoisted(() => ({
  requireNimiRuntime: vi.fn<() => Promise<NimiRequireRuntimeResult>>(),
}));

vi.mock('@nimiplatform/app-shell', async () => {
  const actual = await vi.importActual<typeof import('@nimiplatform/app-shell')>(
    '@nimiplatform/app-shell',
  );
  return {
    ...actual,
    requireNimiRuntime: mocks.requireNimiRuntime,
  };
});

import { App } from '@/App';
import {
  SCHEDULER_SLOT_ID,
  describeSlotPosture,
  parseConsensusResult,
  parseGeneratedPollDraft,
  streamConsensusAndInvite,
  streamNaturalLanguagePoll,
} from '@/lib/nimi-ai';
import { createSeedPolls } from '@/lib/seed';

function createMockStream(
  events: readonly { readonly type: string; readonly text?: string; readonly reasonCode?: string; readonly actionHint?: string }[],
  onCancel?: () => void,
) {
  return {
    cancel: vi.fn(async () => {
      onCancel?.();
    }),
    async *[Symbol.asyncIterator]() {
      for (const event of events) {
        yield event;
      }
    },
  };
}

describe('Nimi AI Scheduling Assistant adapter & non-intrusive lifecycle', () => {
  let container: HTMLDivElement;
  let shellEl: HTMLElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    mocks.requireNimiRuntime.mockReset();

    shellEl = document.createElement('nimi-shell');
    shellEl.setAttribute('app-id', 'io.github.nimiplatform.rallly');
    document.body.appendChild(shellEl);

    container = document.createElement('div');
    container.id = 'root';
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    shellEl.remove();
  });

  it('opens immediately in guest-preview with zero startup requireNimiRuntime calls and zero top-level model pills', async () => {
    await act(async () => {
      root.render(<App />);
    });

    expect(mocks.requireNimiRuntime).not.toHaveBeenCalled();
    expect(document.querySelectorAll('nimi-shell')).toHaveLength(1);
    expect(container.querySelector('[data-testid="rallly-poll-title"]')?.textContent).toBe(
      'Q1 Architecture Review',
    );
    // Zero <nimi-model-pill> outside the open AI drawer
    expect(container.querySelector('nimi-model-pill')).toBeNull();
    // AI button keeps natural copy without connection chrome
    expect(container.querySelector('[data-testid="nimi-rallly-ai-btn"]')?.textContent).toContain(
      'AI Assistant',
    );
  });

  it('mounts <nimi-model-pill slot-id="scheduler"> only when drawer opens and returns quietly on connection-required', async () => {
    mocks.requireNimiRuntime.mockResolvedValue({
      ok: false,
      reason: 'signed-out',
      reasonCode: 'NIMI_CONNECTION_REQUIRED',
      prompted: true,
      slotId: SCHEDULER_SLOT_ID,
    });

    await act(async () => {
      root.render(<App />);
    });

    const aiBtn = container.querySelector<HTMLButtonElement>('[data-testid="nimi-rallly-ai-btn"]')!;
    await act(async () => {
      aiBtn.click();
    });

    const pill = container.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('scheduler');

    const promptInput = container.querySelector<HTMLTextAreaElement>(
      '[data-testid="nimi-rallly-prompt-input"]',
    )!;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )!.set!;
    await act(async () => {
      setter.call(promptInput, '1-hour design critique next Tuesday morning');
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const generateBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="nimi-rallly-generate-btn"]',
    )!;
    await act(async () => {
      generateBtn.click();
    });

    expect(mocks.requireNimiRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai',
        slotId: 'scheduler',
      }),
    );
    // No redundant error alert when Nimi Center prompts connection
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('streams natural-language poll builder output and creates the new poll on Apply click', async () => {
    const scopeAbort = new AbortController();
    const jsonPayload = JSON.stringify({
      title: 'Design Critique — SF & Tokyo',
      description: '1-hour review across Tuesday–Thursday mornings.',
      location: 'Figma Huddle',
      organizer: 'Maya',
      primaryTimeZone: 'America/Los_Angeles',
      secondaryTimeZone: 'Asia/Tokyo',
      options: [
        { startIso: '2026-04-14T16:00:00.000Z', durationMinutes: 60 },
        { startIso: '2026-04-15T16:30:00.000Z', durationMinutes: 60 },
        { startIso: '2026-04-16T16:00:00.000Z', durationMinutes: 60 },
      ],
      suggestedParticipants: ['Maya', 'Kenji', 'Elena', 'Marcus'],
    });

    const streamTurn = vi.fn(async () =>
      createMockStream([
        { type: 'delta', text: '```json\n' + jsonPayload.slice(0, 60) },
        { type: 'delta', text: jsonPayload.slice(60) + '\n```' },
        { type: 'completed' },
      ]),
    );

    mocks.requireNimiRuntime.mockResolvedValue({
      ok: true,
      scope: {
        viewKey: 'view-1',
        signal: scopeAbort.signal,
        features: { modelSettings: true } as never,
        client: {
          ai: { text: { streamTurn } },
        } as never,
      },
    });

    await act(async () => {
      root.render(<App />);
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="nimi-rallly-ai-btn"]')!.click();
    });

    const promptInput = container.querySelector<HTMLTextAreaElement>(
      '[data-testid="nimi-rallly-prompt-input"]',
    )!;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )!.set!;
    await act(async () => {
      setter.call(
        promptInput,
        'Schedule a 1-hour design critique next week across Tuesday-Thursday mornings for 4 teammates in San Francisco and Tokyo',
      );
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="nimi-rallly-generate-btn"]')!
        .click();
    });

    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: 'scheduler' },
      }),
    );

    const applyBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="nimi-rallly-apply-btn"]',
    );
    expect(applyBtn).not.toBeNull();

    await act(async () => {
      applyBtn!.click();
    });

    // Drawer closed and new AI-created poll is now active in the matrix
    expect(container.querySelector('[data-testid="nimi-rallly-ai-drawer"]')).toBeNull();
    expect(container.querySelector('[data-testid="rallly-poll-title"]')?.textContent).toBe(
      'Design Critique — SF & Tokyo',
    );
  });

  it('preserves all local polls and user votes on transient nimi:scope-change({ scope: null }) while aborting active AI stream', async () => {
    const scopeAbort = new AbortController();
    let resolvePendingChunk: (() => void) | null = null;
    const cancelSpy = vi.fn(async () => {
      resolvePendingChunk?.();
    });

    const hangingStream = {
      cancel: cancelSpy,
      async *[Symbol.asyncIterator]() {
        yield { type: 'delta', text: '{"title": "In flight' };
        await new Promise<void>((resolve) => {
          resolvePendingChunk = resolve;
        });
      },
    };

    mocks.requireNimiRuntime.mockResolvedValue({
      ok: true,
      scope: {
        viewKey: 'view-1',
        signal: scopeAbort.signal,
        features: { modelSettings: true } as never,
        client: {
          ai: { text: { streamTurn: vi.fn(async () => hangingStream) } },
        } as never,
      },
    });

    await act(async () => {
      root.render(<App />);
    });

    // Mutate a vote locally first
    const voteCell = container.querySelector<HTMLButtonElement>(
      '[data-testid="vote-cell-part-maya-opt-tue-1600"]',
    )!;
    expect(voteCell.dataset.vote).toBe('yes');
    await act(async () => {
      voteCell.click();
    });
    expect(voteCell.dataset.vote).toBe('ifNeedBe');

    // Open AI drawer and start an in-flight stream
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="nimi-rallly-ai-btn"]')!.click();
    });
    const promptInput = container.querySelector<HTMLTextAreaElement>(
      '[data-testid="nimi-rallly-prompt-input"]',
    )!;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLTextAreaElement.prototype,
      'value',
    )!.set!;
    await act(async () => {
      setter.call(promptInput, 'Plan a retrospective');
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('[data-testid="nimi-rallly-generate-btn"]')!
        .click();
    });

    // Simulate transient network disconnect: retained: true, scope: null
    await act(async () => {
      shellEl.dispatchEvent(
        new CustomEvent('nimi:scope-change', {
          detail: {
            scope: null,
            viewKey: 'view-1',
            retained: true,
            reason: 'transient-disconnect',
          },
        }),
      );
    });

    // Active AI stream was cancelled cleanly
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // Local poll title and user's edited vote are 100% preserved (NEVER wiped!)
    expect(container.querySelector('[data-testid="rallly-poll-title"]')?.textContent).toBe(
      'Q1 Architecture Review',
    );
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="vote-cell-part-maya-opt-tue-1600"]',
      )?.dataset.vote,
    ).toBe('ifNeedBe');
  });

  it('parses fenced and wall-time AI drafts, consensus invites, failed events, and real slot postures', async () => {
    const draft = parseGeneratedPollDraft(
      'Here is your poll:\n```json\n{"title":"Sprint Sync","primaryTimeZone":"Europe/London","options":[{"date":"2026-05-12","time":"09:30","durationMinutes":45}]}\n```',
      new Date('2026-05-01T00:00:00.000Z'),
    );
    expect(draft.title).toBe('Sprint Sync');
    expect(draft.primaryTimeZone).toBe('Europe/London');
    expect(draft.options).toHaveLength(1);
    expect(draft.options[0].durationMinutes).toBe(45);

    const [seedPoll] = createSeedPolls(new Date('2026-04-01T00:00:00.000Z'));
    const consensus = parseConsensusResult(
      JSON.stringify({
        recommendedOptionIndex: 1,
        recommendedLabel: 'Wed 4:30 PM PDT / Thu 8:30 AM JST',
        summary: 'Unanimous 4/4 availability.',
        tradeoffs: ['Minimal Tokyo early-morning burden'],
        inviteMessage: 'Confirmed for Wednesday 4:30 PM PDT!',
      }),
      seedPoll,
    );
    expect(consensus.recommendedOptionIndex).toBe(1);
    expect(consensus.inviteMessage).toContain('Wednesday');

    // Failed event surfaces clean error message
    const scopeAbort = new AbortController();
    mocks.requireNimiRuntime.mockResolvedValue({
      ok: true,
      scope: {
        viewKey: 'v1',
        signal: scopeAbort.signal,
        features: { modelSettings: true } as never,
        client: {
          ai: {
            text: {
              streamTurn: vi.fn(async () =>
                createMockStream([
                  { type: 'failed', reasonCode: 'PROVIDER_TIMEOUT', actionHint: 'Model timed out.' },
                ]),
              ),
            },
          },
        } as never,
      },
    });
    const failedOutcome = await streamConsensusAndInvite(seedPoll, {});
    expect(failedOutcome).toEqual({ status: 'error', message: 'Model timed out.' });

    // Pre-aborted signal returns aborted immediately without calling runtime
    const abortedController = new AbortController();
    abortedController.abort();
    const abortedOutcome = await streamNaturalLanguagePoll('anything', {
      defaultTimeZone: 'UTC',
      signal: abortedController.signal,
    });
    expect(abortedOutcome).toEqual({ status: 'aborted' });

    // Slot posture values (actual Runtime postures, never guessing legacy strings)
    const configuredSlot = {
      slotId: 'scheduler',
      capabilityContract: 'text.generate',
      label: 'AI Scheduling Assistant',
      modelName: 'gpt-4o-mini',
      source: 'cloud',
      posture: 'cloud-configured',
      ready: true,
    } satisfies NimiShellSlotState;
    expect(describeSlotPosture(configuredSlot)).toEqual({
      ready: true,
      posture: 'cloud-configured',
    });

    const unconfiguredSlot = {
      ...configuredSlot,
      modelName: '',
      source: 'unset',
      posture: 'not-configured',
      ready: false,
    } satisfies NimiShellSlotState;
    expect(describeSlotPosture(unconfiguredSlot)).toEqual({
      ready: false,
      posture: 'not-configured',
    });
  });
});

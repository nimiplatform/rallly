import { describe, expect, it } from 'vitest';
import {
  ACTIVE_POLL_STORAGE_KEY,
  POLLS_STORAGE_KEY,
  addCommentToPoll,
  addOptionToPoll,
  addParticipantToPoll,
  addPollToState,
  createPollRecord,
  cycleParticipantVote,
  deleteCommentFromPoll,
  deletePollFromState,
  exportPollJson,
  finalizePollOption,
  importPollJson,
  loadPollStoreState,
  persistPollStoreState,
  removeOptionFromPoll,
  removeParticipantFromPoll,
  reopenPoll,
  updatePollInState,
  updatePollMeta,
} from '@/lib/poll-store';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('local-first poll store CRUD and persistence', () => {
  it('loads realistic seeded polls immediately with zero storage setup', () => {
    const storage = createMemoryStorage();
    const state = loadPollStoreState(storage);

    expect(state.polls.length).toBeGreaterThanOrEqual(2);
    const active = state.polls.find((p) => p.id === state.activePollId)!;
    expect(active.title).toBe('Q1 Architecture Review');
    expect(active.participants).toHaveLength(4);
    expect(active.options).toHaveLength(5);
    expect(active.primaryTimeZone).toBe('America/Los_Angeles');
    expect(active.secondaryTimeZone).toBe('Asia/Tokyo');
  });

  it('supports full poll, option, vote, comment, finalize, and reopen CRUD', () => {
    const storage = createMemoryStorage();
    let state = loadPollStoreState(storage);

    const created = createPollRecord({
      title: 'Release Go/No-Go',
      description: 'Final sign-off call',
      location: 'Meet',
      organizer: 'Maya',
      primaryTimeZone: 'America/New_York',
      secondaryTimeZone: 'Europe/London',
      options: [
        { startIso: '2026-05-05T14:00:00.000Z', durationMinutes: 30 },
        { startIso: '2026-05-06T14:00:00.000Z', durationMinutes: 30 },
      ],
    });

    state = addPollToState(state, created);
    expect(state.activePollId).toBe(created.id);

    // Add option, participant, cycle votes, add comment, finalize & reopen
    state = updatePollInState(state, created.id, (poll) =>
      addOptionToPoll(poll, { startIso: '2026-05-07T14:00:00.000Z', durationMinutes: 45 }),
    );
    let current = state.polls.find((p) => p.id === created.id)!;
    expect(current.options).toHaveLength(3);

    const targetOptId = current.options[1].id;
    state = updatePollInState(state, created.id, (poll) =>
      addParticipantToPoll(poll, { name: 'Alex Rivera', timeZone: 'Europe/London' }),
    );
    current = state.polls.find((p) => p.id === created.id)!;
    const partId = current.participants[0].id;

    // Cycle: none -> yes -> ifNeedBe -> no -> none
    state = updatePollInState(state, created.id, (p) => cycleParticipantVote(p, partId, targetOptId));
    expect(state.polls[0].participants[0].votes[targetOptId]).toBe('yes');
    state = updatePollInState(state, created.id, (p) => cycleParticipantVote(p, partId, targetOptId));
    expect(state.polls[0].participants[0].votes[targetOptId]).toBe('ifNeedBe');
    state = updatePollInState(state, created.id, (p) => cycleParticipantVote(p, partId, targetOptId));
    expect(state.polls[0].participants[0].votes[targetOptId]).toBe('no');
    state = updatePollInState(state, created.id, (p) => cycleParticipantVote(p, partId, targetOptId));
    expect(state.polls[0].participants[0].votes[targetOptId]).toBeUndefined();

    // Comments
    state = updatePollInState(state, created.id, (p) => addCommentToPoll(p, 'Alex', 'Works for London!'));
    expect(state.polls[0].comments).toHaveLength(1);
    const commentId = state.polls[0].comments[0].id;
    state = updatePollInState(state, created.id, (p) => deleteCommentFromPoll(p, commentId));
    expect(state.polls[0].comments).toHaveLength(0);

    // Finalize & reopen
    state = updatePollInState(state, created.id, (p) => finalizePollOption(p, targetOptId));
    expect(state.polls[0].status).toBe('finalized');
    expect(state.polls[0].finalizedOptionId).toBe(targetOptId);

    state = updatePollInState(state, created.id, (p) => reopenPoll(p));
    expect(state.polls[0].status).toBe('open');
    expect(state.polls[0].finalizedOptionId).toBeNull();

    // Update metadata & remove option/participant
    state = updatePollInState(state, created.id, (p) => updatePollMeta(p, { title: 'Updated Go/No-Go' }));
    state = updatePollInState(state, created.id, (p) => removeOptionFromPoll(p, targetOptId));
    state = updatePollInState(state, created.id, (p) => removeParticipantFromPoll(p, partId));
    expect(state.polls[0].title).toBe('Updated Go/No-Go');
    expect(state.polls[0].options).toHaveLength(2);
    expect(state.polls[0].participants).toHaveLength(0);

    // Persist and reload from localStorage
    persistPollStoreState(state, storage);
    expect(storage.getItem(POLLS_STORAGE_KEY)).toBeTruthy();
    expect(storage.getItem(ACTIVE_POLL_STORAGE_KEY)).toBe(created.id);

    const reloaded = loadPollStoreState(storage);
    expect(reloaded.activePollId).toBe(created.id);
    expect(reloaded.polls.find((p) => p.id === created.id)?.title).toBe('Updated Go/No-Go');

    // Delete poll falls back cleanly
    const afterDelete = deletePollFromState(reloaded, created.id);
    expect(afterDelete.polls.some((p) => p.id === created.id)).toBe(false);
    expect(afterDelete.activePollId).toBe(afterDelete.polls[0].id);
  });

  it('exports and imports portable poll JSON with fresh poll IDs and rejects invalid payloads', () => {
    const poll = createPollRecord({
      title: 'Portable Architecture Sync',
      primaryTimeZone: 'UTC',
      options: [{ startIso: '2026-06-10T15:00:00.000Z', durationMinutes: 60 }],
      participants: [{ name: 'Nadia' }],
    });

    const exported = exportPollJson(poll);
    const imported = importPollJson(exported);

    expect(imported.title).toBe(poll.title);
    expect(imported.id).not.toBe(poll.id);
    expect(imported.options).toHaveLength(1);
    expect(imported.participants).toHaveLength(1);

    expect(() => importPollJson('{not json')).toThrow(/Invalid JSON/u);
    expect(() => importPollJson(JSON.stringify({ poll: { title: 'Empty', options: [] } }))).toThrow(
      /valid Rallly poll/u,
    );
  });
});

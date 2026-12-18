import { useEffect, useMemo, useRef, useState } from 'react';
import type { AiPollDraft, Poll } from '@/types/poll';
import { rankPollOptions } from '@/lib/consensus';
import { downloadIcsFile } from '@/lib/ics';
import { subscribeNimiLifecycle } from '@/lib/nimi-ai';
import {
  addCommentToPoll,
  addOptionToPoll,
  addParticipantToPoll,
  addPollToState,
  createPollFromAiDraft,
  createPollRecord,
  cycleParticipantVote,
  deleteCommentFromPoll,
  deletePollFromState,
  finalizePollOption,
  loadPollStoreState,
  persistPollStoreState,
  removeOptionFromPoll,
  removeParticipantFromPoll,
  reopenPoll,
  updatePollInState,
  updatePollMeta,
  type CreatePollInput,
  type PollStoreState,
  type UpdatePollMetaInput,
} from '@/lib/poll-store';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { CommentsSection } from './components/CommentsSection';
import { Header } from './components/Header';
import { PollHeaderCard } from './components/PollHeaderCard';
import { PollMatrix } from './components/PollMatrix';
import { PollModal } from './components/PollModal';
import { ShareModal } from './components/ShareModal';
import { TopDatesCard } from './components/TopDatesCard';

export function App() {
  const [store, setStore] = useState<PollStoreState>(() => loadPollStoreState());
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);

  const activeStreamAbortRef = useRef<AbortController | null>(null);

  // Persist local polls & active selection cleanly to localStorage
  useEffect(() => {
    persistPollStoreState(store);
  }, [store]);

  // Passive Nimi lifecycle listener:
  // - Never triggers login/connection prompts on startup.
  // - Never clears polls, votes, or drafts on transient disconnect (`scope: null`).
  // - Only aborts any in-flight AI stream when disconnected.
  useEffect(() => {
    return subscribeNimiLifecycle({
      onAbortActiveStream: () => {
        activeStreamAbortRef.current?.abort();
        activeStreamAbortRef.current = null;
      },
    });
  }, []);

  const activePoll: Poll = useMemo(
    () => store.polls.find((p) => p.id === store.activePollId) ?? store.polls[0],
    [store],
  );

  const ranked = useMemo(() => rankPollOptions(activePoll), [activePoll]);

  const mutateActivePoll = (updater: (poll: Poll) => Poll) => {
    setStore((prev) => updatePollInState(prev, activePoll.id, updater));
  };

  const handleCreatePoll = (input: CreatePollInput) => {
    const poll = createPollRecord(input);
    setStore((prev) => addPollToState(prev, poll));
  };

  const handleApplyAiDraft = (draft: AiPollDraft) => {
    const poll = createPollFromAiDraft(draft);
    setStore((prev) => addPollToState(prev, poll));
  };

  const handleUpdatePoll = (patch: UpdatePollMetaInput) => {
    mutateActivePoll((poll) => updatePollMeta(poll, patch));
  };

  const handleImportPoll = (imported: Poll) => {
    setStore((prev) => addPollToState(prev, imported));
  };

  return (
    <div className="min-h-screen bg-[#f6f7fb] text-slate-900">
      <Header
        polls={store.polls}
        activePoll={activePoll}
        onSelectPoll={(pollId) => setStore((prev) => ({ ...prev, activePollId: pollId }))}
        onDeletePoll={(pollId) => setStore((prev) => deletePollFromState(prev, pollId))}
        onOpenNewPoll={() => setModalMode('create')}
        onOpenShare={() => setShareOpen(true)}
        onOpenAiDrawer={() => setAiDrawerOpen(true)}
      />

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <PollHeaderCard
          poll={activePoll}
          onEditPoll={() => setModalMode('edit')}
          onReopenPoll={() => mutateActivePoll(reopenPoll)}
          onDownloadIcs={(optionId) => downloadIcsFile(activePoll, optionId)}
        />

        <TopDatesCard
          poll={activePoll}
          ranked={ranked}
          onFinalizeOption={(optionId) =>
            mutateActivePoll((poll) => finalizePollOption(poll, optionId))
          }
          onDownloadIcs={(optionId) => downloadIcsFile(activePoll, optionId)}
        />

        <PollMatrix
          poll={activePoll}
          ranked={ranked}
          onCycleVote={(participantId, optionId) =>
            mutateActivePoll((poll) => cycleParticipantVote(poll, participantId, optionId))
          }
          onAddParticipant={(input) =>
            mutateActivePoll((poll) => addParticipantToPoll(poll, input))
          }
          onRemoveParticipant={(participantId) =>
            mutateActivePoll((poll) => removeParticipantFromPoll(poll, participantId))
          }
          onAddOption={(option) => mutateActivePoll((poll) => addOptionToPoll(poll, option))}
          onRemoveOption={(optionId) =>
            mutateActivePoll((poll) => removeOptionFromPoll(poll, optionId))
          }
          onFinalizeOption={(optionId) =>
            mutateActivePoll((poll) => finalizePollOption(poll, optionId))
          }
          onChangeTimeZones={(primaryTimeZone, secondaryTimeZone) =>
            mutateActivePoll((poll) =>
              updatePollMeta(poll, { primaryTimeZone, secondaryTimeZone }),
            )
          }
        />

        <CommentsSection
          poll={activePoll}
          onAddComment={(author, text) =>
            mutateActivePoll((poll) => addCommentToPoll(poll, author, text))
          }
          onDeleteComment={(commentId) =>
            mutateActivePoll((poll) => deleteCommentFromPoll(poll, commentId))
          }
        />
      </main>

      {modalMode ? (
        <PollModal
          mode={modalMode}
          poll={modalMode === 'edit' ? activePoll : undefined}
          onClose={() => setModalMode(null)}
          onCreate={handleCreatePoll}
          onUpdate={handleUpdatePoll}
        />
      ) : null}

      {shareOpen ? (
        <ShareModal
          poll={activePoll}
          onClose={() => setShareOpen(false)}
          onImportPoll={handleImportPoll}
        />
      ) : null}

      <AiAssistantDrawer
        open={aiDrawerOpen}
        activePoll={activePoll}
        ranked={ranked}
        activeStreamAbortRef={activeStreamAbortRef}
        onClose={() => setAiDrawerOpen(false)}
        onApplyPollDraft={handleApplyAiDraft}
        onFinalizeOption={(optionId) =>
          mutateActivePoll((poll) => finalizePollOption(poll, optionId))
        }
      />
    </div>
  );
}

export default App;

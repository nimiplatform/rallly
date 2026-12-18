import { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Check,
  Copy,
  Loader2,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import type { AiConsensusResult, AiPollDraft, Poll, RankedPollOption } from '@/types/poll';
import {
  formatDuration,
  formatFullDateTime,
  formatSecondarySlotTime,
} from '@/lib/datetime';
import {
  SCHEDULER_SLOT_ID,
  streamConsensusAndInvite,
  streamNaturalLanguagePoll,
} from '@/lib/nimi-ai';

interface AiAssistantDrawerProps {
  readonly open: boolean;
  readonly activePoll: Poll;
  readonly ranked: readonly RankedPollOption[];
  readonly activeStreamAbortRef: React.MutableRefObject<AbortController | null>;
  readonly onClose: () => void;
  readonly onApplyPollDraft: (draft: AiPollDraft) => void;
  readonly onFinalizeOption: (optionId: string) => void;
}

type AssistantTab = 'builder' | 'consensus';

const EXAMPLE_PROMPTS = [
  'Schedule a 1-hour design critique next week across Tuesday-Thursday mornings for 4 teammates in San Francisco and Tokyo',
  'Plan a 45-minute sprint retrospective next Wednesday or Thursday afternoon between New York and London',
  'Find a 90-minute Q2 roadmap workshop slot next week in San Francisco with Maya, Kenji, and Elena',
];

export function AiAssistantDrawer({
  open,
  activePoll,
  ranked,
  activeStreamAbortRef,
  onClose,
  onApplyPollDraft,
  onFinalizeOption,
}: AiAssistantDrawerProps) {
  const [tab, setTab] = useState<AssistantTab>('builder');
  const [prompt, setPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamPreview, setStreamPreview] = useState('');
  const [pollDraft, setPollDraft] = useState<AiPollDraft | null>(null);
  const [consensusResult, setConsensusResult] = useState<AiConsensusResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeStreamAbortRef.current?.abort();
      activeStreamAbortRef.current = null;
    };
  }, [activeStreamAbortRef]);

  // Clear stale consensus result when switching active poll
  useEffect(() => {
    setConsensusResult(null);
  }, [activePoll.id]);

  if (!open) {
    return null;
  }

  const stopActiveStream = () => {
    activeStreamAbortRef.current?.abort();
    activeStreamAbortRef.current = null;
    setStreaming(false);
  };

  const handleClose = () => {
    stopActiveStream();
    onClose();
  };

  const handleGeneratePoll = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned || streaming) return;

    stopActiveStream();
    const controller = new AbortController();
    activeStreamAbortRef.current = controller;

    setStreaming(true);
    setStreamPreview('');
    setPollDraft(null);
    setErrorMessage(null);

    const outcome = await streamNaturalLanguagePoll(cleaned, {
      defaultTimeZone: activePoll.primaryTimeZone,
      signal: controller.signal,
      onDelta: (_chunk, accumulated) => {
        if (mountedRef.current) setStreamPreview(accumulated);
      },
    });

    if (!mountedRef.current) return;
    if (activeStreamAbortRef.current === controller) {
      activeStreamAbortRef.current = null;
    }
    setStreaming(false);

    if (outcome.status === 'ok') {
      setPollDraft(outcome.data);
      return;
    }
    // Connection/slot prompts are handled by Nimi Center without redundant error toasts.
    if (outcome.status === 'connection-required' || outcome.status === 'aborted') {
      return;
    }
    setErrorMessage(outcome.message);
  };

  const handleAnalyzeConsensus = async () => {
    if (streaming) return;

    stopActiveStream();
    const controller = new AbortController();
    activeStreamAbortRef.current = controller;

    setStreaming(true);
    setStreamPreview('');
    setConsensusResult(null);
    setErrorMessage(null);

    const outcome = await streamConsensusAndInvite(activePoll, {
      signal: controller.signal,
      onDelta: (_chunk, accumulated) => {
        if (mountedRef.current) setStreamPreview(accumulated);
      },
    });

    if (!mountedRef.current) return;
    if (activeStreamAbortRef.current === controller) {
      activeStreamAbortRef.current = null;
    }
    setStreaming(false);

    if (outcome.status === 'ok') {
      setConsensusResult(outcome.data);
      return;
    }
    if (outcome.status === 'connection-required' || outcome.status === 'aborted') {
      return;
    }
    setErrorMessage(outcome.message);
  };

  const handleCopyInvite = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const recommendedOption =
    consensusResult?.recommendedOptionIndex !== null &&
    consensusResult?.recommendedOptionIndex !== undefined
      ? ranked[consensusResult.recommendedOptionIndex - 1]?.option ?? null
      : null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="AI Scheduling Assistant"
      data-testid="nimi-rallly-ai-drawer"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-950">AI Scheduling Assistant</h2>
              <p className="text-xs text-slate-500">Build polls or synthesize team consensus</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close AI Scheduling Assistant"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Inline Nimi Model Pill — mounted ONLY inside the open AI drawer */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
          <span className="text-xs font-medium text-slate-500">Model</span>
          <nimi-model-pill slot-id={SCHEDULER_SLOT_ID} />
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200/80 bg-white px-5 pt-2">
          <button
            type="button"
            onClick={() => {
              setTab('builder');
              setErrorMessage(null);
            }}
            data-testid="nimi-rallly-tab-builder"
            className={`border-b-2 pb-2.5 text-xs font-semibold transition-colors ${
              tab === 'builder'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Build Poll from Text
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('consensus');
              setErrorMessage(null);
            }}
            data-testid="nimi-rallly-tab-consensus"
            className={`border-b-2 pb-2.5 text-xs font-semibold transition-colors ${
              tab === 'consensus'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Consensus &amp; Invite Writer
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'builder' ? (
            <>
              <form onSubmit={handleGeneratePoll} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Describe the meeting you want to schedule
                </label>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g., Schedule a 1-hour design critique next week across Tuesday-Thursday mornings for 4 teammates in San Francisco and Tokyo"
                  data-testid="nimi-rallly-prompt-input"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />

                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_PROMPTS.map((example, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPrompt(example)}
                      className="max-w-full truncate rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 transition-colors hover:border-indigo-200 hover:bg-indigo-50/70 hover:text-indigo-700"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={streaming || !prompt.trim()}
                    data-testid="nimi-rallly-generate-btn"
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-45"
                  >
                    {streaming ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Drafting Poll...</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="h-4 w-4" />
                        <span>Generate Poll Options</span>
                      </>
                    )}
                  </button>
                  {streaming ? (
                    <button
                      type="button"
                      onClick={stopActiveStream}
                      data-testid="nimi-rallly-stop-btn"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : null}
                </div>
              </form>

              {errorMessage ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
                >
                  {errorMessage}
                </div>
              ) : null}

              {streaming && streamPreview ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Streaming response
                  </div>
                  <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-600">
                    {streamPreview}
                  </pre>
                </div>
              ) : null}

              {pollDraft ? (
                <div
                  data-testid="nimi-rallly-draft-preview"
                  className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4"
                >
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
                      Ready to Create
                    </div>
                    <h3 className="mt-0.5 text-base font-bold text-slate-950">
                      {pollDraft.title}
                    </h3>
                    {pollDraft.description ? (
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {pollDraft.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                    <span className="rounded-md bg-white px-2 py-0.5 font-medium ring-1 ring-slate-200/80">
                      {pollDraft.primaryTimeZone}
                    </span>
                    {pollDraft.secondaryTimeZone ? (
                      <span className="rounded-md bg-white px-2 py-0.5 font-medium ring-1 ring-slate-200/80">
                        vs {pollDraft.secondaryTimeZone}
                      </span>
                    ) : null}
                    {pollDraft.location ? (
                      <span className="rounded-md bg-white px-2 py-0.5 font-medium ring-1 ring-slate-200/80">
                        {pollDraft.location}
                      </span>
                    ) : null}
                  </div>

                  <ul className="space-y-1.5">
                    {pollDraft.options.map((opt, idx) => {
                      const secondary = formatSecondarySlotTime(
                        opt.startIso,
                        pollDraft.primaryTimeZone,
                        pollDraft.secondaryTimeZone,
                      );
                      return (
                        <li
                          key={`${opt.startIso}-${idx}`}
                          className="rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                            <span>{formatFullDateTime(opt.startIso, pollDraft.primaryTimeZone)}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                              {formatDuration(opt.durationMinutes)}
                            </span>
                          </div>
                          {secondary ? (
                            <div className="mt-0.5 text-[11px] text-slate-500">{secondary}</div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>

                  <button
                    type="button"
                    onClick={() => {
                      onApplyPollDraft(pollDraft);
                      setPollDraft(null);
                      setPrompt('');
                      onClose();
                    }}
                    data-testid="nimi-rallly-apply-btn"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
                  >
                    <Check className="h-4 w-4" />
                    <span>Create Poll</span>
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600">
                <div className="font-semibold text-slate-900">{activePoll.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-slate-500">
                  <span>{activePoll.options.length} candidate slots</span>
                  <span>·</span>
                  <span>{activePoll.participants.length} participants</span>
                  <span>·</span>
                  <span>{activePoll.comments.length} comments</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAnalyzeConsensus}
                  disabled={streaming}
                  data-testid="nimi-rallly-analyze-btn"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:opacity-45"
                >
                  {streaming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Analyzing Votes...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Analyze &amp; Draft Invite</span>
                    </>
                  )}
                </button>
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopActiveStream}
                    data-testid="nimi-rallly-stop-btn"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : null}
              </div>

              {errorMessage ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
                >
                  {errorMessage}
                </div>
              ) : null}

              {streaming && streamPreview ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Streaming analysis
                  </div>
                  <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-600">
                    {streamPreview}
                  </pre>
                </div>
              ) : null}

              {consensusResult ? (
                <div
                  data-testid="nimi-rallly-consensus-result"
                  className="space-y-3.5 rounded-2xl border border-emerald-200/90 bg-emerald-50/35 p-4"
                >
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                      Recommended Slot
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-950">
                      {consensusResult.recommendedLabel}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                      {consensusResult.summary}
                    </p>
                  </div>

                  {consensusResult.tradeoffs.length > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-700">Trade-offs</div>
                      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600">
                        {consensusResult.tradeoffs.map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Confirmation Invite Draft
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyInvite(consensusResult.inviteMessage)}
                        data-testid="nimi-rallly-copy-invite-btn"
                        className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                      >
                        {copiedInvite ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                      {consensusResult.inviteMessage}
                    </p>
                  </div>

                  {recommendedOption && activePoll.status !== 'finalized' ? (
                    <button
                      type="button"
                      onClick={() => {
                        onFinalizeOption(recommendedOption.id);
                        onClose();
                      }}
                      data-testid="nimi-rallly-finalize-recommended-btn"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                    >
                      <CalendarCheck2 className="h-4 w-4" />
                      <span>Finalize Recommended Slot</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

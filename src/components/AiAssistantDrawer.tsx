import { useRef, useState } from 'react';
import { Copy, Loader2, Sparkles, Square, Wand2, X } from 'lucide-react';
import type {
  CreateRalllyPollInput,
  RalllyParticipant,
  RalllyPoll,
  RalllyPollResults,
} from '@/core/rallly-types';
import {
  runSchedulingAssistantStream,
  type SchedulingAssistantMode,
} from '@/nimi/scheduling-assistant';

export interface AiAssistantViewState {
  readonly mode: SchedulingAssistantMode;
  readonly prompt: string;
  readonly outputText: string;
  readonly parsedDraft: CreateRalllyPollInput | null;
  readonly statusMessage: string | null;
}

interface AiAssistantDrawerProps {
  readonly open: boolean;
  readonly serverLabel: string;
  readonly activePoll: RalllyPoll | null;
  readonly results: RalllyPollResults | null;
  readonly participants: readonly RalllyParticipant[];
  readonly state: AiAssistantViewState;
  readonly onStateChange: (updater: (prev: AiAssistantViewState) => AiAssistantViewState) => void;
  readonly onApplyPollDraft: (draft: CreateRalllyPollInput) => void;
  readonly onClose: () => void;
}

export function AiAssistantDrawer({
  open,
  serverLabel,
  activePoll,
  results,
  participants,
  state,
  onStateChange,
  onApplyPollDraft,
  onClose,
}: AiAssistantDrawerProps) {
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  if (!open) return null;

  const handleRun = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    onStateChange((prev) => ({
      ...prev,
      outputText: '',
      parsedDraft: null,
      statusMessage: null,
    }));

    try {
      const outcome = await runSchedulingAssistantStream({
        mode: state.mode,
        prompt: state.prompt,
        context: {
          serverLabel,
          activePoll,
          results,
          participants,
        },
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          onStateChange((prev) => ({ ...prev, outputText: accumulated }));
        },
      });

      if (outcome.status === 'completed') {
        onStateChange((prev) => ({
          ...prev,
          outputText: outcome.text,
          parsedDraft: outcome.parsedDraft ?? null,
          statusMessage: null,
        }));
      } else if (outcome.status === 'connection-required') {
        onStateChange((prev) => ({
          ...prev,
          statusMessage:
            'Connect Nimi and select a text generation model for the AI Scheduling Assistant slot in Nimi Center.',
        }));
      } else if (outcome.status === 'cancelled') {
        onStateChange((prev) => ({
          ...prev,
          statusMessage: 'Generation cancelled.',
        }));
      } else {
        onStateChange((prev) => ({
          ...prev,
          statusMessage: outcome.message,
        }));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  };

  const handleCopyMarked = async () => {
    if (!state.outputText.trim()) return;
    const marked = `[AI-generated scheduling summary via Rallly Companion]\n\n${state.outputText.trim()}`;
    await navigator.clipboard?.writeText(marked).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <aside
      aria-label="AI Scheduling Assistant"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">AI Scheduling Assistant</h2>
            <p className="text-xs text-slate-500">Powered by Nimi Runtime (scheduler slot)</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Assistant"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
          AI outputs are generated on demand from your live Rallly server poll data. Review every
          suggestion before scheduling or publishing.
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => onStateChange((prev) => ({ ...prev, mode: 'consensus-brief' }))}
            className={`rounded-lg py-1.5 text-xs font-medium ${
              state.mode === 'consensus-brief'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600'
            }`}
          >
            Consensus Summary
          </button>
          <button
            type="button"
            onClick={() => onStateChange((prev) => ({ ...prev, mode: 'poll-draft' }))}
            className={`rounded-lg py-1.5 text-xs font-medium ${
              state.mode === 'poll-draft' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Draft New Poll
          </button>
        </div>

        <div>
          <label htmlFor="ai-scheduler-prompt" className="block text-xs font-medium text-slate-700">
            {state.mode === 'consensus-brief'
              ? 'Question about active poll votes'
              : 'Describe the meeting poll to draft'}
          </label>
          <textarea
            id="ai-scheduler-prompt"
            rows={3}
            value={state.prompt}
            onChange={(e) => onStateChange((prev) => ({ ...prev, prompt: e.target.value }))}
            placeholder={
              state.mode === 'consensus-brief'
                ? 'Summarize the top option, conflicts, and draft a confirmation note.'
                : 'Draft a 45-minute design review next Tue/Wed afternoon in America/New_York.'
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={running || (state.mode === 'consensus-brief' && !activePoll)}
            onClick={() => void handleRun()}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {running ? 'Generating...' : 'Run Assistant'}
          </button>
          {running ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          ) : null}
        </div>

        {state.statusMessage ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            {state.statusMessage}
          </div>
        ) : null}

        {state.outputText ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                AI-generated draft
              </span>
              <button
                type="button"
                onClick={() => void handleCopyMarked()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-700"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copied' : 'Copy with AI notice'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-sm text-slate-800">
              {state.outputText}
            </pre>
            {state.parsedDraft ? (
              <button
                type="button"
                onClick={() => onApplyPollDraft(state.parsedDraft!)}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                Review Draft in Create Poll Modal
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

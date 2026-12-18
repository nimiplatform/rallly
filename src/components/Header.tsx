import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Poll } from '@/types/poll';
import { RalllyLogoMark } from './VoteIcon';

interface HeaderProps {
  readonly polls: readonly Poll[];
  readonly activePoll: Poll;
  readonly onSelectPoll: (pollId: string) => void;
  readonly onDeletePoll: (pollId: string) => void;
  readonly onOpenNewPoll: () => void;
  readonly onOpenShare: () => void;
  readonly onOpenAiDrawer: () => void;
}

export function Header({
  polls,
  activePoll,
  onSelectPoll,
  onDeletePoll,
  onOpenNewPoll,
  onOpenShare,
  onOpenAiDrawer,
}: HeaderProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [switcherOpen]);

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Breadcrumb + Poll Switcher */}
        <div className="flex min-w-0 items-center gap-2" ref={menuRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((prev) => !prev)}
              data-testid="rallly-polls-switcher"
              className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950"
              aria-expanded={switcherOpen}
              aria-haspopup="listbox"
            >
              <RalllyLogoMark className="h-5 w-5 shrink-0" />
              <span>Polls</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                {polls.length}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {switcherOpen ? (
              <div
                role="listbox"
                aria-label="Local polls"
                className="absolute left-0 top-full z-30 mt-1.5 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
              >
                <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Your Polls
                </div>
                <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {polls.map((poll) => {
                    const isActive = poll.id === activePoll.id;
                    return (
                      <li
                        key={poll.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                          isActive ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPoll(poll.id);
                            setSwitcherOpen(false);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-slate-900">
                              {poll.title}
                            </span>
                            {isActive ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                            <span>{poll.options.length} slots</span>
                            <span>·</span>
                            <span>{poll.participants.length} participants</span>
                            {poll.status === 'finalized' ? (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                                Finalized
                              </span>
                            ) : null}
                          </div>
                        </button>
                        {polls.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => onDeletePoll(poll.id)}
                            aria-label={`Delete ${poll.title}`}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                <div className="border-t border-slate-100 bg-slate-50/70 p-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onOpenNewPoll();
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create New Poll
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
          <span className="truncate text-sm font-semibold text-slate-900">{activePoll.title}</span>
          {activePoll.status === 'finalized' ? (
            <span className="hidden shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200/80 sm:inline-flex">
              Finalized
            </span>
          ) : null}
        </div>

        {/* Actions (Zero Nimi status badges or connection chrome) */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenAiDrawer}
            data-testid="nimi-rallly-ai-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-sm font-medium text-indigo-700 transition-colors hover:border-indigo-300 hover:bg-indigo-100/80"
          >
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <span className="hidden sm:inline">AI Assistant</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewPoll}
            data-testid="rallly-new-poll-btn"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New Poll</span>
          </button>

          <button
            type="button"
            onClick={onOpenShare}
            data-testid="rallly-share-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            <Share2 className="h-4 w-4" />
            <span>Export</span>
          </button>
        </div>
      </div>
    </header>
  );
}

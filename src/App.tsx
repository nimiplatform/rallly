import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
  X as XIcon,
} from 'lucide-react';
import { downloadRalllyIcs } from '@/core/ics';
import {
  createPoll,
  createPollInvite,
  deletePoll,
  formatPollOptionLabel,
  getPoll,
  getPollInvites,
  getPollParticipants,
  getPollResults,
  getVoteCount,
  listPolls,
  resolveParticipantVoteForOption,
  schedulePoll,
} from '@/core/rallly-api';
import type {
  CreateRalllyPollInput,
  RalllyConnectionInfo,
  RalllyParticipant,
  RalllyPoll,
  RalllyPollInvite,
  RalllyPollResults,
  RalllyPollStatus,
  RalllyReconnectHint,
} from '@/core/rallly-types';
import { attachPassiveNimiLifecycle } from '@/nimi/runtime';
import { AiAssistantDrawer, type AiAssistantViewState } from './components/AiAssistantDrawer';
import { ConfirmActionModal, type PendingConfirmAction } from './components/ConfirmActionModal';
import { ConnectScreen } from './components/ConnectScreen';
import { CreatePollModal } from './components/CreatePollModal';

const INITIAL_AI_STATE: AiAssistantViewState = {
  mode: 'consensus-brief',
  prompt: '',
  outputText: '',
  parsedDraft: null,
  statusMessage: null,
};

const STATUS_BADGE: Record<RalllyPollStatus, string> = {
  open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  scheduled: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  closed: 'bg-slate-100 text-slate-700 border-slate-200',
  canceled: 'bg-rose-50 text-rose-700 border-rose-200',
};

export function App() {
  const host = typeof window !== 'undefined' ? window.ralllyNimiHost : undefined;

  const [booting, setBooting] = useState(true);
  const [connection, setConnection] = useState<RalllyConnectionInfo | null>(null);
  const [reconnectHint, setReconnectHint] = useState<RalllyReconnectHint | null>(null);

  const [statusFilter, setStatusFilter] = useState<RalllyPollStatus | 'all'>('all');
  const [polls, setPolls] = useState<readonly RalllyPoll[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedPollId, setSelectedPollId] = useState<string | null>(null);
  const [activePoll, setActivePoll] = useState<RalllyPoll | null>(null);
  const [results, setResults] = useState<RalllyPollResults | null>(null);
  const [participants, setParticipants] = useState<readonly RalllyParticipant[]>([]);
  const [invites, setInvites] = useState<readonly RalllyPollInvite[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState<CreateRalllyPollInput | null>(null);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingConfirmAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiState, setAiState] = useState<AiAssistantViewState>(INITIAL_AI_STATE);
  const [toast, setToast] = useState<string | null>(null);

  const detailRequestIdRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Hard-cut App Shell 0.28.0 lifecycle observer:
  // - Never triggers login on startup.
  // - Preserves connected Rallly workspace & drafts across same-view transient disconnects.
  // - Clears AI assistant outputs/drafts on true sign-out, revocation, or account switch.
  useEffect(() => {
    return attachPassiveNimiLifecycle({
      onAccountSessionCleared: () => {
        setAiState(INITIAL_AI_STATE);
      },
    });
  }, []);

  // Load saved Electron connection profile on boot (honest disconnected state if absent).
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      if (!host) {
        setBooting(false);
        return;
      }
      try {
        const [conn, hint] = await Promise.all([
          host.getConnection(),
          host.getReconnectHint(),
        ]);
        if (cancelled) return;
        setConnection(conn);
        setReconnectHint(hint);
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, [host]);

  const fetchPollList = useCallback(
    async (conn: RalllyConnectionInfo, filter: RalllyPollStatus | 'all', cursor?: string) => {
      setLoadingList(true);
      setListError(null);
      try {
        const page = await listPolls(conn, {
          ...(filter !== 'all' ? { status: filter } : {}),
          ...(cursor ? { cursor } : {}),
          limit: 20,
        });
        setPolls((prev) => (cursor ? [...prev, ...page.data] : page.data));
        setNextCursor(page.nextCursor);
        setSelectedPollId((prev) => {
          if (cursor && prev) return prev;
          if (prev && page.data.some((p) => p.id === prev)) return prev;
          return page.data[0]?.id ?? null;
        });
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Failed to load polls from Rallly.');
      } finally {
        setLoadingList(false);
      }
    },
    [],
  );

  const fetchPollDetail = useCallback(async (conn: RalllyConnectionInfo, pollId: string) => {
    const reqId = ++detailRequestIdRef.current;
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const [poll, pollResults, pollParticipants, pollInvites] = await Promise.all([
        getPoll(conn, pollId),
        getPollResults(conn, pollId),
        getPollParticipants(conn, pollId),
        getPollInvites(conn, pollId).catch(() => [] as readonly RalllyPollInvite[]),
      ]);
      if (detailRequestIdRef.current !== reqId) return;
      setActivePoll(poll);
      setResults(pollResults);
      setParticipants(pollParticipants);
      setInvites(pollInvites);
    } catch (err) {
      if (detailRequestIdRef.current !== reqId) return;
      setDetailError(err instanceof Error ? err.message : 'Failed to load poll details.');
    } finally {
      if (detailRequestIdRef.current === reqId) {
        setLoadingDetail(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!connection) {
      setPolls([]);
      setNextCursor(null);
      setSelectedPollId(null);
      setActivePoll(null);
      setResults(null);
      setParticipants([]);
      setInvites([]);
      return;
    }
    void fetchPollList(connection, statusFilter);
  }, [connection, statusFilter, fetchPollList]);

  useEffect(() => {
    if (!connection || !selectedPollId) {
      setActivePoll(null);
      setResults(null);
      setParticipants([]);
      setInvites([]);
      return;
    }
    void fetchPollDetail(connection, selectedPollId);
  }, [connection, selectedPollId, fetchPollDetail]);

  const handleDisconnect = async () => {
    if (!host) return;
    await host.disconnect();
    setConnection(null);
    setReconnectHint(null);
    setAiOpen(false);
    setAiState(INITIAL_AI_STATE);
  };

  const handleCreatePoll = async (input: CreateRalllyPollInput) => {
    if (!connection) return;
    setCreatingPoll(true);
    setCreateError(null);
    try {
      const created = await createPoll(connection, input);
      setCreateOpen(false);
      setCreateDraft(null);
      setPolls((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setSelectedPollId(created.id);
      showToast(`Created live poll "${created.title}"`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create poll.');
    } finally {
      setCreatingPoll(false);
    }
  };

  const handleConfirmSchedule = async (payload: {
    optionId: string;
    notify: 'none' | 'all' | 'selected';
    notifyParticipantIds: readonly string[];
  }) => {
    if (!connection || !pendingAction || pendingAction.kind !== 'schedule') return;
    setActionBusy(true);
    setActionError(null);
    try {
      await schedulePoll(
        connection,
        pendingAction.pollId,
        payload.notify === 'selected'
          ? {
              optionId: payload.optionId,
              notify: 'selected',
              notifyParticipantIds: payload.notifyParticipantIds,
            }
          : {
              optionId: payload.optionId,
              notify: payload.notify,
            },
      );
      const targetId = pendingAction.pollId;
      setPendingAction(null);
      showToast('Poll scheduled on Rallly server.');
      await Promise.all([
        fetchPollList(connection, statusFilter),
        fetchPollDetail(connection, targetId),
      ]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to schedule poll.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDelete = async (pollId: string) => {
    if (!connection) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await deletePoll(connection, pollId);
      setPendingAction(null);
      showToast('Poll deleted from Rallly server.');
      setSelectedPollId((prev) => (prev === pollId ? null : prev));
      await fetchPollList(connection, statusFilter);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete poll.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!connection || !activePoll || !inviteEmail.trim()) return;
    setSendingInvite(true);
    try {
      const created = await createPollInvite(connection, activePoll.id, {
        email: inviteEmail.trim(),
        name: inviteName.trim() || undefined,
      });
      setInvites((prev) => [created, ...prev]);
      setInviteEmail('');
      setInviteName('');
      showToast(`Sent invite to ${created.email}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send invite.');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    showToast(`Copied ${label}`);
  };

  const topOption = useMemo(() => {
    if (!results) return activePoll?.options[0] ?? null;
    return results.options.find((o) => o.isTopChoice) ?? results.options[0] ?? null;
  }, [results, activePoll]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f7fb] text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        Loading Rallly Companion...
      </div>
    );
  }

  if (!connection) {
    return (
      <ConnectScreen
        host={host}
        reconnectHint={reconnectHint}
        onConnected={(conn) => {
          setConnection(conn);
          setReconnectHint(null);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f6f7fb] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-slate-900">Rallly Companion</h1>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  {connection.serverLabel}
                </span>
                {connection.sessionOnly ? (
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    Session-only key
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-500">
                Live OpenAPI v1 ({connection.apiPrefix}) &middot; {polls.length} loaded poll(s)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateDraft(null);
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              New Poll
            </button>
            <button
              type="button"
              onClick={() => {
                void fetchPollList(connection, statusFilter);
                if (selectedPollId) void fetchPollDetail(connection, selectedPollId);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loadingList || loadingDetail ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
            >
              <Sparkles className="h-4 w-4" />
              AI Assistant
            </button>
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" />
              Disconnect
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-5 px-4 py-6 sm:px-6 lg:grid-cols-12">
        <aside className="space-y-3 lg:col-span-4">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'open', 'scheduled', 'closed', 'canceled'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                  statusFilter === status
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {listError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {listError}
            </div>
          ) : null}

          <div className="space-y-2">
            {polls.map((poll) => {
              const selected = poll.id === selectedPollId;
              return (
                <button
                  key={poll.id}
                  type="button"
                  onClick={() => setSelectedPollId(poll.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-indigo-500 bg-white ring-2 ring-indigo-500/15'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium text-slate-900 line-clamp-1">{poll.title}</span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${STATUS_BADGE[poll.status]}`}
                    >
                      {poll.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-500">
                    <span>{poll.options.length} options</span>
                    <span>&middot;</span>
                    <span>{poll.participantCount} participant(s)</span>
                    <span>&middot;</span>
                    <span className="capitalize">{poll.kind}</span>
                  </div>
                </button>
              );
            })}

            {!loadingList && polls.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No polls found for this filter on {connection.serverLabel}. Create a poll to get a
                real shareable voting link.
              </div>
            ) : null}

            {nextCursor ? (
              <button
                type="button"
                disabled={loadingList}
                onClick={() => void fetchPollList(connection, statusFilter, nextCursor)}
                className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {loadingList ? 'Loading...' : 'Load More Polls'}
              </button>
            ) : null}
          </div>
        </aside>

        <main className="space-y-5 lg:col-span-8">
          {detailError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {detailError}
            </div>
          ) : null}

          {!activePoll ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              {loadingDetail ? 'Loading poll details...' : 'Select a poll on the left or create a new poll.'}
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-slate-900">{activePoll.title}</h2>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_BADGE[activePoll.status]}`}
                      >
                        {activePoll.status}
                      </span>
                    </div>
                    {activePoll.description ? (
                      <p className="text-sm text-slate-600">{activePoll.description}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-500">
                      {activePoll.location ? <span>Location: {activePoll.location}</span> : null}
                      {activePoll.organizer ? (
                        <span>Organizer: {activePoll.organizer.name}</span>
                      ) : null}
                      <span>Participants: {activePoll.participantCount}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {topOption ? (
                      <button
                        type="button"
                        onClick={() => downloadRalllyIcs(activePoll, topOption)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export .ics
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          kind: 'delete',
                          pollId: activePoll.id,
                          pollTitle: activePoll.title,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Poll
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Public Voting Link
                    </p>
                    <p className="truncate font-mono text-xs text-slate-800">
                      {activePoll.inviteUrl}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(activePoll.inviteUrl, 'invite link')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </button>
                    {host ? (
                      <button
                        type="button"
                        onClick={() => void host.openExternal(activePoll.inviteUrl)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open in Browser
                      </button>
                    ) : null}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Options &amp; Live Vote Consensus
                  </h3>
                  <span className="text-xs text-slate-500">
                    {results ? `${results.options.length} option(s)` : `${activePoll.options.length} option(s)`}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {(results?.options ?? []).map((opt) => {
                    const label = formatPollOptionLabel(activePoll, opt);
                    const yesCount = getVoteCount(opt, 'yes');
                    const maybeCount = getVoteCount(opt, 'ifNeedBe');
                    const noCount = getVoteCount(opt, 'no');
                    return (
                      <div
                        key={opt.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                          opt.isTopChoice
                            ? 'border-indigo-300 bg-indigo-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-900">
                              {label.primary}
                            </span>
                            {opt.isTopChoice ? (
                              <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Top Choice
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-slate-500">{label.secondary}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700">
                              <Check className="h-3.5 w-3.5" /> {yesCount}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 font-medium text-amber-700">
                              <HelpCircle className="h-3.5 w-3.5" /> {maybeCount}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-600">
                              <XIcon className="h-3.5 w-3.5" /> {noCount}
                            </span>
                          </div>

                          {activePoll.status === 'open' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setPendingAction({
                                  kind: 'schedule',
                                  pollId: activePoll.id,
                                  pollTitle: activePoll.title,
                                  optionId: opt.id,
                                  optionLabel: label.primary,
                                  participants,
                                });
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                            >
                              <CalendarCheck2 className="h-3.5 w-3.5" />
                              Schedule
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <Users className="h-4 w-4 text-slate-500" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Participant Responses ({participants.length})
                  </h3>
                </div>

                {participants.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No participants have voted yet. Share the public voting link above and click{' '}
                    <strong>Refresh</strong> after votes arrive.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Participant</th>
                          {activePoll.options.map((opt) => (
                            <th key={opt.id} className="px-2 py-2 font-medium">
                              {formatPollOptionLabel(activePoll, opt).primary}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {participants.map((participant) => (
                          <tr key={participant.id}>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-slate-900">{participant.name}</div>
                              {participant.email ? (
                                <div className="text-[11px] text-slate-500">{participant.email}</div>
                              ) : null}
                            </td>
                            {activePoll.options.map((opt) => {
                              const vote = resolveParticipantVoteForOption(activePoll, participant, opt);
                              return (
                                <td key={opt.id} className="px-2 py-2.5">
                                  {vote === 'yes' ? (
                                    <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                                      Yes
                                    </span>
                                  ) : vote === 'ifNeedBe' ? (
                                    <span className="inline-flex rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                                      If need be
                                    </span>
                                  ) : (
                                    <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-slate-500">
                                      No
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <Mail className="h-4 w-4 text-slate-500" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Direct Invites ({invites.length})
                  </h3>
                </div>

                {activePoll.status === 'open' ? (
                  <form onSubmit={handleSendInvite} className="mb-4 flex flex-wrap gap-2">
                    <input
                      type="email"
                      required
                      placeholder="teammate@example.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Name (optional)"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      className="w-44 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sendingInvite}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {sendingInvite ? 'Inviting...' : 'Send Invite'}
                    </button>
                  </form>
                ) : null}

                {invites.length === 0 ? (
                  <p className="text-xs text-slate-500">No personal email invites sent yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {invites.map((inv) => (
                      <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div>
                          <span className="font-medium text-slate-900">
                            {inv.name ? `${inv.name} (${inv.email})` : inv.email}
                          </span>
                          <span className="ml-2 text-slate-500">
                            {inv.participantId ? 'Responded' : inv.openedAt ? 'Opened' : 'Pending'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(inv.inviteUrl, 'personal invite link')}
                          className="inline-flex items-center gap-1 text-indigo-700 hover:underline"
                        >
                          <Copy className="h-3 w-3" />
                          Copy Personal Link
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      {createOpen ? (
        <CreatePollModal
          initialDraft={createDraft}
          submitting={creatingPoll}
          error={createError}
          onClose={() => {
            setCreateOpen(false);
            setCreateDraft(null);
            setCreateError(null);
          }}
          onConfirmCreate={handleCreatePoll}
        />
      ) : null}

      {pendingAction ? (
        <ConfirmActionModal
          action={pendingAction}
          busy={actionBusy}
          error={actionError}
          onCancel={() => {
            setPendingAction(null);
            setActionError(null);
          }}
          onConfirmSchedule={handleConfirmSchedule}
          onConfirmDelete={handleConfirmDelete}
        />
      ) : null}

      <AiAssistantDrawer
        open={aiOpen}
        serverLabel={connection.serverLabel}
        activePoll={activePoll}
        results={results}
        participants={participants}
        state={aiState}
        onStateChange={setAiState}
        onApplyPollDraft={(draft) => {
          setCreateDraft(draft);
          setCreateError(null);
          setAiOpen(false);
          setCreateOpen(true);
        }}
        onClose={() => setAiOpen(false)}
      />

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-xl border border-slate-800 bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}

export default App;

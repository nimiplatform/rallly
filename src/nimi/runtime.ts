import {
  getNimiShell,
  isNimiConnectionRequiredResult,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiAppSessionSnapshot,
  type NimiRequireRuntimeBlockedResult,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';

export {
  getNimiShell,
  isNimiConnectionRequiredResult,
  NIMI_CONNECTION_REQUIRED_REASON_CODE,
  requireNimiRuntime,
  waitForNimiShell,
};
export type {
  NimiAppScope,
  NimiAppSessionSnapshot,
  NimiRequireRuntimeBlockedResult,
  NimiRequireRuntimeOptions,
  NimiRequireRuntimeResult,
  NimiShellElement,
};

export type RequireRuntimeFn = (
  options?: NimiRequireRuntimeOptions,
) => Promise<NimiRequireRuntimeResult>;

let accountEpoch = 0;

export function getNimiAccountEpoch(): number {
  return accountEpoch;
}

export function resetNimiAccountEpochForTests(): void {
  accountEpoch = 0;
}

const activeCancelHandlers = new Set<() => void>();

export function registerActiveNimiOperation(cancel: () => void): () => void {
  activeCancelHandlers.add(cancel);
  return () => {
    activeCancelHandlers.delete(cancel);
  };
}

export function abortAllActiveNimiOperations(): number {
  const handlers = [...activeCancelHandlers];
  activeCancelHandlers.clear();
  for (const cancel of handlers) {
    try {
      cancel();
    } catch {
      // Best-effort abort during disconnect, revocation, or teardown.
    }
  }
  return handlers.length;
}

export interface PassiveNimiLifecycleCallbacks {
  readonly onAbortInFlightWork?: () => void;
  readonly onTransientDisconnect?: () => void;
  readonly onAccountSessionCleared?: (nextEpoch: number) => void;
  readonly shell?: NimiShellElement | null;
}

/**
 * Hard-cut App Shell 0.28.0 passive lifecycle binding.
 * Uses `snapshot.revoked` (boolean) and `snapshot.view?.viewKey` (string | null)
 * as the sole contract for revocation and account/view identity, guarding
 * async completions with a monotonic `accountEpoch`.
 */
export function attachPassiveNimiLifecycle(
  callbacks: PassiveNimiLifecycleCallbacks = {},
): () => void {
  let disposed = false;
  let boundShell: NimiShellElement | null = null;
  let activeViewKey: string | null = null;

  const clearAccountSession = (nextViewKey: string | null) => {
    accountEpoch += 1;
    activeViewKey = nextViewKey;
    abortAllActiveNimiOperations();
    callbacks.onAbortInFlightWork?.();
    callbacks.onAccountSessionCleared?.(accountEpoch);
  };

  const handleSnapshot = (snapshot: NimiAppSessionSnapshot | null | undefined) => {
    if (!snapshot) {
      return;
    }

    if (snapshot.revoked) {
      clearAccountSession(null);
      return;
    }

    const nextViewKey = snapshot.view?.viewKey ?? null;

    // Account switch across two distinct signed-in views.
    if (activeViewKey !== null && nextViewKey !== null && nextViewKey !== activeViewKey) {
      clearAccountSession(nextViewKey);
      return;
    }

    // Explicit sign-out of a previously active view.
    // Note: snapshot.view === null during startup/checking/unavailable is NEVER treated as revocation.
    if (
      activeViewKey !== null
      && nextViewKey === null
      && snapshot.identity.status === 'signed-out'
    ) {
      clearAccountSession(null);
      return;
    }

    if (nextViewKey !== null) {
      activeViewKey = nextViewKey;
    }

    if (snapshot.runtime.status !== 'connected') {
      abortAllActiveNimiOperations();
      callbacks.onAbortInFlightWork?.();
      callbacks.onTransientDisconnect?.();
    }
  };

  const onStateChange = (event: Event) => {
    const detail = (event as CustomEvent<{ readonly snapshot?: NimiAppSessionSnapshot }>).detail;
    handleSnapshot(detail?.snapshot ?? boundShell?.snapshot);
  };

  const onScopeChange = (event: Event) => {
    const detail = (
      event as CustomEvent<{
        readonly scope?: NimiAppScope | null;
        readonly viewKey?: string | null;
        readonly reason?: string;
      }>
    ).detail;

    if (boundShell?.snapshot) {
      handleSnapshot(boundShell.snapshot);
      return;
    }

    if (!detail) {
      return;
    }

    if (detail.reason === 'revoked' || detail.reason === 'signed-out') {
      clearAccountSession(null);
      return;
    }

    const nextViewKey = detail.viewKey ?? null;
    if (
      detail.reason === 'session-changed'
      || (activeViewKey !== null && nextViewKey !== null && nextViewKey !== activeViewKey)
    ) {
      clearAccountSession(nextViewKey);
      return;
    }

    if (nextViewKey !== null) {
      activeViewKey = nextViewKey;
    }

    if (detail.scope === null) {
      abortAllActiveNimiOperations();
      callbacks.onAbortInFlightWork?.();
      callbacks.onTransientDisconnect?.();
    }
  };

  const onRevoked = () => {
    clearAccountSession(null);
  };

  const bind = (shell: NimiShellElement) => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:state-change', onStateChange);
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:revoked', onRevoked);
    handleSnapshot(shell.snapshot);
  };

  const immediate = callbacks.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 8_000 })
      .then((shell) => bind(shell))
      .catch(() => {
        // Standalone test environment without custom element upgrade.
      });
  }

  return () => {
    disposed = true;
    if (boundShell) {
      boundShell.removeEventListener('nimi:state-change', onStateChange);
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}

import { useState } from 'react';
import { CalendarDays, CheckCircle2, KeyRound, Loader2, Server, ShieldCheck } from 'lucide-react';
import type {
  RalllyConnectionInfo,
  RalllyHostBridge,
  RalllyReconnectHint,
  RalllyTestConnectionResult,
} from '@/core/rallly-types';

interface ConnectScreenProps {
  readonly host: RalllyHostBridge | undefined;
  readonly reconnectHint: RalllyReconnectHint | null;
  readonly onConnected: (conn: RalllyConnectionInfo) => void;
}

export function ConnectScreen({ host, reconnectHint, onConnected }: ConnectScreenProps) {
  const [serverUrl, setServerUrl] = useState(reconnectHint?.serverUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<RalllyTestConnectionResult | null>(null);

  const canSubmit = Boolean(host && serverUrl.trim() && apiKey.trim() && !testing && !connecting);

  const handleTest = async () => {
    if (!host) return;
    setError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const result = await host.testConnection({
        serverUrl: serverUrl.trim(),
        apiKey: apiKey.trim(),
      });
      setTestResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify Rallly server connection.');
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!host || !canSubmit) return;
    setError(null);
    setConnecting(true);
    try {
      const conn = await host.connect({
        serverUrl: serverUrl.trim(),
        apiKey: apiKey.trim(),
      });
      setApiKey('');
      onConnected(conn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to Rallly server.');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f7fb] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <CalendarDays className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Connect to Rallly Server</h1>
            <p className="text-sm text-slate-500">
              Native Nimi Companion for Self-Hosted Rallly &amp; Rallly Cloud Pro (OpenAPI v1)
            </p>
          </div>
        </div>

        {reconnectHint ? (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-medium">Re-enter your Space API key to reconnect</p>
            <p className="mt-1 text-amber-800">
              Previous server <span className="font-mono">{reconnectHint.serverUrl}</span> was saved
              without a readable encrypted key ({reconnectHint.reason}). Enter your Space API key
              below to resume live sync.
            </p>
          </div>
        ) : null}

        {!host ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            Desktop host bridge (<span className="font-mono">ralllyNimiHost</span>) is unavailable.
            Launch Rallly Companion from Nimi Desktop to store API keys securely and proxy API v1
            requests.
          </div>
        ) : null}

        <form onSubmit={handleConnect} className="space-y-4">
          <div>
            <label htmlFor="rallly-server-url" className="block text-sm font-medium text-slate-700">
              Rallly Server URL
            </label>
            <div className="relative mt-1.5">
              <Server className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="rallly-server-url"
                type="url"
                required
                placeholder="https://rallly.example.com or http://127.0.0.1:3000"
                value={serverUrl}
                onChange={(e) => {
                  setServerUrl(e.target.value);
                  setTestResult(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Self-hosted instances serve OpenAPI v1 at <span className="font-mono">/api/v1</span>{' '}
              for free. Rallly Cloud Pro uses <span className="font-mono">https://api.rallly.co</span>.
            </p>
          </div>

          <div>
            <label htmlFor="rallly-api-key" className="block text-sm font-medium text-slate-700">
              Space API Key (Bearer Token)
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="rallly-api-key"
                type="password"
                required
                autoComplete="off"
                placeholder="ral_live_..."
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTestResult(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Create a Space API key in Rallly under <strong>Space Settings &rarr; API Keys</strong>.
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              {error}
            </div>
          ) : null}

          {testResult ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-medium">
                  Verified {testResult.serverLabel} ({testResult.apiPrefix})
                </p>
                <p className="text-xs text-emerald-800">
                  API v1 responded cleanly ({testResult.samplePollCount > 0 ? 'polls available' : 'empty space ready for polls'}).
                </p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleTest}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Test Connection
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Connect to Rallly
            </button>
          </div>
        </form>

        <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <p>
            Your API key is encrypted with Electron <span className="font-mono">safeStorage</span>{' '}
            and injected only inside the scoped main-process proxy. No demo polls or fake votes are
            loaded while disconnected.
          </p>
        </div>
      </div>
    </div>
  );
}

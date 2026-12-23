// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  encodeRalllyProxyBaseUrl,
  handleRalllyProxyRequest,
  INTERNAL_RALLLY_COMPANION_ORIGIN,
  normalizeRalllyServerUrl,
  RALLLY_CONNECTION_ID_HEADER,
  RalllyConnectionStore,
  RalllyServerOriginAllowlist,
  verifyRalllyServerConnection,
  type RalllySecretCipher,
} from '../src-electron/rallly-proxy';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rallly-proxy-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

const mockCipher: RalllySecretCipher = {
  isAvailable: () => true,
  encrypt: (plain) => Buffer.from(`enc:${plain}`, 'utf8').toString('base64'),
  decrypt: (cipher) => {
    const decoded = Buffer.from(cipher, 'base64').toString('utf8');
    if (!decoded.startsWith('enc:')) throw new Error('bad cipher');
    return decoded.slice(4);
  },
};

describe('RalllyConnectionStore & safeStorage protection', () => {
  it('encrypts API key with safeStorage and never writes plaintext to disk', async () => {
    const dir = await makeTempDir();
    const allowlist = new RalllyServerOriginAllowlist(path.join(dir, 'allowlist.json'));
    const store = new RalllyConnectionStore(path.join(dir, 'connection.json'), allowlist, mockCipher);

    const saved = await store.save({
      serverUrl: 'https://rallly.example.com/api/v1',
      apiPrefix: '/api/v1',
      apiKey: 'ral_live_secret_token_999',
    });

    expect(saved.serverUrl).toBe('https://rallly.example.com');
    expect(saved.sessionOnly).toBe(false);
    expect(allowlist.isAllowed('https://rallly.example.com')).toBe(true);

    const diskText = await readFile(path.join(dir, 'connection.json'), 'utf8');
    expect(diskText).not.toContain('ral_live_secret_token_999');
    expect(diskText).toContain('apiKeyEncrypted');

    const reloaded = new RalllyConnectionStore(path.join(dir, 'connection.json'), allowlist, mockCipher);
    const loaded = await reloaded.load();
    expect(loaded?.apiKey).toBe('ral_live_secret_token_999');
    expect(loaded?.apiPrefix).toBe('/api/v1');
  });

  it('keeps API key session-only when OS safeStorage is unavailable and purges legacy plaintext', async () => {
    const dir = await makeTempDir();
    const connPath = path.join(dir, 'connection.json');
    const allowlist = new RalllyServerOriginAllowlist(path.join(dir, 'allowlist.json'));

    await writeFile(
      connPath,
      JSON.stringify({
        serverUrl: 'https://rallly.example.com',
        apiPrefix: '/api/v1',
        apiKey: 'legacy_plaintext_secret',
      }),
      'utf8',
    );

    const store = new RalllyConnectionStore(connPath, allowlist, {
      isAvailable: () => false,
      encrypt: () => '',
      decrypt: () => '',
    });
    const loaded = await store.load();
    expect(loaded).toBeNull();
    expect(store.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');

    const scrubbed = await readFile(connPath, 'utf8');
    expect(scrubbed).not.toContain('legacy_plaintext_secret');

    const sessionSaved = await store.save({
      serverUrl: 'https://rallly.example.com',
      apiPrefix: '/api/v1',
      apiKey: 'ephemeral_key_123',
    });
    expect(sessionSaved.sessionOnly).toBe(true);
    const afterSaveDisk = await readFile(connPath, 'utf8');
    expect(afterSaveDisk).not.toContain('ephemeral_key_123');
  });
});

describe('verifyRalllyServerConnection & handleRalllyProxyRequest', () => {
  it('auto-detects /api/v1 for self-hosted Rallly and surfaces 403 SPACE_NOT_PRO clearly', async () => {
    const selfHostedFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ral_self_hosted');
      expect(url).toBe('https://rallly.local.test/api/v1/polls?limit=1');
      return Response.json({ data: [{ id: 'poll-1' }], nextCursor: null });
    });

    const verified = await verifyRalllyServerConnection({
      serverUrl: 'https://rallly.local.test',
      apiKey: 'ral_self_hosted',
      fetchImpl: selfHostedFetch as unknown as typeof fetch,
    });
    expect(verified.apiPrefix).toBe('/api/v1');
    expect(verified.samplePollCount).toBe(1);

    const cloudNotProFetch = vi.fn(async () =>
      Response.json(
        { error: { code: 'SPACE_NOT_PRO', message: 'Space requires Pro' } },
        { status: 403 },
      ),
    );
    await expect(
      verifyRalllyServerConnection({
        serverUrl: 'https://api.rallly.co',
        apiKey: 'ral_free_space',
        fetchImpl: cloudNotProFetch as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/SPACE_NOT_PRO/u);
  });

  it('rejects metadata hosts, enforces connectionId on mutations, and injects Bearer header in main process', async () => {
    expect(() => normalizeRalllyServerUrl('http://169.254.169.254/latest')).toThrow(/blocked/u);

    const allowlist = new RalllyServerOriginAllowlist(null, ['https://rallly.local.test']);
    const proxyBase = encodeRalllyProxyBaseUrl(
      'https://rallly.local.test',
      INTERNAL_RALLLY_COMPANION_ORIGIN,
    );

    const staleRes = await handleRalllyProxyRequest(
      new Request(`${proxyBase}/api/v1/polls`, {
        method: 'POST',
        headers: {
          origin: INTERNAL_RALLLY_COMPANION_ORIGIN,
          [RALLLY_CONNECTION_ID_HEADER]: 'stale-conn',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ title: 'Test' }),
      }),
      {
        allowlist,
        getActiveConnectionId: () => 'live-conn',
        getActiveAuthHeaders: () => ({ authorization: 'Bearer real_key' }),
        getActiveServerBasePath: () => '/',
        rendererOrigin: INTERNAL_RALLLY_COMPANION_ORIGIN,
      },
    );
    expect(staleRes.status).toBe(409);

    const fetchSpy = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer real_key');
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'set-cookie': 'session=leak',
        },
      });
    });

    const okRes = await handleRalllyProxyRequest(
      new Request(`${proxyBase}/api/v1/polls?limit=20`, {
        method: 'GET',
        headers: {
          origin: INTERNAL_RALLLY_COMPANION_ORIGIN,
          [RALLLY_CONNECTION_ID_HEADER]: 'live-conn',
          authorization: 'Bearer spoofed_by_renderer',
        },
      }),
      {
        allowlist,
        fetchImpl: fetchSpy as unknown as typeof fetch,
        getActiveConnectionId: () => 'live-conn',
        getActiveAuthHeaders: () => ({ authorization: 'Bearer real_key' }),
        getActiveServerBasePath: () => '/',
        rendererOrigin: INTERNAL_RALLLY_COMPANION_ORIGIN,
      },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('set-cookie')).toBeNull();
    expect(okRes.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

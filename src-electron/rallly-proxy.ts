import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const RALLLY_PROXY_PREFIX = '/_rallly_proxy';
export const INTERNAL_RALLLY_COMPANION_ORIGIN = 'https://rallly.invalid';
export const RALLLY_CONNECTION_ID_HEADER = 'x-rallly-connection-id';

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const fileWriteQueues = new Map<string, Promise<void>>();

function canonicalFileQueueKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function enqueueFileOperation<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const key = canonicalFileQueueKey(filePath);
  const previous = fileWriteQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  fileWriteQueues.set(key, tail);
  void tail.finally(() => {
    if (fileWriteQueues.get(key) === tail) {
      fileWriteQueues.delete(key);
    }
  });
  return next;
}

class AsyncSerialQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.catch(() => undefined).then(task);
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  await enqueueFileOperation(filePath, async () => {
    const dir = path.dirname(filePath);
    await mkdir(dir, { mode: 0o700, recursive: true });
    const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
    try {
      await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
      await rename(tempPath, filePath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  });
}

async function removeFileSerialized(filePath: string): Promise<void> {
  await enqueueFileOperation(filePath, async () => {
    await rm(filePath, { force: true });
  });
}

async function readFileSerialized(filePath: string): Promise<string> {
  return enqueueFileOperation(filePath, () => readFile(filePath, 'utf8'));
}

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'rallly.invalid',
  'metadata',
  'metadata.google.internal',
]);

const ALLOWED_METHODS = new Set(['DELETE', 'GET', 'HEAD', 'PATCH', 'POST', 'PUT']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECT_HOPS = 3;

export const CREDENTIAL_REQUEST_HEADERS = [
  'authorization',
  'cookie',
  'x-api-key',
  'proxy-authorization',
] as const;

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

export type RalllyApiPrefix = '/api/v1' | '/v1';

export type RalllyReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface RalllyReconnectHint {
  readonly serverUrl: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly reason: RalllyReconnectReason;
}

export interface RalllySecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export interface RalllyProxyHandlerOptions {
  readonly allowlist: RalllyServerOriginAllowlist;
  readonly fetchImpl?: typeof fetch;
  readonly getActiveAuthHeaders?: (targetOrigin: string) => Record<string, string> | null;
  readonly getActiveConnectionId?: () => string | null;
  readonly getActiveServerBasePath?: (targetOrigin: string) => string | null;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface ParsedRalllyProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
}

export interface RalllyConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly apiKey: string;
  readonly connectedAt: string;
  readonly connectionId: string;
  readonly sessionOnly: boolean;
}

export interface PublicRalllyConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly connectedAt: string;
  readonly connectionId: string;
  readonly sessionOnly: boolean;
}

export interface VerifiedRalllyConnection {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly apiPrefix: RalllyApiPrefix;
  readonly samplePollCount: number;
  readonly hasMorePolls: boolean;
}

export class RalllyProxyValidationError extends Error {
  readonly statusCode: number;
  readonly code?: string;

  constructor(message: string, statusCode = 400, code?: string) {
    super(message);
    this.name = 'RalllyProxyValidationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function validateRalllyApiKey(rawKey: unknown): string {
  if (typeof rawKey !== 'string') {
    throw new RalllyProxyValidationError('Rallly Space API key must be a string.');
  }
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > 1024 || hasControlChars(trimmed)) {
    throw new RalllyProxyValidationError(
      'Rallly Space API key is empty or contains invalid characters.',
    );
  }
  return trimmed;
}

export function validateRalllyExternalUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') {
    throw new RalllyProxyValidationError('External URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new RalllyProxyValidationError('External URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new RalllyProxyValidationError('External URL must be a valid HTTP(S) URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RalllyProxyValidationError('Only http:// and https:// URLs may be opened externally.');
  }
  if (parsed.username || parsed.password) {
    throw new RalllyProxyValidationError('External URL must not contain embedded credentials.');
  }
  return parsed.href;
}

export function toPublicConnectionProfile(
  profile: RalllyConnectionProfile,
): PublicRalllyConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    serverLabel: profile.serverLabel,
    apiPrefix: profile.apiPrefix,
    connectedAt: profile.connectedAt,
    connectionId: profile.connectionId,
    sessionOnly: profile.sessionOnly,
  };
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new RalllyProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new RalllyProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }

  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') {
    return [];
  }

  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];

  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) {
        continue;
      }
      throw new RalllyProxyValidationError('Proxy target path contains empty segments.', 400);
    }

    if (/%2f|%5c/iu.test(rawSegment)) {
      throw new RalllyProxyValidationError(
        'Proxy target path segment contains encoded path separators.',
        400,
      );
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new RalllyProxyValidationError(
        'Proxy target path segment has invalid percent-encoding.',
        400,
      );
    }

    if (decoded.includes('\0') || hasControlChars(decoded)) {
      throw new RalllyProxyValidationError(
        'Proxy target path segment contains control characters.',
        400,
      );
    }

    if (decoded.includes('/') || decoded.includes('\\')) {
      throw new RalllyProxyValidationError(
        'Proxy target path segment contains forbidden path separators.',
        400,
      );
    }

    if (decoded === '.' || decoded === '..') {
      throw new RalllyProxyValidationError(
        'Proxy target path must not contain dot traversal segments.',
        400,
      );
    }

    canonical.push(decoded);
  }

  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) {
    return '/';
  }
  return `/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
}

export class RalllyServerOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: null | string;
  private readonly queue = new AsyncSerialQueue();

  constructor(storageFilePath: null | string = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateRalllyServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  async clear(): Promise<void> {
    return this.queue.run(async () => {
      this.origins.clear();
      await this.persist();
    });
  }

  isAllowed(origin: string): boolean {
    try {
      const canonical = validateRalllyServerOrigin(origin);
      return this.origins.has(canonical);
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    return this.queue.run(async () => {
      if (!this.storageFilePath) {
        return;
      }
      try {
        const raw = await readFileSerialized(this.storageFilePath);
        const parsed = JSON.parse(raw) as { origins?: unknown };
        if (!Array.isArray(parsed?.origins)) {
          this.origins.clear();
          return;
        }
        this.origins.clear();
        for (const item of parsed.origins) {
          if (typeof item !== 'string') {
            continue;
          }
          try {
            this.origins.add(validateRalllyServerOrigin(item));
          } catch {
            // Skip invalid origins.
          }
        }
      } catch {
        this.origins.clear();
      }
    });
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    return this.queue.run(async () => {
      const next = new Set<string>();
      for (const item of rawUrls) {
        if (typeof item !== 'string' || !item.trim()) {
          continue;
        }
        next.add(validateRalllyServerOrigin(item));
      }
      this.origins.clear();
      for (const origin of next) {
        this.origins.add(origin);
      }
      await this.persist();
      return this.list();
    });
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    await writeFileAtomic(
      this.storageFilePath,
      `${JSON.stringify({ origins: this.list() }, null, 2)}\n`,
    );
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverLabel?: unknown;
  readonly apiPrefix?: unknown;
  readonly apiKey?: unknown;
  readonly apiKeyEncrypted?: unknown;
  readonly connectedAt?: unknown;
}

export class RalllyConnectionStore {
  private current: RalllyConnectionProfile | null = null;
  private reconnectHint: RalllyReconnectHint | null = null;
  private readonly storageFilePath: null | string;
  private readonly allowlist: RalllyServerOriginAllowlist;
  private readonly cipher?: RalllySecretCipher;
  private readonly queue = new AsyncSerialQueue();

  constructor(
    storageFilePath: null | string,
    allowlist: RalllyServerOriginAllowlist,
    cipher?: RalllySecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  get(): RalllyConnectionProfile | null {
    return this.current;
  }

  getPublicProfile(): PublicRalllyConnectionProfile | null {
    return this.current ? toPublicConnectionProfile(this.current) : null;
  }

  getReconnectHint(): RalllyReconnectHint | null {
    return this.reconnectHint;
  }

  getActiveConnectionId(): string | null {
    return this.current?.connectionId ?? null;
  }

  getBasePathnameForOrigin(targetOrigin: string): string | null {
    if (!this.current) {
      return null;
    }
    try {
      const canonical = validateRalllyServerOrigin(targetOrigin);
      if (canonical !== this.current.serverOrigin) {
        return null;
      }
      return new URL(this.current.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(targetOrigin: string): Record<string, string> | null {
    if (!this.current || !this.current.apiKey) {
      return null;
    }
    try {
      const canonical = validateRalllyServerOrigin(targetOrigin);
      if (canonical !== this.current.serverOrigin) {
        return null;
      }
      return {
        authorization: `Bearer ${this.current.apiKey}`,
      };
    } catch {
      return null;
    }
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<RalllyConnectionProfile | null> {
    return this.queue.run(async () => {
      if (!this.storageFilePath) {
        await this.allowlist.syncOrigins(this.current ? [this.current.serverOrigin] : []);
        return this.current;
      }

      let raw: string;
      try {
        raw = await readFileSerialized(this.storageFilePath);
      } catch {
        this.current = null;
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([]);
        return null;
      }

      try {
        const parsed = JSON.parse(raw) as StoredConnectionFilePayload;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new RalllyProxyValidationError('Stored connection profile must be an object.');
        }

        const serverUrl = normalizeRalllyServerUrl(
          typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
        );
        const serverOrigin = new URL(serverUrl).origin;
        const serverLabel =
          typeof parsed.serverLabel === 'string' && parsed.serverLabel.trim()
            ? parsed.serverLabel.trim().slice(0, 160)
            : new URL(serverOrigin).host;
        const apiPrefix: RalllyApiPrefix = parsed.apiPrefix === '/v1' ? '/v1' : '/api/v1';
        const connectedAt =
          typeof parsed.connectedAt === 'string' && parsed.connectedAt.trim()
            ? parsed.connectedAt.trim()
            : new Date().toISOString();

        const hasLegacyPlaintext =
          typeof parsed.apiKey === 'string' && parsed.apiKey.trim().length > 0;
        const hasPlaintextField = 'apiKey' in parsed;
        const hasEncryptedField =
          typeof parsed.apiKeyEncrypted === 'string' && parsed.apiKeyEncrypted.trim().length > 0;

        let decryptedApiKey: string | null = null;
        if (hasEncryptedField && this.cipher?.isAvailable()) {
          try {
            decryptedApiKey = validateRalllyApiKey(
              this.cipher.decrypt((parsed.apiKeyEncrypted as string).trim()),
            );
          } catch {
            decryptedApiKey = null;
          }
        }

        if (decryptedApiKey) {
          if (hasLegacyPlaintext || hasPlaintextField) {
            await this.writeDiskPayload({
              serverUrl,
              serverLabel,
              apiPrefix,
              apiKeyEncrypted: (parsed.apiKeyEncrypted as string).trim(),
              connectedAt,
            });
          }
          this.current = {
            serverUrl,
            serverOrigin,
            serverLabel,
            apiPrefix,
            apiKey: decryptedApiKey,
            connectedAt,
            connectionId: randomUUID(),
            sessionOnly: false,
          };
          this.reconnectHint = null;
          await this.allowlist.syncOrigins([serverOrigin]);
          return this.current;
        }

        this.current = null;
        if (hasLegacyPlaintext || hasPlaintextField) {
          await this.writeDiskPayload({
            serverUrl,
            serverLabel,
            apiPrefix,
            ...(hasEncryptedField
              ? { apiKeyEncrypted: (parsed.apiKeyEncrypted as string).trim() }
              : {}),
            connectedAt,
          });
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            apiPrefix,
            reason: 'legacy-plaintext-purged',
          };
        } else if (hasEncryptedField) {
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            apiPrefix,
            reason: 'encryption-unavailable',
          };
        } else {
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            apiPrefix,
            reason: 'session-only-reconnect',
          };
        }

        await this.allowlist.syncOrigins([]);
        return null;
      } catch {
        if (raw.includes('apiKey')) {
          await removeFileSerialized(this.storageFilePath).catch(() => undefined);
        }
        this.current = null;
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([]);
        return null;
      }
    });
  }

  async save(input: Partial<RalllyConnectionProfile>): Promise<RalllyConnectionProfile> {
    return this.queue.run(async () => {
      const validated = validateConnectionProfileInput(input);

      let encryptedApiKey: string | null = null;
      if (this.cipher?.isAvailable()) {
        try {
          const candidate = this.cipher.encrypt(validated.apiKey);
          if (typeof candidate === 'string' && candidate.trim()) {
            encryptedApiKey = candidate.trim();
          }
        } catch {
          encryptedApiKey = null;
        }
      }
      const sessionOnly = encryptedApiKey === null;

      const next: RalllyConnectionProfile = {
        ...validated,
        connectionId: randomUUID(),
        sessionOnly,
      };

      if (this.storageFilePath) {
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverLabel: next.serverLabel,
          apiPrefix: next.apiPrefix,
          ...(encryptedApiKey ? { apiKeyEncrypted: encryptedApiKey } : {}),
          connectedAt: next.connectedAt,
        });
      }

      this.current = next;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([next.serverOrigin]);
      return next;
    });
  }

  async clear(): Promise<void> {
    return this.queue.run(async () => {
      this.current = null;
      this.reconnectHint = null;
      await this.allowlist.clear();
      if (this.storageFilePath) {
        await removeFileSerialized(this.storageFilePath);
      }
    });
  }
}

export function validateConnectionProfileInput(
  input: Partial<RalllyConnectionProfile> | null | undefined,
): RalllyConnectionProfile {
  if (!input || typeof input !== 'object') {
    throw new RalllyProxyValidationError('Connection profile must be an object.');
  }
  const serverUrl = normalizeRalllyServerUrl(String(input.serverUrl ?? ''));
  const serverOrigin = validateRalllyServerOrigin(serverUrl);
  const apiKey = validateRalllyApiKey(input.apiKey);
  const apiPrefix: RalllyApiPrefix = input.apiPrefix === '/v1' ? '/v1' : '/api/v1';
  const serverLabel =
    typeof input.serverLabel === 'string' && input.serverLabel.trim()
      ? input.serverLabel.trim().slice(0, 160)
      : new URL(serverOrigin).host;
  const connectedAt =
    typeof input.connectedAt === 'string' && input.connectedAt.trim()
      ? input.connectedAt.trim()
      : new Date().toISOString();

  return {
    serverUrl,
    serverOrigin,
    serverLabel,
    apiPrefix,
    apiKey,
    connectedAt,
    connectionId:
      typeof input.connectionId === 'string' && input.connectionId.trim()
        ? input.connectionId.trim()
        : randomUUID(),
    sessionOnly: Boolean(input.sessionOnly),
  };
}

export function normalizeRalllyServerUrl(rawUrl: string): string {
  const origin = validateRalllyServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new RalllyProxyValidationError(
      'Rallly server URL must not contain query parameters or hash fragments.',
    );
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  let trimmedSegments = canonicalSegments;
  if (
    trimmedSegments.length >= 2
    && trimmedSegments[trimmedSegments.length - 2]?.toLowerCase() === 'api'
    && trimmedSegments[trimmedSegments.length - 1]?.toLowerCase() === 'v1'
  ) {
    trimmedSegments = trimmedSegments.slice(0, -2);
  } else if (
    trimmedSegments.length >= 1
    && trimmedSegments[trimmedSegments.length - 1]?.toLowerCase() === 'v1'
  ) {
    trimmedSegments = trimmedSegments.slice(0, -1);
  }
  const subpath = trimmedSegments.length > 0 ? buildCanonicalPathname(trimmedSegments) : '';
  return `${origin}${subpath}`;
}

export function encodeRalllyProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${RALLLY_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) {
    return trimmed.replace(/\/+$/u, '');
  }

  const normalizedServer = normalizeRalllyServerUrl(trimmed);
  const parsed = new URL(normalizedServer);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':')
    ? encodeURIComponent(parsed.host)
    : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;

  return `${normalizedProxyOrigin}${RALLLY_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

export async function handleRalllyProxyRequest(
  request: Request,
  options: RalllyProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');

  if (
    secFetchSite === 'cross-site'
    || (requestOrigin !== null && requestOrigin !== options.rendererOrigin)
  ) {
    return Response.json(
      { error: { code: 'FORBIDDEN', message: 'Cross-origin access to Rallly proxy is forbidden.' } },
      { status: 403 },
    );
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json(
      { error: { code: 'METHOD_NOT_ALLOWED', message: `Unsupported HTTP method: ${method}` } },
      { status: 405 },
    );
  }

  let parsedTarget: ParsedRalllyProxyTarget;
  try {
    parsedTarget = parseRalllyProxyRequestUrl(new URL(request.url));
  } catch (error) {
    const status = error instanceof RalllyProxyValidationError ? error.statusCode : 400;
    const message = error instanceof Error ? error.message : 'Invalid Rallly proxy URL.';
    return Response.json({ error: { code: 'INVALID_PROXY_URL', message } }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json(
      {
        error: {
          code: 'ORIGIN_NOT_ALLOWED',
          message: 'Target Rallly server origin is not authorized in Rallly Companion.',
        },
      },
      { status: 403 },
    );
  }

  const isMutatingMethod = method !== 'GET' && method !== 'HEAD';
  const expectedConnectionId = request.headers.get(RALLLY_CONNECTION_ID_HEADER);
  if (options.getActiveConnectionId && (isMutatingMethod || expectedConnectionId !== null)) {
    const activeConnectionId = options.getActiveConnectionId();
    if (
      !activeConnectionId
      || !expectedConnectionId
      || expectedConnectionId !== activeConnectionId
    ) {
      return Response.json(
        {
          error: {
            code: 'CONNECTION_CHANGED',
            message: 'Rallly server connection changed or was disconnected. Refresh before retrying.',
          },
        },
        { status: 409 },
      );
    }
  }

  const activeHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!activeHeaders) {
    return Response.json(
      {
        error: {
          code: 'NOT_CONNECTED',
          message:
            'No active Rallly Space API key is available for this origin. Connect to your Rallly server first.',
        },
      },
      { status: 401 },
    );
  }

  const configuredBasePathname = options.getActiveServerBasePath
    ? options.getActiveServerBasePath(parsedTarget.targetOrigin)
    : '/';
  if (configuredBasePathname === null) {
    return Response.json(
      {
        error: {
          code: 'ORIGIN_MISMATCH',
          message: 'Target Rallly server origin does not match the active server configuration.',
        },
      },
      { status: 403 },
    );
  }
  const baseSegments = parseCanonicalPathSegments(configuredBasePathname);
  const matchesBasePath =
    parsedTarget.canonicalPathSegments.length >= baseSegments.length
    && baseSegments.every((seg, idx) => parsedTarget.canonicalPathSegments[idx] === seg);
  if (!matchesBasePath) {
    return Response.json(
      {
        error: {
          code: 'PATH_OUT_OF_SCOPE',
          message: 'Target request path is outside the configured Rallly server base path.',
        },
      },
      { status: 403 },
    );
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) {
      forwardedHeaders.set(headerName, value);
    }
  }

  let injectedCredentialHeader = false;
  for (const [key, value] of Object.entries(activeHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      if (key.toLowerCase() === 'authorization') {
        injectedCredentialHeader = true;
      }
    }
  }
  if (!injectedCredentialHeader) {
    return Response.json(
      {
        error: {
          code: 'NOT_CONNECTED',
          message: 'Active Rallly Space API key is missing. Reconnect to your Rallly server.',
        },
      },
      { status: 401 },
    );
  }

  const signals: AbortSignal[] = [request.signal];
  if (options.signal) {
    signals.push(options.signal);
  }
  if (options.timeoutMs && options.timeoutMs > 0) {
    signals.push(AbortSignal.timeout(options.timeoutMs));
  }
  const combinedSignal = signals.length === 1 ? signals[0] : AbortSignal.any(signals);

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bufferedBody = hasBody && request.body ? await request.arrayBuffer() : undefined;

  let currentUrl = parsedTarget.targetUrl;
  let currentMethod = method;
  let currentBody = bufferedBody;
  let upstream: Response | undefined;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      upstream = await fetchImpl(currentUrl, {
        headers: forwardedHeaders,
        method: currentMethod,
        ...(currentBody !== undefined && currentMethod !== 'GET' && currentMethod !== 'HEAD'
          ? { body: currentBody }
          : {}),
        redirect: 'manual',
        signal: combinedSignal,
      });

      if (!REDIRECT_STATUSES.has(upstream.status)) {
        break;
      }

      const locationHeader = upstream.headers.get('location');
      void upstream.body?.cancel().catch(() => undefined);

      if (!locationHeader || hop === MAX_REDIRECT_HOPS) {
        return Response.json(
          {
            error: {
              code: 'BAD_REDIRECT',
              message: 'Upstream Rallly server returned an invalid or excessive redirect.',
            },
          },
          { status: 502 },
        );
      }

      let nextUrl: URL;
      let canonicalNextSegments: readonly string[];
      try {
        if (hasControlChars(locationHeader)) {
          throw new RalllyProxyValidationError('Upstream redirect target contains control characters.', 403);
        }
        nextUrl = new URL(locationHeader, currentUrl);
        if (nextUrl.username || nextUrl.password) {
          throw new RalllyProxyValidationError('Upstream redirect target must not embed credentials.', 403);
        }
        validateRalllyServerOrigin(nextUrl.href);
        canonicalNextSegments = parseCanonicalPathSegments(nextUrl.pathname);
        nextUrl.pathname = buildCanonicalPathname(canonicalNextSegments);
      } catch (error) {
        const status = error instanceof RalllyProxyValidationError ? error.statusCode : 403;
        return Response.json(
          { error: { code: 'REDIRECT_BLOCKED', message: 'Upstream redirect target was blocked.' } },
          { status },
        );
      }

      if (!options.allowlist.isAllowed(nextUrl.origin)) {
        return Response.json(
          {
            error: {
              code: 'REDIRECT_BLOCKED',
              message: 'Upstream redirect to an unconfigured server origin is forbidden.',
            },
          },
          { status: 403 },
        );
      }

      if (nextUrl.origin !== currentUrl.origin) {
        if (currentBody !== undefined || (currentMethod !== 'GET' && currentMethod !== 'HEAD')) {
          return Response.json(
            {
              error: {
                code: 'REDIRECT_BLOCKED',
                message: 'Upstream cross-origin redirect with request body is forbidden.',
              },
            },
            { status: 403 },
          );
        }
        for (const headerName of CREDENTIAL_REQUEST_HEADERS) {
          forwardedHeaders.delete(headerName);
        }
      }

      if (
        upstream.status === 303
        || ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        forwardedHeaders.delete('content-type');
      }

      currentUrl = nextUrl;
    }
  } catch (error) {
    if (combinedSignal?.aborted) {
      return new Response(null, { status: 499 });
    }
    return Response.json(
      {
        error: {
          code: 'UPSTREAM_UNREACHABLE',
          message:
            error instanceof Error
              ? `Unable to reach Rallly server: ${error.message}`
              : 'Unable to reach Rallly server.',
        },
      },
      { status: 502 },
    );
  }

  if (!upstream) {
    return Response.json(
      { error: { code: 'UPSTREAM_EMPTY', message: 'No response from Rallly server.' } },
      { status: 502 },
    );
  }

  const hadContentEncoding = upstream.headers.has('content-encoding');
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_RESPONSE_HEADERS.has(lower) || lower.startsWith('access-control-')) {
      return;
    }
    if (hadContentEncoding && (lower === 'content-encoding' || lower === 'content-length')) {
      return;
    }
    responseHeaders.set(key, value);
  });

  responseHeaders.set('x-content-type-options', 'nosniff');
  responseHeaders.set('content-security-policy', "sandbox; default-src 'none'");

  const statusWithoutBody =
    upstream.status === 204 || upstream.status === 205 || upstream.status === 304;

  return new Response(statusWithoutBody ? null : upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
  });
}

function candidateApiPrefixes(serverUrl: string): readonly RalllyApiPrefix[] {
  const parsed = new URL(serverUrl);
  const host = parsed.hostname.toLowerCase();
  const pathLower = parsed.pathname.replace(/\/+$/u, '').toLowerCase();
  if (host === 'api.rallly.co' || pathLower.endsWith('/api')) {
    return ['/v1', '/api/v1'];
  }
  return ['/api/v1', '/v1'];
}

export async function verifyRalllyServerConnection(options: {
  readonly serverUrl: string;
  readonly apiKey: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<VerifiedRalllyConnection> {
  const serverUrl = normalizeRalllyServerUrl(options.serverUrl);
  const serverOrigin = new URL(serverUrl).origin;
  const apiKey = validateRalllyApiKey(options.apiKey);
  const serverBasePathname = new URL(serverUrl).pathname;

  const allowlist = new RalllyServerOriginAllowlist(null, [serverOrigin]);
  const proxyBase = encodeRalllyProxyBaseUrl(serverUrl, INTERNAL_RALLLY_COMPANION_ORIGIN);
  const prefixes = candidateApiPrefixes(serverUrl);

  let lastError: RalllyProxyValidationError | null = null;

  for (let i = 0; i < prefixes.length; i += 1) {
    const apiPrefix = prefixes[i]!;
    const response = await handleRalllyProxyRequest(
      new Request(`${proxyBase}${apiPrefix}/polls?limit=1`, {
        headers: {
          accept: 'application/json',
          origin: INTERNAL_RALLLY_COMPANION_ORIGIN,
        },
        method: 'GET',
      }),
      {
        allowlist,
        fetchImpl: options.fetchImpl,
        getActiveAuthHeaders: (origin) =>
          origin === serverOrigin ? { authorization: `Bearer ${apiKey}` } : null,
        getActiveServerBasePath: (origin) =>
          origin === serverOrigin ? serverBasePathname : null,
        rendererOrigin: INTERNAL_RALLLY_COMPANION_ORIGIN,
        timeoutMs: options.timeoutMs ?? 15_000,
      },
    );

    if (response.status === 404 && i < prefixes.length - 1) {
      await response.body?.cancel().catch(() => undefined);
      continue;
    }

    if (!response.ok) {
      const apiErr = await readRalllyApiError(response);
      if (apiErr.code === 'SPACE_NOT_PRO') {
        throw new RalllyProxyValidationError(
          'This Rallly Cloud space requires a Pro subscription for API v1 access (403 SPACE_NOT_PRO). Self-hosted Rallly instances include API v1 free of charge.',
          403,
          'SPACE_NOT_PRO',
        );
      }
      if (response.status === 401 || apiErr.code === 'UNAUTHORIZED') {
        throw new RalllyProxyValidationError(
          `Rallly server rejected the Space API key (HTTP 401)${apiErr.message ? `: ${apiErr.message}` : ''}.`,
          401,
          apiErr.code ?? 'UNAUTHORIZED',
        );
      }
      if (response.status === 429 || apiErr.code === 'RATE_LIMIT_EXCEEDED') {
        const retryAfter = response.headers.get('retry-after');
        throw new RalllyProxyValidationError(
          `Rallly API rate limit exceeded${retryAfter ? ` (retry after ${retryAfter}s)` : ''}.`,
          429,
          apiErr.code ?? 'RATE_LIMIT_EXCEEDED',
        );
      }
      lastError = new RalllyProxyValidationError(
        `Rallly verification failed (HTTP ${response.status})${apiErr.message ? `: ${apiErr.message}` : ''}.`,
        response.status,
        apiErr.code,
      );
      throw lastError;
    }

    const body = (await safeReadJson(response)) as {
      data?: unknown;
      nextCursor?: unknown;
    } | null;

    if (!body || !Array.isArray(body.data) || !('nextCursor' in body)) {
      throw new RalllyProxyValidationError(
        `Server at ${serverUrl} did not return a valid Rallly OpenAPI v1 poll list from ${apiPrefix}/polls.`,
        502,
        'INVALID_RALLLY_RESPONSE',
      );
    }

    return {
      serverUrl,
      serverOrigin,
      serverLabel: new URL(serverOrigin).host,
      apiPrefix,
      samplePollCount: body.data.length,
      hasMorePolls: typeof body.nextCursor === 'string' && body.nextCursor.length > 0,
    };
  }

  throw (
    lastError
    ?? new RalllyProxyValidationError(
      `Could not find Rallly OpenAPI v1 endpoints (/api/v1/polls or /v1/polls) at ${serverUrl}.`,
      404,
      'NOT_FOUND',
    )
  );
}

export function isRalllyProxyPathname(pathname: string): boolean {
  return pathname === RALLLY_PROXY_PREFIX || pathname.startsWith(`${RALLLY_PROXY_PREFIX}/`);
}

export function parseRalllyProxyRequestUrl(requestUrl: URL): ParsedRalllyProxyTarget {
  const rawHref = requestUrl.href;
  if (hasControlChars(rawHref)) {
    throw new RalllyProxyValidationError('Proxy request URL contains control characters.');
  }

  const prefixWithSlash = `${RALLLY_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new RalllyProxyValidationError('Invalid Rallly proxy path prefix.');
  }

  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);
  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';

  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    throw new RalllyProxyValidationError('Proxy scheme segment must be http or https.');
  }
  if (!rawHostSegment) {
    throw new RalllyProxyValidationError('Proxy target host segment is missing.');
  }

  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new RalllyProxyValidationError(
      'Proxy target host segment has invalid percent-encoding.',
    );
  }

  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new RalllyProxyValidationError(
      'Proxy target host segment contains forbidden characters.',
    );
  }

  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new RalllyProxyValidationError('Proxy target host is not a valid origin.');
  }

  if (
    candidateBase.host.toLowerCase() !== decodedHost.toLowerCase()
    || candidateBase.pathname !== '/'
  ) {
    throw new RalllyProxyValidationError(
      'Proxy target host failed canonical host verification.',
    );
  }

  const targetOrigin = validateRalllyServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPath = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPath);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);

  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;

  if (targetUrl.origin !== targetOrigin) {
    throw new RalllyProxyValidationError('Resolved target URL escaped target origin.');
  }

  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname };
}

export function validateRalllyServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new RalllyProxyValidationError('Rallly server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new RalllyProxyValidationError(
      'Rallly server URL is empty or contains invalid characters.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new RalllyProxyValidationError(
      'Rallly server URL must be a valid absolute HTTP(S) URL.',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RalllyProxyValidationError(
      'Only http:// and https:// Rallly server URLs are allowed.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new RalllyProxyValidationError('Rallly server URL must not embed credentials.');
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new RalllyProxyValidationError(
      `Rallly server host "${parsed.hostname}" is blocked by security policy.`,
      403,
    );
  }

  if (isRalllyProxyPathname(parsed.pathname)) {
    throw new RalllyProxyValidationError(
      'Rallly server URL cannot target the local proxy path.',
    );
  }

  return parsed.origin;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  if (BLOCKED_METADATA_HOSTS.has(normalized)) {
    return true;
  }
  if (normalized.endsWith('.invalid')) {
    return true;
  }
  if (normalized.startsWith('169.254.')) {
    return true;
  }
  if (
    normalized.startsWith('[fe80:')
    || normalized.startsWith('fe80:')
    || normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

async function safeReadJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function readRalllyApiError(
  res: Response,
): Promise<{ readonly code?: string; readonly message: string }> {
  try {
    const text = (await res.text()).trim();
    if (!text) {
      return { message: '' };
    }
    try {
      const parsed = JSON.parse(text) as {
        error?: { code?: unknown; message?: unknown } | string;
        message?: unknown;
      };
      if (parsed && typeof parsed.error === 'object' && parsed.error !== null) {
        const code =
          typeof parsed.error.code === 'string' ? parsed.error.code.trim() : undefined;
        const message =
          typeof parsed.error.message === 'string'
            ? parsed.error.message.trim().slice(0, 240)
            : '';
        return { code, message };
      }
      if (typeof parsed?.error === 'string') {
        return { message: parsed.error.trim().slice(0, 240) };
      }
      if (typeof parsed?.message === 'string') {
        return { message: parsed.message.trim().slice(0, 240) };
      }
    } catch {
      // Not JSON.
    }
    return { message: text.slice(0, 200) };
  } catch {
    return { message: '' };
  }
}

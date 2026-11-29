import { PAGE_MESSAGE_SOURCE, PAGE_MESSAGE_TYPES, RULES_WAIT_MS } from '@/shared/constants';
import { buildActiveView, isGroupActive, isRuleActive, specMatches } from '@/shared/matcher';
import { renderRandomTokens } from '@/shared/template';
import type { AppState, Group, MockAction, MockHit, Rule } from '@/shared/types';

type RulesPayload = {
  masterEnabled: boolean;
  groups: Group[];
  rules: Rule[];
};

let cache: RulesPayload = { masterEnabled: false, groups: [], rules: [] };
let verboseLog = false;

// This script runs at document_start, before the content script has fetched the
// rules from the service worker. Requests made during that window (typically the
// app's first API calls on page load) wait for the first delivery instead of
// slipping through to the network unmocked.
let rulesReceived = false;
let markRulesReceived: () => void = () => undefined;
const rulesReady = new Promise<void>((resolve) => {
  markRulesReceived = (): void => {
    rulesReceived = true;
    resolve();
  };
});

function waitForRules(): Promise<void> {
  if (rulesReceived) return Promise.resolve();
  return Promise.race([rulesReady, sleep(RULES_WAIT_MS)]);
}

function logVerbose(...args: unknown[]): void {
  if (verboseLog) {
    console.log('[phantom-mock]', ...args);
  }
}

export function setRulesCacheForTest(next: RulesPayload): void {
  cache = next;
  markRulesReceived();
}

function onWindowMessage(event: MessageEvent): void {
  if (event.source !== window) return;
  const data = event.data as { source?: string; type?: string; payload?: RulesPayload };
  if (!data || data.source !== PAGE_MESSAGE_SOURCE) return;
  if (data.type === PAGE_MESSAGE_TYPES.RULES && data.payload) {
    cache = data.payload;
    markRulesReceived();
  }
}

/**
 * Absolute form of a request URL. Pages usually call `fetch('/api/x')`, while
 * Capture, the Network panel and "Use full URL" give the absolute URL, so rules
 * are matched against both forms.
 */
export function resolveRequestUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

function findMatch(url: string, method: string): Rule | undefined {
  if (!cache.masterEnabled) return undefined;
  const fakeState: AppState = {
    schemaVersion: 1,
    masterEnabled: cache.masterEnabled,
    groups: cache.groups,
    rules: cache.rules,
    storageProfiles: [],
    cookieProfiles: [],
  };
  const view = buildActiveView(fakeState);
  const groupsById = new Map(cache.groups.map((g) => [g.id, g]));
  // Group activation gates on the current page (tab) URL, not the request URL.
  const pageUrl = window.location.href;
  const absolute = resolveRequestUrl(url);
  const candidates = absolute === url ? [url] : [url, absolute];
  for (const rule of cache.rules) {
    if (rule.action.kind !== 'mock') continue;
    if (!isRuleActive(rule, view, cache.masterEnabled)) continue;
    const group = groupsById.get(rule.groupId);
    if (group && !isGroupActive(group, pageUrl)) continue;
    if (candidates.some((u) => specMatches(rule.match, u, method))) return rule;
  }
  return undefined;
}

function emitHit(rule: Rule, url: string, method: string): void {
  if (rule.action.kind !== 'mock') return;
  if (!rule.action.logToPanel) return;
  const hit: MockHit = {
    ruleId: rule.id,
    ruleName: rule.name,
    url,
    method,
    statusCode: rule.action.statusCode,
    delayMs: rule.action.delayMs,
    ts: Date.now(),
  };
  window.postMessage(
    { source: PAGE_MESSAGE_SOURCE, type: PAGE_MESSAGE_TYPES.HIT, payload: hit },
    '*'
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function headersFromAction(action: MockAction): Headers {
  const headers = new Headers();
  if (action.responseContentType) {
    headers.set('Content-Type', action.responseContentType);
  }
  for (const op of action.responseHeaders) {
    if (op.op === 'remove') {
      headers.delete(op.name);
    } else if (op.value !== undefined) {
      if (op.op === 'append') headers.append(op.name, op.value);
      else headers.set(op.name, op.value);
    }
  }
  return headers;
}

function rawHeaderString(headers: Headers): string {
  const lines: string[] = [];
  headers.forEach((value, name) => {
    lines.push(`${name}: ${value}`);
  });
  return lines.join('\r\n');
}

// Statuses whose Response must not have a body (the constructor throws otherwise,
// even for an empty string). Statuses below 200 can't be built at all.
const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);

/** The mocked Response, or null when fetch can't represent the rule's status. */
function buildFetchResponse(action: MockAction, url: string): Response | null {
  const status = action.statusCode;
  if (status < 200 || status > 599) return null;
  // Generate {random}/{random:N} tokens once per response (fresh each request).
  const body = NULL_BODY_STATUSES.has(status) ? null : renderRandomTokens(action.responseBody);
  const response = new Response(body, {
    status,
    statusText: statusText(status),
    headers: headersFromAction(action),
  });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

function patchFetch(): void {
  const original = window.fetch.bind(window);
  window.fetch = async function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    let url: string;
    let method = 'GET';
    if (typeof input === 'string') url = input;
    else if (input instanceof URL) url = input.toString();
    else {
      url = input.url;
      method = input.method || 'GET';
    }
    if (init?.method) method = init.method;

    if (!rulesReceived) await waitForRules();
    const match = findMatch(url, method);
    logVerbose('fetch', method, url, 'match=', match ? match.name : 'no');
    if (!match || match.action.kind !== 'mock') {
      return original(input, init);
    }
    const action = match.action;
    if (action.delayMs > 0) await sleep(action.delayMs);
    const absolute = resolveRequestUrl(url);
    const response = buildFetchResponse(action, absolute);
    if (!response) {
      console.warn(
        `[phantom-mock] rule "${match.name}": fetch can't return status ${action.statusCode}; ` +
          'sending the real request instead. Use a status from 200 to 599.'
      );
      return original(input, init);
    }
    emitHit(match, absolute, method);
    return response;
  };
}

interface PatchedXhrFields {
  _pm_method: string;
  _pm_url: string;
  _pm_async: boolean;
  /** Bumped by every open() and abort(), so a deferred send can tell it's stale. */
  _pm_seq: number;
  _pm_requestHeaders: Headers;
}

type PatchedXhr = XMLHttpRequest & PatchedXhrFields;

/** The mocked body in the shape the page asked for via `xhr.responseType`. */
function xhrResponseValue(
  responseType: XMLHttpRequestResponseType,
  body: string,
  contentType: string
): unknown {
  switch (responseType) {
    case 'json':
      try {
        return JSON.parse(body) as unknown;
      } catch {
        return null;
      }
    case 'arraybuffer':
      return new TextEncoder().encode(body).buffer;
    case 'blob':
      return new Blob([body], { type: contentType });
    case 'document':
      return null;
    default:
      return body;
  }
}

function patchXhr(): void {
  const OriginalOpen = XMLHttpRequest.prototype.open;
  const OriginalSend = XMLHttpRequest.prototype.send;
  const OriginalAbort = XMLHttpRequest.prototype.abort;
  const OriginalSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;

  XMLHttpRequest.prototype.open = function patchedOpen(
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    const self = this as PatchedXhr;
    self._pm_method = method;
    self._pm_url = typeof url === 'string' ? url : url.toString();
    self._pm_async = async !== false;
    self._pm_seq = (self._pm_seq ?? 0) + 1;
    self._pm_requestHeaders = new Headers();
    const args =
      async === undefined
        ? ([method, url] as const)
        : ([method, url, async, username ?? null, password ?? null] as const);
    return Reflect.apply(OriginalOpen, this, args);
  };

  XMLHttpRequest.prototype.abort = function patchedAbort(this: XMLHttpRequest): void {
    const self = this as PatchedXhr;
    self._pm_seq = (self._pm_seq ?? 0) + 1;
    return OriginalAbort.call(this);
  };

  XMLHttpRequest.prototype.setRequestHeader = function patchedSet(
    this: XMLHttpRequest,
    name: string,
    value: string
  ): void {
    const self = this as PatchedXhr;
    if (self._pm_requestHeaders) self._pm_requestHeaders.append(name, value);
    return OriginalSetRequestHeader.call(this, name, value);
  };

  function sendOrMock(self: PatchedXhr, body: Document | XMLHttpRequestBodyInit | null): void {
    const match = findMatch(self._pm_url, self._pm_method);
    logVerbose('xhr', self._pm_method, self._pm_url, 'match=', match ? match.name : 'no');
    if (!match || match.action.kind !== 'mock') {
      OriginalSend.call(self, body);
      return;
    }
    const action = match.action;
    const headers = headersFromAction(action);
    const rawHeaders = rawHeaderString(headers);
    const absolute = resolveRequestUrl(self._pm_url);
    const seq = self._pm_seq;
    // Generate {random}/{random:N} tokens once so every read returns the same value.
    const mockBody = renderRandomTokens(action.responseBody);
    const responseValue = xhrResponseValue(self.responseType, mockBody, action.responseContentType);

    Object.defineProperty(self, 'readyState', { configurable: true, get: () => 4 });
    Object.defineProperty(self, 'status', { configurable: true, get: () => action.statusCode });
    Object.defineProperty(self, 'statusText', {
      configurable: true,
      get: () => statusText(action.statusCode),
    });
    Object.defineProperty(self, 'responseText', {
      configurable: true,
      get: () => mockBody,
    });
    Object.defineProperty(self, 'response', {
      configurable: true,
      get: () => responseValue,
    });
    Object.defineProperty(self, 'responseURL', { configurable: true, get: () => absolute });
    self.getAllResponseHeaders = (): string => rawHeaders;
    self.getResponseHeader = (name: string): string | null =>
      headers.get(name.toLowerCase()) ?? null;

    setTimeout(
      () => {
        if (self._pm_seq !== seq) return; // aborted or re-opened meanwhile
        try {
          self.dispatchEvent(new Event('readystatechange'));
          self.dispatchEvent(new Event('load'));
          self.dispatchEvent(new Event('loadend'));
          emitHit(match, absolute, self._pm_method);
        } catch (err) {
          console.warn('[phantom-mock] XHR mock dispatch failed', err);
        }
      },
      Math.max(0, action.delayMs)
    );
  }

  XMLHttpRequest.prototype.send = function patchedSend(
    this: XMLHttpRequest,
    body?: Document | XMLHttpRequestBodyInit | null
  ): void {
    const self = this as PatchedXhr;
    // A synchronous XHR can't wait, so it uses whatever rules are loaded.
    if (!rulesReceived && self._pm_async !== false) {
      const seq = self._pm_seq;
      void waitForRules().then(() => {
        if (self._pm_seq !== seq) return; // aborted or re-opened while waiting
        sendOrMock(self, body ?? null);
      });
      return;
    }
    sendOrMock(self, body ?? null);
  };
}

function statusText(code: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    202: 'Accepted',
    204: 'No Content',
    301: 'Moved Permanently',
    302: 'Found',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    409: 'Conflict',
    418: "I'm a teapot",
    422: 'Unprocessable Entity',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return map[code] ?? '';
}

let installed = false;
let originalFetchRef: typeof window.fetch | null = null;
let patchedFetchRef: typeof window.fetch | null = null;

export function install(): void {
  if (installed) return;
  installed = true;
  originalFetchRef = window.fetch.bind(window);
  window.addEventListener('message', onWindowMessage);
  patchFetch();
  patchXhr();
  patchedFetchRef = window.fetch;
  exposeDebugApi();
  // Ask for the rules in case the content script posted them before we listened.
  window.postMessage({ source: PAGE_MESSAGE_SOURCE, type: PAGE_MESSAGE_TYPES.REQUEST_RULES }, '*');

  console.log(
    '%c[phantom-mock]%c installed on %s — run window.__phantomMock to inspect',
    'color:#6040c4;font-weight:bold',
    'color:inherit',
    window.location.href
  );
}

function exposeDebugApi(): void {
  const api = {
    get installed(): boolean {
      return installed;
    },
    get fetchPatched(): boolean {
      return window.fetch === patchedFetchRef && patchedFetchRef !== originalFetchRef;
    },
    get masterEnabled(): boolean {
      return cache.masterEnabled;
    },
    get ruleCount(): number {
      return cache.rules.length;
    },
    rules(): Array<{
      id: string;
      name: string;
      method: string;
      pattern: string;
      enabled: boolean;
    }> {
      return cache.rules.map((r) => ({
        id: r.id,
        name: r.name,
        method: r.match.method,
        pattern: r.match.urlPattern,
        enabled: r.enabled,
      }));
    },
    get verbose(): boolean {
      return verboseLog;
    },
    setVerbose(v: boolean): void {
      verboseLog = Boolean(v);

      console.log(`[phantom-mock] verbose=${verboseLog}`);
    },
    test(url: string, method = 'GET'): { matched: boolean; ruleId?: string; ruleName?: string } {
      const rule = findMatch(url, method);
      return rule ? { matched: true, ruleId: rule.id, ruleName: rule.name } : { matched: false };
    },
  };
  try {
    Object.defineProperty(window, '__phantomMock', {
      value: api,
      configurable: true,
      writable: false,
    });
  } catch {
    (window as unknown as { __phantomMock: unknown }).__phantomMock = api;
  }
}

install();

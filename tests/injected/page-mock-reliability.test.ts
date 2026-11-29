import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_MESSAGE_SOURCE, PAGE_MESSAGE_TYPES, RULES_WAIT_MS } from '@/shared/constants';
import type { Group, Rule } from '@/shared/types';

// Each test loads a fresh copy of the page-world script, like a page load does,
// with a stub standing in for the real network.

const PAGE = 'https://app.example.com/programs';
const API = 'https://app.example.com/api/v1/programs/?page=1&page_size=15';
const GROUPS: Group[] = [{ id: 'default', name: 'Default', enabled: true, order: 0 }];

type PageMock = typeof import('@/injected/page-mock');

function rule(
  match: Rule['match'],
  action: Partial<Extract<Rule['action'], { kind: 'mock' }>> = {}
): Rule {
  return {
    id: 'rule_x',
    name: 'Programs',
    groupId: 'default',
    enabled: true,
    match,
    action: {
      kind: 'mock',
      statusCode: 200,
      delayMs: 0,
      responseBody: '{"mocked":true}',
      responseContentType: 'application/json',
      responseHeaders: [],
      logToPanel: false,
      ...action,
    },
  };
}

const xhrProto = XMLHttpRequest.prototype;
const originalXhr = {
  open: xhrProto.open,
  send: xhrProto.send,
  abort: xhrProto.abort,
  setRequestHeader: xhrProto.setRequestHeader,
};
let network: ReturnType<typeof vi.fn>;
let xhrNetworkSend: ReturnType<typeof vi.fn>;

async function loadPageMock(): Promise<PageMock> {
  vi.resetModules();
  return import('@/injected/page-mock');
}

function postRules(rules: Rule[], masterEnabled = true): void {
  // Dispatched directly: happy-dom's postMessage doesn't set event.source to the
  // window (Chrome does), and the page script only trusts messages from itself.
  window.dispatchEvent(
    new MessageEvent('message', {
      source: window,
      data: {
        source: PAGE_MESSAGE_SOURCE,
        type: PAGE_MESSAGE_TYPES.RULES,
        payload: { masterEnabled, groups: GROUPS, rules },
      },
    })
  );
}

beforeEach(() => {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(PAGE);
  network = vi.fn().mockResolvedValue(new Response('REAL'));
  window.fetch = network as unknown as typeof window.fetch;
  // Stand-in for the real XHR network send, so pass-through is observable.
  xhrNetworkSend = vi.fn();
  xhrProto.send = xhrNetworkSend as unknown as typeof xhrProto.send;
});

afterEach(() => {
  Object.assign(xhrProto, originalXhr);
  vi.useRealTimers();
});

describe('relative request URLs', () => {
  it('a full-URL exact rule (Capture › Use full URL) matches fetch("/api/…")', async () => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [rule({ method: 'GET', urlMatchType: 'exact', urlPattern: API })],
    });
    const res = await window.fetch('/api/v1/programs/?page=1&page_size=15');
    expect(await res.json()).toEqual({ mocked: true });
    expect(network).not.toHaveBeenCalled();
    expect(res.url).toBe(API);
  });

  it('a regex anchored on the host matches a relative fetch', async () => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [
        rule({
          method: 'GET',
          urlMatchType: 'regex',
          urlPattern: '^https://app\\.example\\.com/api/v1/programs',
        }),
      ],
    });
    const res = await window.fetch('/api/v1/programs/');
    expect(await res.text()).toBe('{"mocked":true}');
  });

  it('a relative exact rule still matches a relative fetch (unchanged behaviour)', async () => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [rule({ method: 'GET', urlMatchType: 'exact', urlPattern: '/api/v1/programs/' })],
    });
    const res = await window.fetch('/api/v1/programs/');
    expect(await res.text()).toBe('{"mocked":true}');
  });

  it('XHR with a relative URL matches a full-URL rule', async () => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [rule({ method: 'GET', urlMatchType: 'exact', urlPattern: API })],
    });
    const xhr = new XMLHttpRequest();
    const loaded = new Promise<void>((resolve) => xhr.addEventListener('load', () => resolve()));
    xhr.open('GET', '/api/v1/programs/?page=1&page_size=15');
    xhr.send();
    await loaded;
    expect(xhr.responseText).toBe('{"mocked":true}');
    expect(xhr.responseURL).toBe(API);
    expect(xhrNetworkSend).not.toHaveBeenCalled();
  });

  it('resolveRequestUrl resolves against the page and leaves absolute URLs alone', async () => {
    const pm = await loadPageMock();
    expect(pm.resolveRequestUrl('/x?y=1')).toBe('https://app.example.com/x?y=1');
    expect(pm.resolveRequestUrl('https://other.test/a')).toBe('https://other.test/a');
  });
});

describe('requests made before the rules arrive (page load)', () => {
  it('fetch waits for the first rules delivery, then mocks', async () => {
    await loadPageMock();
    const pending = window.fetch(API);
    postRules([rule({ method: 'GET', urlMatchType: 'contains', urlPattern: '/api/v1/programs' })]);
    expect(await (await pending).text()).toBe('{"mocked":true}');
    expect(network).not.toHaveBeenCalled();
  });

  it('fetch goes to the network once rules arrive and nothing matches', async () => {
    await loadPageMock();
    const pending = window.fetch(API);
    postRules([], false);
    expect(await (await pending).text()).toBe('REAL');
  });

  it('fetch stops waiting after RULES_WAIT_MS if rules never arrive', async () => {
    vi.useFakeTimers();
    await loadPageMock();
    const pending = window.fetch(API);
    await vi.advanceTimersByTimeAsync(RULES_WAIT_MS);
    expect(await (await pending).text()).toBe('REAL');
  });

  it('an async XHR sent before the rules arrive is mocked once they do', async () => {
    await loadPageMock();
    const xhr = new XMLHttpRequest();
    const loaded = new Promise<void>((resolve) => xhr.addEventListener('load', () => resolve()));
    xhr.open('GET', API);
    xhr.send();
    postRules([rule({ method: 'GET', urlMatchType: 'contains', urlPattern: '/api/v1/programs' })]);
    await loaded;
    expect(xhr.responseText).toBe('{"mocked":true}');
    expect(xhrNetworkSend).not.toHaveBeenCalled();
  });

  it('an XHR aborted while waiting is never sent', async () => {
    await loadPageMock();
    const xhr = new XMLHttpRequest();
    xhr.open('GET', API);
    xhr.send();
    xhr.abort();
    postRules([]);
    await new Promise((r) => setTimeout(r, 0));
    expect(xhrNetworkSend).not.toHaveBeenCalled();
  });

  it('asks the content script for the rules when it starts', async () => {
    const seen: unknown[] = [];
    const listener = (e: MessageEvent): void => {
      seen.push(e.data);
    };
    window.addEventListener('message', listener);
    await loadPageMock();
    await new Promise((r) => setTimeout(r, 0));
    window.removeEventListener('message', listener);
    expect(seen).toContainEqual({
      source: PAGE_MESSAGE_SOURCE,
      type: PAGE_MESSAGE_TYPES.REQUEST_RULES,
    });
  });
});

describe('statuses fetch cannot build with a body', () => {
  // happy-dom's Response quietly drops the body for 204/205/304; Chrome (per the
  // Fetch spec) throws instead. Use a spec-strict Response so these tests fail
  // the way the page would.
  const LenientResponse = globalThis.Response;
  class StrictResponse extends LenientResponse {
    constructor(body?: BodyInit | null, init?: ResponseInit) {
      const status = init?.status ?? 200;
      if (status < 200 || status > 599) throw new RangeError(`Invalid status ${status}`);
      if ([204, 205, 304].includes(status) && body !== null && body !== undefined) {
        throw new TypeError('Response with null body status cannot have body');
      }
      super(body, init);
    }
  }
  beforeEach(() => {
    globalThis.Response = StrictResponse;
  });
  afterEach(() => {
    globalThis.Response = LenientResponse;
  });

  it.each([204, 205, 304])('mocks %i with an empty body instead of throwing', async (status) => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [
        rule(
          { method: '*', urlMatchType: 'contains', urlPattern: '/api/' },
          { statusCode: status, responseBody: '' }
        ),
      ],
    });
    const res = await window.fetch(API, { method: 'DELETE' });
    expect(res.status).toBe(status);
    expect(await res.text()).toBe('');
    expect(network).not.toHaveBeenCalled();
  });

  it('sends the real request (with a console warning) for a 1xx status', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [
        rule({ method: 'GET', urlMatchType: 'contains', urlPattern: '/api/' }, { statusCode: 102 }),
      ],
    });
    const res = await window.fetch(API);
    expect(await res.text()).toBe('REAL');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('status 102'));
    warn.mockRestore();
  });

  it('sets the status text', async () => {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [
        rule({ method: 'GET', urlMatchType: 'contains', urlPattern: '/api/' }, { statusCode: 404 }),
      ],
    });
    const res = await window.fetch(API);
    expect(res.statusText).toBe('Not Found');
  });
});

describe('XHR responseType', () => {
  async function mockedXhr(responseType: XMLHttpRequestResponseType): Promise<XMLHttpRequest> {
    const pm = await loadPageMock();
    pm.setRulesCacheForTest({
      masterEnabled: true,
      groups: GROUPS,
      rules: [rule({ method: 'GET', urlMatchType: 'contains', urlPattern: '/api/' })],
    });
    const xhr = new XMLHttpRequest();
    const loaded = new Promise<void>((resolve) => xhr.addEventListener('load', () => resolve()));
    xhr.open('GET', API);
    xhr.responseType = responseType;
    xhr.send();
    await loaded;
    return xhr;
  }

  it('returns parsed JSON for responseType "json"', async () => {
    expect((await mockedXhr('json')).response).toEqual({ mocked: true });
  });

  it('returns a Blob for responseType "blob"', async () => {
    const res = (await mockedXhr('blob')).response as Blob;
    expect(res).toBeInstanceOf(Blob);
    expect(await res.text()).toBe('{"mocked":true}');
  });

  it('returns an ArrayBuffer for responseType "arraybuffer"', async () => {
    const res = (await mockedXhr('arraybuffer')).response as ArrayBuffer;
    expect(new TextDecoder().decode(res)).toBe('{"mocked":true}');
  });

  it('returns text by default', async () => {
    expect((await mockedXhr('')).response).toBe('{"mocked":true}');
  });
});

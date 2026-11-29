# Architecture

## Overview

Phantom Mock is a Chrome extension (Manifest V3) that intercepts and mocks HTTP requests in the browser. The architecture splits across four execution contexts — service worker, isolated-world content script, main-world page injection, and DevTools panel — connected by Chrome runtime messaging and `window.postMessage`.

The central abstraction is `AppState`: an immutable state object containing rules and groups, persisted to `chrome.storage.local`, mutated exclusively through the service worker, and broadcast to all contexts on change. Mock rules intercept `fetch`/`XHR` client-side; header rules are compiled to Chrome's `declarativeNetRequest` API for network-layer enforcement.

## High-level diagram

```mermaid
flowchart TB
    subgraph DevTools["DevTools Panel (React)"]
        Panel["panel.tsx"]
        Editor["RuleEditor"]
        HitLog["HitLog"]
        Capture["Capture"]
    end

    subgraph SW["Service Worker"]
        MsgHandler["Message Handler\nbackground/service-worker.ts"]
        Storage["Storage\nbackground/storage.ts"]
        DNR["DNR Sync\nbackground/rules-dnr.ts"]
        Log["Hit Log\nbackground/log.ts"]
    end

    subgraph CS["Content Script (Isolated World)"]
        Bridge["Message Bridge\ncontent/index.ts"]
        Toast["Toast UI\ncontent/toast.ts"]
    end

    subgraph PW["Page World (MAIN)"]
        PageMock["fetch/XHR Patch\ninjected/page-mock.ts"]
    end

    subgraph Popup
        PopupUI["popup/main.tsx"]
    end

    Panel -- "MUTATE_STATE / GET_STATE" --> MsgHandler
    PopupUI -- "MUTATE_STATE / GET_STATE" --> MsgHandler
    MsgHandler -- "setState()" --> Storage
    Storage -- "onChanged" --> DNR
    Storage -- "onChanged" --> MsgHandler
    MsgHandler -- "RULES_UPDATED\n(chrome.tabs.sendMessage)" --> Bridge
    Bridge -- "window.postMessage\n(rules payload)" --> PageMock
    PageMock -- "window.postMessage\n(MOCK_HIT)" --> Bridge
    Bridge -- "chrome.runtime.sendMessage\n(MOCK_HIT)" --> Log
    Log -- "port message" --> HitLog
    DNR -- "updateDynamicRules()" --> Browser["Chrome Network Layer"]
    PageMock -- "mock Response" --> WebPage["Web Page fetch/XHR"]
```

## Key abstractions

### AppState

Central state object persisted to `chrome.storage.local`. Contains `masterEnabled` flag, `groups[]`, `rules[]`, `storageProfiles[]`, and `cookieProfiles[]`. All mutations flow through the service worker via `StateMutation` messages. Defined in `src/shared/types.ts`.

### Rule + MatchSpec + RuleAction

The core domain model. A `Rule` has a `MatchSpec` (URL pattern + HTTP method + match type) and a `RuleAction` (discriminated union: `MockAction` for response mocking, `HeaderAction` for header modification). Defined in `src/shared/types.ts`.

### StateMutation

Fifteen mutation types (`upsertGroup`, `deleteGroup`, `toggleGroup`, `reorderGroups`, `upsertRule`, `deleteRule`, `toggleRule`, `upsertStorageProfile`, `deleteStorageProfile`, `toggleStorageProfile`, `upsertCookieProfile`, `deleteCookieProfile`, `toggleCookieProfile`, `setMasterEnabled`, `replaceState`) processed by `applyMutation()` in `src/background/service-worker.ts`. Every state change goes through this path.

### RuntimeMessage

Typed message protocol for Chrome runtime messaging. Twelve message types: `GET_STATE`, `MUTATE_STATE`, `RULES_UPDATED`, `MOCK_HIT`, `GET_HIT_LOG`, `CLEAR_HIT_LOG`, `GET_DNR_DEBUG`, `TEST_DNR_MATCH`, `CLEAR_DNR_MATCH_LOG`, `COOKIES_GET`, `COOKIES_SET`, `COOKIES_REMOVE`. Defined in `src/shared/messages.ts`.

Content scripts may only send `GET_STATE` (answered with the trimmed `contentScriptState()` view) and `MOCK_HIT` (rebuilt by `sanitizeMockHit()`, since the page can forge hits). Every other message, and the Hit Log / DNR match-log ports, is restricted to extension pages by `isPrivilegedSender()` in `src/background/senders.ts`.

### Rule Matcher

`specMatches()`, `isRuleActive()`, and `findFirstMockMatch()` in `src/shared/matcher.ts`. Used by both the page-world script (client-side interception) and the DNR translator (network-layer rules). First-match-wins ordering.

### Page-World Patch

`src/injected/page-mock.ts` runs in the MAIN world and replaces `window.fetch` and `XMLHttpRequest.prototype` methods. Receives rules from the content script via `window.postMessage`, matches against cached rules, and returns synthetic `Response` objects. Exposes `window.__phantomMock` debug API.

### DNR Translator

`src/background/rules-dnr.ts` converts `header`-type rules into `chrome.declarativeNetRequest` dynamic rules. Mock rules cannot be expressed in DNR (no response body synthesis), so they are handled exclusively client-side.

## Key directories

| Directory                  | Purpose                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/background/`          | Service worker — state management, DNR sync, hit logging                                                                                         |
| `src/content/`             | Isolated-world content script — message bridge, toast UI                                                                                         |
| `src/injected/`            | MAIN-world page injection — fetch/XHR patching                                                                                                   |
| `src/devtools/`            | DevTools panel React app — rule editing, hit log, capture                                                                                        |
| `src/devtools/components/` | UI components — RuleEditor, RulesTable, GroupsTable, Storage/Cookies tabs & editors, HitLog, DnrDebug, Settings, SearchTab, GuideTab, JSON views |
| `src/devtools/capture/`    | Network capture tab — recording, filtering, HAR import, export, promote-to-rule                                                                  |
| `src/popup/`               | Browser-action popup — master toggle, domain-grouped rule counts                                                                                 |
| `src/shared/`              | Cross-context types, messages, matcher, constants, preferences                                                                                   |
| `src/utils/`               | Pure utilities — ID generation, string hashing                                                                                                   |
| `tests/`                   | Vitest test files mirroring `src/` structure                                                                                                     |
| `public/`                  | Static assets — extension icons (16/32/48/128px)                                                                                                 |
| `store-assets/`            | Chrome Web Store listing screenshots and assets                                                                                                  |

## External dependencies

Phantom Mock is entirely client-side with no backend, database, or third-party API calls.

| Dependency                     | Protocol            | Integration                                                 |
| ------------------------------ | ------------------- | ----------------------------------------------------------- |
| `chrome.storage.local`         | Chrome Storage API  | `src/background/storage.ts`, `src/shared/prefs.ts`          |
| `chrome.storage.session`       | Chrome Storage API  | `src/devtools/devtools.ts` (capture buffer)                 |
| `chrome.declarativeNetRequest` | Chrome DNR API      | `src/background/rules-dnr.ts`                               |
| `chrome.devtools.network`      | Chrome DevTools API | `src/devtools/devtools.ts` (HAR capture)                    |
| `chrome.runtime`               | Chrome Runtime API  | Message passing across all contexts                         |
| `chrome.tabs`                  | Chrome Tabs API     | `src/background/service-worker.ts` (broadcast to tabs)      |
| `chrome.cookies`               | Chrome Cookies API  | `src/background/cookies.ts` (Cookies tab profile switching) |

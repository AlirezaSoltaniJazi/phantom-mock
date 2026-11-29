/** The DevTools panel's top-level tabs, in nav order. */
export type PanelTabKey =
  | 'rules'
  | 'groups'
  | 'editor'
  | 'storage'
  | 'storage-editor'
  | 'cookies'
  | 'cookies-editor'
  | 'hits'
  | 'debug'
  | 'capture'
  | 'settings'
  | 'search'
  | 'guide';

/**
 * One panel tab. The nav, the Guide tab and the Search tab all read this
 * registry, so a tab added here shows up in all three.
 */
export interface PanelTabDescriptor {
  readonly key: PanelTabKey;
  /** Nav button text. */
  readonly label: string;
  /** One line: what the tab is for. */
  readonly summary: string;
  /** Guide bullets: what you can do there. Also matched by Search. */
  readonly items: readonly string[];
  /** Extra words people might search for (synonyms). Matched, never shown. */
  readonly keywords: readonly string[];
}

/**
 * DOM ids of the Settings sections, so Search and the Guide can scroll to one.
 * Settings.tsx renders these ids; keep both sides on this constant.
 */
export const SETTINGS_ANCHORS = {
  appearance: 'settings-appearance',
  notifications: 'settings-notifications',
  export: 'settings-export',
  import: 'settings-import',
  danger: 'settings-danger',
  about: 'settings-about',
} as const;

export type SettingsAnchor = (typeof SETTINGS_ANCHORS)[keyof typeof SETTINGS_ANCHORS];

export const PANEL_TABS: readonly PanelTabDescriptor[] = [
  {
    key: 'rules',
    label: 'Rules',
    summary: 'All your mock and header rules, grouped, with quick on/off, edit and delete.',
    items: [
      'Create a rule with “+ New rule”, or a group with “+ New group”.',
      'Turn a single rule or a whole group on or off with its toggle.',
      'Edit opens a rule in the Editor; Delete removes it after a confirmation.',
      'Tick several rules, then use “Delete selected” in the bulk bar.',
      'Each row shows a MOCK or HEADER badge, the method, the name and the URL pattern.',
    ],
    keywords: ['mock', 'stub', 'fake', 'intercept', 'override', 'endpoint', 'api', 'list'],
  },
  {
    key: 'groups',
    label: 'Groups',
    summary: 'Organise rule groups: order, on/off, popup visibility and a page condition.',
    items: [
      'Drag the ⠿ handle to reorder groups (display order only).',
      'Turn a whole group on or off; the count shows how many rules it holds.',
      'The Popup toggle shows or hides the group in the toolbar popup.',
      'Condition: activate the group only on pages whose URL contains some text.',
      'Rename or delete a group; its rules move to Default, which cannot be deleted.',
    ],
    keywords: ['folder', 'organize', 'organise', 'reorder', 'drag', 'scope', 'environment'],
  },
  {
    key: 'editor',
    label: 'Editor',
    summary: 'Create or edit one rule: what to match, and what to return or change.',
    items: [
      'Pick a type: “Mock response” (answer the request yourself) or “Override headers”.',
      'Match by method and URL (exact, contains, regex or template), then check it with “Test against URL”.',
      'For a mock, set the status code, a delay in ms, the Content-Type, body and response headers.',
      'Edit the body as text (Pretty, Minify, Copy) or as a clickable JSON tree.',
      'For header overrides, set, append or remove request and response headers.',
    ],
    keywords: ['create rule', 'new mock', 'edit rule', 'form', 'response', 'json'],
  },
  {
    key: 'storage',
    label: 'Storage',
    summary: "Switch a page's localStorage key between preset values in one click.",
    items: [
      'Each profile shows its key, the current value and one chip per preset value.',
      'Click a chip to write that value into the page.',
      '“Auto-reload after switch” reloads the page after each change.',
      'Works when the panel is open inside DevTools.',
    ],
    keywords: ['localstorage', 'local storage', 'feature flag', 'locale', 'language', 'tenant'],
  },
  {
    key: 'storage-editor',
    label: 'Storage Editor',
    summary: 'Create or edit a localStorage profile: the key and its candidate values.',
    items: [
      'Name, localStorage key and candidate values (one per line) are required.',
      'Value wrapping adds a prefix or suffix to every value, with a live preview.',
      'Turn the profile on or off, save, cancel or delete it.',
    ],
    keywords: ['storage profile', 'prefix', 'suffix', 'quote', 'values'],
  },
  {
    key: 'cookies',
    label: 'Cookies',
    summary: 'Switch a cookie on the inspected site between preset values in one click.',
    items: [
      'Each profile shows the cookie name, its current value and one chip per preset value.',
      'Click a chip to write that value; “Auto-reload after switch” reloads the page.',
      'Works inside DevTools on http, https and file pages.',
    ],
    keywords: ['cookie', 'session', 'a/b', 'ab test', 'flag'],
  },
  {
    key: 'cookies-editor',
    label: 'Cookies Editor',
    summary: 'Create or edit a cookie profile: the cookie name, path and candidate values.',
    items: [
      'Name, cookie name and candidate values (one per line) are required; path defaults to /.',
      'Value wrapping adds a prefix or suffix, as in the Storage Editor.',
      'Domain, Secure and SameSite come from the page’s URL.',
    ],
    keywords: ['cookie profile', 'path', 'prefix', 'suffix'],
  },
  {
    key: 'hits',
    label: 'Hit Log',
    summary: 'A live list of the requests a mock rule actually answered.',
    items: [
      'Shows time, method, status, delay, rule and URL, newest first.',
      'Only rules with “Log overridden requests to the Hit Log panel” ticked appear.',
      'Mocked requests never reach the network, so look for them here, not in the Network panel.',
    ],
    keywords: ['history', 'log', 'fired', 'matched', 'activity', 'which rule'],
  },
  {
    key: 'debug',
    label: 'Debug',
    summary: 'See which header rules Chrome registered, and test which ones match a URL.',
    items: [
      'Counts of registered and translated header rules, with their raw JSON.',
      '“Test against URL” lists the header rules that match a URL, method and resource type.',
      '“Last sync error” shows a rule Chrome rejected and why.',
      'Only header rules appear here; mock rules run inside the page instead.',
    ],
    keywords: ['troubleshoot', 'dnr', 'declarativenetrequest', 'not working', 'diagnostics'],
  },
  {
    key: 'capture',
    label: 'Capture',
    summary: "Record the page's network traffic, export it, or turn a request into a rule.",
    items: [
      'Recording starts when DevTools opens; Record/Stop and a host filter control it.',
      '“Import from Network log” backfills requests made before you looked.',
      'Filters keep out noise by resource type, method, status, domain, path or regex.',
      'Export requests as a zip (one file per request), a markdown file or JSON.',
      'Click a request, then “Create rule” to promote it to a mock or header rule.',
    ],
    keywords: ['record', 'network', 'traffic', 'sniff', 'har', 'requests', 'curl'],
  },
  {
    key: 'settings',
    label: 'Settings',
    summary: 'Appearance, notifications, backup and restore, and resetting all data.',
    items: [
      'Change the panel font size (also applies to the popup).',
      'Show a small in-page toast when a mock rule fires.',
      'Export rules, groups and profiles to JSON, and import them with a merge strategy.',
      '“Reset all data” deletes every rule, group and profile.',
    ],
    keywords: ['preferences', 'options', 'config', 'backup', 'restore'],
  },
  {
    key: 'search',
    label: 'Search',
    summary: 'Find any tab or feature and jump straight to it.',
    items: [
      'Type a name or what you want to do, e.g. “delay”, “regex” or “cookie”.',
      'Click a result, or use ↑ ↓ and Enter, to open it.',
      'Open Search from any tab with Ctrl/⌘ + K.',
    ],
    keywords: ['find', 'jump', 'go to', 'navigate'],
  },
  {
    key: 'guide',
    label: 'Guide',
    summary: 'How Phantom Mock works and what every tab does.',
    items: ['This page. Each tab entry has an Open button that takes you there.'],
    keywords: ['help', 'docs', 'documentation', 'how to', 'tutorial', 'manual'],
  },
];

/** A specific capability that Search can jump to, finer-grained than a tab. */
export interface FeatureDescriptor {
  /** Stable, unique id. */
  readonly id: string;
  /** The tab where the feature lives. */
  readonly tab: PanelTabKey;
  readonly title: string;
  /** One line shown under the title in Search results. */
  readonly description: string;
  /** Extra words people might search for. Matched, never shown. */
  readonly keywords: readonly string[];
  /** Section to scroll to inside the tab. */
  readonly anchor?: SettingsAnchor;
}

export const FEATURES: readonly FeatureDescriptor[] = [
  {
    id: 'master-switch',
    tab: 'rules',
    title: 'Turn Phantom Mock on or off',
    description: 'The switch on the right of the tab bar pauses every rule at once.',
    keywords: ['master', 'enable', 'disable', 'pause', 'toggle', 'kill switch'],
  },
  {
    id: 'bulk-delete',
    tab: 'rules',
    title: 'Delete several rules at once',
    description: 'Tick rules or a whole group, then “Delete selected”.',
    keywords: ['bulk', 'multi', 'select', 'remove'],
  },
  {
    id: 'url-match',
    tab: 'editor',
    title: 'URL match: exact, contains, regex, template',
    description: 'Choose how a rule’s pattern is compared with the request URL.',
    keywords: ['pattern', 'regexp', 'regular expression', 'wildcard', 'match type'],
  },
  {
    id: 'test-url',
    tab: 'editor',
    title: 'Test a pattern against a URL',
    description: 'Paste a URL under “Test against URL” to see if the rule matches.',
    keywords: ['check', 'verify', 'try', 'preview'],
  },
  {
    id: 'template-random',
    tab: 'editor',
    title: 'Random values with {random}',
    description: 'Template URLs match any segment; in a body, {random:N} returns fresh values.',
    keywords: ['template', 'placeholder', 'dynamic', 'id', 'path parameter'],
  },
  {
    id: 'method',
    tab: 'editor',
    title: 'Match by HTTP method',
    description: 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS, or * for any method.',
    keywords: ['get', 'post', 'put', 'patch', 'delete', 'verb'],
  },
  {
    id: 'status-code',
    tab: 'editor',
    title: 'Mock a status code',
    description: 'Return any status from 100 to 599, e.g. 404 or 500, to test error handling.',
    keywords: ['status', 'http code', 'error', '404', '500', '401', '403'],
  },
  {
    id: 'delay',
    tab: 'editor',
    title: 'Simulate a slow response (delay)',
    description: 'Wait up to 60,000 ms before answering, to test loading states and timeouts.',
    keywords: ['latency', 'slow', 'timeout', 'wait', 'throttle', 'loading'],
  },
  {
    id: 'response-body',
    tab: 'editor',
    title: 'Mock a response body',
    description: 'Write the body as text or edit it as a JSON tree; set the Content-Type.',
    keywords: ['json', 'payload', 'content-type', 'body', 'tree', 'pretty', 'minify'],
  },
  {
    id: 'mock-headers',
    tab: 'editor',
    title: 'Mock response headers',
    description: 'Set, append or remove headers on a mocked response.',
    keywords: ['header', 'response header', 'cors'],
  },
  {
    id: 'override-headers',
    tab: 'editor',
    title: 'Override real request or response headers',
    description: 'A header rule changes headers on real traffic, for every resource type.',
    keywords: ['header rule', 'authorization', 'user-agent', 'cors', 'dnr', 'request header'],
  },
  {
    id: 'log-hits',
    tab: 'editor',
    title: 'Log a rule’s hits',
    description: 'Tick “Log overridden requests to the Hit Log panel” to see when it fires.',
    keywords: ['hit log', 'toast', 'notify'],
  },
  {
    id: 'group-condition',
    tab: 'groups',
    title: 'Activate a group only on some pages',
    description: 'A group condition limits its mock rules to pages whose URL contains text.',
    keywords: ['condition', 'page url', 'scope', 'environment', 'staging', 'site'],
  },
  {
    id: 'group-popup',
    tab: 'groups',
    title: 'Show a group in the toolbar popup',
    description: 'The Popup toggle lists the group’s rules in the extension popup.',
    keywords: ['popup', 'toolbar', 'quick toggle'],
  },
  {
    id: 'group-order',
    tab: 'groups',
    title: 'Reorder groups',
    description: 'Drag the ⠿ handle to change the order groups are shown in.',
    keywords: ['drag', 'sort', 'order'],
  },
  {
    id: 'storage-switch',
    tab: 'storage',
    title: 'Switch a localStorage value',
    description: 'One click writes a preset value into the page’s localStorage.',
    keywords: ['localstorage', 'flag', 'locale', 'language'],
  },
  {
    id: 'auto-reload',
    tab: 'storage',
    title: 'Reload the page after a switch',
    description: '“Auto-reload after switch” applies to both Storage and Cookies.',
    keywords: ['reload', 'refresh', 'auto'],
  },
  {
    id: 'value-wrapping',
    tab: 'storage-editor',
    title: 'Wrap values with a prefix or suffix',
    description: 'Store every value with the same prefix/suffix, e.g. quotes for JSON strings.',
    keywords: ['prefix', 'suffix', 'quote', 'json string'],
  },
  {
    id: 'cookie-switch',
    tab: 'cookies',
    title: 'Switch a cookie value',
    description: 'One click writes a preset value into a cookie on the inspected site.',
    keywords: ['cookie', 'session', 'ab test'],
  },
  {
    id: 'dnr-test',
    tab: 'debug',
    title: 'Check why a header rule isn’t applied',
    description: 'Test a URL against the registered header rules and see sync errors.',
    keywords: ['debug', 'not working', 'dnr', 'sync error', 'rejected'],
  },
  {
    id: 'capture-record',
    tab: 'capture',
    title: 'Record network traffic',
    description: 'See the page’s requests grouped by domain; Record/Stop and filter by host.',
    keywords: ['record', 'network', 'traffic', 'sniff'],
  },
  {
    id: 'capture-import',
    tab: 'capture',
    title: 'Import requests from the Network log',
    description: 'Backfill requests that happened before you opened Capture.',
    keywords: ['network log', 'backfill', 'har', 'import'],
  },
  {
    id: 'capture-filters',
    tab: 'capture',
    title: 'Filter captured traffic',
    description: 'Keep only Fetch/XHR, drop CORS preflights, duplicates or matching URLs.',
    keywords: ['filter', 'exclude', 'noise', 'preflight', 'options', 'duplicate', 'unique'],
  },
  {
    id: 'capture-export',
    tab: 'capture',
    title: 'Export captured requests',
    description: 'Download requests as a zip, a markdown file or JSON; credentials are hidden.',
    keywords: ['export', 'download', 'zip', 'markdown', 'curl', 'share', 'bug report'],
  },
  {
    id: 'promote',
    tab: 'capture',
    title: 'Promote a captured request to a rule',
    description: 'Click a request, pick what to keep, then “Create rule”.',
    keywords: ['promote', 'convert', 'create rule', 'from request', 'copy response'],
  },
  {
    id: 'font-size',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.appearance,
    title: 'Font size',
    description: 'Small, Normal, Big or a custom size; also applies to the popup.',
    keywords: ['appearance', 'zoom', 'text size', 'bigger', 'smaller'],
  },
  {
    id: 'toast',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.notifications,
    title: 'In-page toast when a mock fires',
    description: 'Show a small notice on the page each time a logged mock rule answers.',
    keywords: ['notification', 'toast', 'alert', 'notify'],
  },
  {
    id: 'export-rules',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.export,
    title: 'Export rules and profiles',
    description: 'Save some or all rules, groups and profiles to a JSON file.',
    keywords: ['export', 'backup', 'save', 'share', 'download', 'json'],
  },
  {
    id: 'import-rules',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.import,
    title: 'Import rules and profiles',
    description: 'Load a Phantom Mock JSON file: replace all, merge by id, or append as new.',
    keywords: ['import', 'restore', 'load', 'upload', 'merge'],
  },
  {
    id: 'reset',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.danger,
    title: 'Reset all data',
    description: 'Delete every rule, group and profile and clear both logs.',
    keywords: ['reset', 'wipe', 'clear all', 'delete everything', 'danger'],
  },
  {
    id: 'version',
    tab: 'settings',
    anchor: SETTINGS_ANCHORS.about,
    title: 'Extension version',
    description: 'See which version of Phantom Mock is installed.',
    keywords: ['about', 'version', 'build'],
  },
];

/** Look up a tab descriptor; falls back to the first tab for an unknown key. */
export function findPanelTab(key: PanelTabKey): PanelTabDescriptor {
  // PANEL_TABS is a non-empty literal, but noUncheckedIndexedAccess cannot see that.
  const first = PANEL_TABS[0] as PanelTabDescriptor;
  return PANEL_TABS.find((t) => t.key === key) ?? first;
}

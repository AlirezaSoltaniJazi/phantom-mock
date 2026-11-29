import { useState, type JSX } from 'react';
import { FEATURES, PANEL_TABS } from '@/shared/panel-tabs';
import type { NavTarget } from '@/shared/search';

interface Props {
  /** Open what a guide entry describes (switch tab, optionally scroll to a section). */
  onNavigate: (target: NavTarget) => void;
}

type GuideSection = 'how' | 'start' | 'tabs' | 'limits';

const SECTIONS: readonly { key: GuideSection; label: string }[] = [
  { key: 'how', label: 'How it works' },
  { key: 'start', label: 'Quick start' },
  { key: 'tabs', label: 'Tabs & features' },
  { key: 'limits', label: 'Limits & tips' },
];

function OpenButton({ label, onClick }: { label: string; onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      className="pm-link pm-guide-open"
      onClick={onClick}
      aria-label={`Open ${label}`}
    >
      Open →
    </button>
  );
}

/**
 * How Phantom Mock works and what every tab and feature does. The Tabs section
 * renders from the same registry as the nav and Search, so it stays in step.
 */
export function GuideTab({ onNavigate }: Props): JSX.Element {
  const [section, setSection] = useState<GuideSection>('how');

  return (
    <div className="pm-guide">
      <div className="pm-chip-row pm-guide-nav" role="tablist" aria-label="Guide sections">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={section === s.key}
            className={`pm-chip${section === s.key ? ' is-active' : ''}`}
            onClick={() => setSection(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'how' && (
        <>
          <p className="pm-guide-lead">
            Phantom Mock answers or changes your page’s network requests based on rules you define
            here, without touching the backend or running a proxy. There are two kinds of rule.
          </p>
          <div className="pm-guide-card">
            <strong>Mock rules: answer a request yourself</strong>
            <ul className="pm-guide-items">
              <li>
                Phantom Mock wraps the page’s <code>fetch</code> and <code>XMLHttpRequest</code>.
                When a request matches a mock rule, it returns your status, headers and body (after
                an optional delay) instead of calling the server.
              </li>
              <li>
                The request never reaches the network, so it won’t show in the Network panel or in
                Capture. Use the Hit Log to see what was answered.
              </li>
              <li>When several mock rules match, the oldest one wins.</li>
            </ul>
          </div>
          <div className="pm-guide-card">
            <strong>Header rules: change real traffic</strong>
            <ul className="pm-guide-items">
              <li>
                A header rule sets, appends or removes request and response headers on real
                requests, for every resource type, using Chrome’s built-in network rules.
              </li>
              <li>
                Use the Debug tab to see which header rules Chrome registered and what they match.
              </li>
            </ul>
          </div>
          <div className="pm-guide-card">
            <strong>When does a rule apply?</strong>
            <ul className="pm-guide-items">
              <li>
                Only when Phantom Mock is enabled (the switch on the right of the tab bar), the
                rule’s group is on, and the rule itself is on.
              </li>
              <li>
                A group can also be limited to pages whose URL contains some text. This condition
                applies to mock rules only.
              </li>
              <li>
                Rules, groups and profiles are stored in this browser only. Use Settings › Export to
                back them up or share them.
              </li>
            </ul>
            <OpenButton label="Groups" onClick={() => onNavigate({ tab: 'groups' })} />
          </div>
        </>
      )}

      {section === 'start' && (
        <>
          <ol className="pm-guide-steps">
            <li>
              Create a rule: <strong>Rules › + New rule</strong>, or record real traffic in{' '}
              <strong>Capture</strong>, click a request and choose <strong>Create rule</strong>.
            </li>
            <li>
              Choose how to match: a method and a URL pattern (exact, contains, regex or template).
              Paste a real URL under <strong>Test against URL</strong> to check it.
            </li>
            <li>
              Set what to return: status code, an optional delay, Content-Type, body and headers.
              Then <strong>Save rule</strong>.
            </li>
            <li>
              Make sure Phantom Mock is enabled, reload the page, and watch the{' '}
              <strong>Hit Log</strong> to confirm the rule fired.
            </li>
          </ol>
          <div className="pm-guide-card">
            <strong>Find anything fast</strong>
            <ul className="pm-guide-items">
              <li>
                <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> opens Search from any tab. Type a tab or
                a task, e.g. “delay” or “export”, and press <kbd>Enter</kbd>.
              </li>
              <li>Every entry under Tabs & features has an Open → button that takes you there.</li>
            </ul>
            <OpenButton label="Search" onClick={() => onNavigate({ tab: 'search' })} />
          </div>
        </>
      )}

      {section === 'tabs' &&
        PANEL_TABS.filter((t) => t.key !== 'guide').map((t) => {
          const features = FEATURES.filter((f) => f.tab === t.key);
          return (
            <details key={t.key} className="pm-guide-card">
              <summary>
                <strong>{t.label}</strong> <span className="pm-guide-summary">{t.summary}</span>
              </summary>
              <ul className="pm-guide-items">
                {t.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {features.length > 0 && (
                <div className="pm-guide-features">
                  {features.map((f) => (
                    <div key={f.id} className="pm-guide-feature">
                      <div>
                        <div className="pm-guide-feature-title">{f.title}</div>
                        <div className="pm-hint">{f.description}</div>
                      </div>
                      <OpenButton
                        label={f.title}
                        onClick={() =>
                          onNavigate(f.anchor ? { tab: f.tab, anchor: f.anchor } : { tab: f.tab })
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
              <OpenButton label={t.label} onClick={() => onNavigate({ tab: t.key })} />
            </details>
          );
        })}

      {section === 'limits' && (
        <>
          <div className="pm-guide-card">
            <strong>What mock rules can’t reach</strong>
            <ul className="pm-guide-items">
              <li>
                Only <code>fetch</code> and <code>XMLHttpRequest</code> calls from the page itself.
                Page navigations, images, scripts, WebSockets, EventSource and{' '}
                <code>sendBeacon</code> are not mocked.
              </li>
              <li>Requests made inside Web Workers, Service Workers or iframes are not mocked.</li>
              <li>
                Only http and https pages. Browser pages such as <code>chrome://</code> and the
                Chrome Web Store can’t be mocked.
              </li>
              <li>
                Mocked XHR responses are returned as text, so <code>responseType</code> values such
                as <code>blob</code> aren’t honoured.
              </li>
            </ul>
          </div>
          <div className="pm-guide-card">
            <strong>Header rules</strong>
            <ul className="pm-guide-items">
              <li>Header rules ignore a group’s page condition (a Chrome limitation).</li>
              <li>
                For <code>exact</code> and <code>contains</code>, Chrome treats <code>*</code>,{' '}
                <code>^</code> and <code>|</code> as special characters. Regex and template patterns
                use Chrome’s regex engine, which doesn’t support every JavaScript feature.
              </li>
            </ul>
          </div>
          <div className="pm-guide-card">
            <strong>Tips</strong>
            <ul className="pm-guide-items">
              <li>
                Storage, Cookies and Capture need the panel open inside DevTools. They don’t work
                when it is opened as a browser tab from the popup.
              </li>
              <li>
                A rule isn’t firing? Check the master switch and its group, test the pattern in the
                Editor, and make sure “Log overridden requests to the Hit Log panel” is ticked.
              </li>
              <li>
                Capture keeps the latest 100 requests. Use its filters to keep out noise such as
                images and CORS preflights.
              </li>
            </ul>
            <OpenButton label="Hit Log" onClick={() => onNavigate({ tab: 'hits' })} />
          </div>
        </>
      )}
    </div>
  );
}

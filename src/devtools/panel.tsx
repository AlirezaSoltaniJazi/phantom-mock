import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { createRoot } from 'react-dom/client';
import { useAppState } from './state-hook';
import { RulesTable } from './components/RulesTable';
import { GroupsTable } from './components/GroupsTable';
import { RuleEditor } from './components/RuleEditor';
import { HitLog } from './components/HitLog';
import { DnrDebug } from './components/DnrDebug';
import { StorageTab } from './components/StorageTab';
import { StorageEditor } from './components/StorageEditor';
import { CookiesTab } from './components/CookiesTab';
import { CookiesEditor } from './components/CookiesEditor';
import { Settings } from './components/Settings';
import { SearchTab } from './components/SearchTab';
import { GuideTab } from './components/GuideTab';
import { Capture } from './capture/Capture';
import { useCapture } from './capture/use-capture';
import type { Group, Rule } from '@/shared/types';
import type { StorageProfile, CookieProfile } from '@/shared/types';
import { STORAGE_KEYS } from '@/shared/constants';
import { usePrefs, applyFontSizeVar } from '@/shared/use-prefs';
import { newId } from '@/utils/id';
import { PANEL_TABS } from '@/shared/panel-tabs';
import type { PanelTabKey } from '@/shared/panel-tabs';
import type { NavTarget } from '@/shared/search';
import { isSearchShortcut } from './keyboard';
import './styles.css';

function App(): JSX.Element {
  const { state, error, mutate } = useAppState();
  const { prefs, setPrefs, fontSizePx } = usePrefs();
  const [tab, setTab] = useState<PanelTabKey>('rules');
  const [editing, setEditing] = useState<Rule | null>(null);
  const [editingProfile, setEditingProfile] = useState<StorageProfile | null>(null);
  const [editingCookieProfile, setEditingCookieProfile] = useState<CookieProfile | null>(null);
  const [captureFilter, setCaptureFilter] = useState('');
  const [recording, setRecording] = useState(true);
  // Section to scroll to once the target tab has rendered (Search / Guide).
  // A ref, consumed by the effect below; `navSeq` is what re-runs that effect,
  // so jumping to a section of the tab you're already on still scrolls.
  const pendingAnchor = useRef<string | null>(null);
  const [navSeq, setNavSeq] = useState(0);
  // Bumped by Ctrl/⌘ + K so an already-open Search tab refocuses its box.
  const [searchFocus, setSearchFocus] = useState(0);
  const capture = useCapture({
    hostFilter: captureFilter,
    recording,
    filters: prefs.captureFilters,
  });

  useEffect(() => {
    applyFontSizeVar(document.documentElement, fontSizePx);
  }, [fontSizePx]);

  // Every way of opening a tab (nav, Search, Guide) goes through here, so the
  // editor tabs always open on a fresh, empty form.
  const openTab = useCallback((next: PanelTabKey): void => {
    if (next === 'editor') setEditing(null);
    if (next === 'storage-editor') setEditingProfile(null);
    if (next === 'cookies-editor') setEditingCookieProfile(null);
    setTab(next);
  }, []);

  const navigate = useCallback(
    (target: NavTarget): void => {
      pendingAnchor.current = target.anchor ?? null;
      openTab(target.tab);
      setNavSeq((n) => n + 1);
    },
    [openTab]
  );

  // Scroll to and briefly highlight the requested section after the tab renders.
  useEffect(() => {
    const anchor = pendingAnchor.current;
    pendingAnchor.current = null;
    if (!anchor) return undefined;
    const el = document.getElementById(anchor);
    if (!el) return undefined;
    el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    el.classList.add('pm-flash');
    const timer = window.setTimeout(() => el.classList.remove('pm-flash'), 1600);
    return () => {
      window.clearTimeout(timer);
      el.classList.remove('pm-flash');
    };
  }, [navSeq]);

  // Ctrl/⌘ + K opens Search from any tab.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (!isSearchShortcut(e)) return;
      e.preventDefault();
      setTab('search');
      setSearchFocus((n) => n + 1);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Pull the persisted recording flag once on mount so the toggle reflects the
  // state devtools.ts is actually using.
  useEffect(() => {
    void chrome.storage.session
      .get(STORAGE_KEYS.CAPTURE_RECORDING)
      .then((r) => {
        const v = r[STORAGE_KEYS.CAPTURE_RECORDING];
        if (typeof v === 'boolean') setRecording(v);
      })
      .catch(() => undefined);
  }, []);

  if (error) return <div style={{ padding: 16, color: 'var(--danger)' }}>Error: {error}</div>;
  if (!state) return <div style={{ padding: 16 }}>Loading…</div>;

  function startEdit(rule: Rule): void {
    setEditing(rule);
    setTab('editor');
  }

  async function save(rule: Rule): Promise<void> {
    await mutate({ kind: 'upsertRule', rule });
    setEditing(null);
    setTab('rules');
  }

  async function createGroup(name: string): Promise<Group> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Group name is required');
    const group: Group = {
      id: newId('grp'),
      name: trimmed,
      enabled: true,
      order: state?.groups.length ?? 0,
    };
    await mutate({ kind: 'upsertGroup', group });
    return group;
  }

  return (
    <div className="pm-app">
      <div className="pm-tabs">
        {PANEL_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`pm-tab ${tab === t.key ? 'is-active' : ''}`}
            aria-current={tab === t.key ? 'page' : undefined}
            title={t.key === 'search' ? `${t.summary} (Ctrl/⌘ + K)` : t.summary}
            onClick={() => openTab(t.key)}
          >
            {t.label}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <label
          className="pm-checkbox"
          style={{ marginRight: 12, display: 'inline-flex', gap: 8, alignItems: 'center' }}
        >
          <input
            type="checkbox"
            className="pm-toggle"
            checked={state.masterEnabled}
            onChange={(e) => mutate({ kind: 'setMasterEnabled', enabled: e.target.checked })}
          />
          Phantom Mock {state.masterEnabled ? 'enabled' : 'disabled'}
        </label>
      </div>
      {state.masterEnabled ? null : (
        // Rules silently do nothing while the master switch is off, which reads
        // like a bug, so say so on every tab, above the scrolling content.
        <div className="pm-off-banner" role="status">
          <span>
            <strong>Phantom Mock is off.</strong> No rules are applied, so requests reach the real
            server.
          </span>
          <button
            type="button"
            className="pm-btn"
            onClick={() => void mutate({ kind: 'setMasterEnabled', enabled: true })}
          >
            Turn on
          </button>
        </div>
      )}
      <div className="pm-content">
        {tab === 'rules' ? <RulesTable state={state} onEdit={startEdit} mutate={mutate} /> : null}
        {tab === 'groups' ? (
          <GroupsTable state={state} mutate={mutate} prefs={prefs} setPrefs={setPrefs} />
        ) : null}
        {tab === 'editor' ? (
          <RuleEditor
            key={editing?.id ?? 'new'}
            initial={editing}
            groups={state.groups}
            onCreateGroup={createGroup}
            onSave={(rule) => void save(rule)}
            onCancel={() => {
              setEditing(null);
              setTab('rules');
            }}
            onDelete={
              editing
                ? () => {
                    void mutate({ kind: 'deleteRule', ruleId: editing.id });
                    setEditing(null);
                    setTab('rules');
                  }
                : undefined
            }
          />
        ) : null}
        {tab === 'storage' ? (
          <StorageTab
            state={state}
            mutate={mutate}
            prefs={prefs}
            setPrefs={setPrefs}
            onEdit={(profile) => {
              setEditingProfile(profile);
              setTab('storage-editor');
            }}
            onNew={() => {
              setEditingProfile(null);
              setTab('storage-editor');
            }}
          />
        ) : null}
        {tab === 'storage-editor' ? (
          <StorageEditor
            key={editingProfile?.id ?? 'new'}
            initial={editingProfile}
            onSave={(profile) => {
              void mutate({ kind: 'upsertStorageProfile', profile });
              setEditingProfile(null);
              setTab('storage');
            }}
            onCancel={() => {
              setEditingProfile(null);
              setTab('storage');
            }}
            {...(editingProfile
              ? {
                  onDelete: () => {
                    void mutate({
                      kind: 'deleteStorageProfile',
                      profileId: editingProfile.id,
                    });
                    setEditingProfile(null);
                    setTab('storage');
                  },
                }
              : {})}
          />
        ) : null}
        {tab === 'cookies' ? (
          <CookiesTab
            state={state}
            mutate={mutate}
            prefs={prefs}
            setPrefs={setPrefs}
            onEdit={(profile) => {
              setEditingCookieProfile(profile);
              setTab('cookies-editor');
            }}
            onNew={() => {
              setEditingCookieProfile(null);
              setTab('cookies-editor');
            }}
          />
        ) : null}
        {tab === 'cookies-editor' ? (
          <CookiesEditor
            key={editingCookieProfile?.id ?? 'new'}
            initial={editingCookieProfile}
            onSave={(profile) => {
              void mutate({ kind: 'upsertCookieProfile', profile });
              setEditingCookieProfile(null);
              setTab('cookies');
            }}
            onCancel={() => {
              setEditingCookieProfile(null);
              setTab('cookies');
            }}
            {...(editingCookieProfile
              ? {
                  onDelete: () => {
                    void mutate({
                      kind: 'deleteCookieProfile',
                      profileId: editingCookieProfile.id,
                    });
                    setEditingCookieProfile(null);
                    setTab('cookies');
                  },
                }
              : {})}
          />
        ) : null}
        {tab === 'hits' ? <HitLog /> : null}
        {tab === 'debug' ? <DnrDebug /> : null}
        {tab === 'capture' ? (
          <Capture
            groups={state.groups}
            mutate={mutate}
            onCreateGroup={createGroup}
            hostFilter={captureFilter}
            setHostFilter={setCaptureFilter}
            recording={recording}
            setRecording={setRecording}
            entries={capture.entries}
            totalCaptured={capture.totalCaptured}
            clear={capture.clear}
            importFromNetworkLog={capture.importFromNetworkLog}
            reloadInspectedPage={capture.reloadInspectedPage}
            prefs={prefs}
            setPrefs={setPrefs}
          />
        ) : null}
        {tab === 'settings' ? (
          <Settings state={state} mutate={mutate} prefs={prefs} setPrefs={setPrefs} />
        ) : null}
        {tab === 'search' ? <SearchTab onNavigate={navigate} focusSignal={searchFocus} /> : null}
        {tab === 'guide' ? <GuideTab onNavigate={navigate} /> : null}
      </div>
    </div>
  );
}

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<App />);
}

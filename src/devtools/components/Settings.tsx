import { useMemo, useRef, useState, type JSX } from 'react';
import {
  applyImport,
  applyImportWithResolutions,
  buildSelectiveExportBundle,
  detectConflicts,
  filterBundle,
  parseExportBundle,
  type ConflictResolution,
  type ImportConflicts,
  type ImportResolutions,
} from '@/shared/import-export';
import {
  FONT_SIZE_PX,
  clampFontSize,
  type AppState,
  type CookieProfile,
  type ExportBundle,
  type FontSizeMode,
  type Group,
  type ImportStrategy,
  type Rule,
  type StorageProfile,
  type UIPreferences,
} from '@/shared/types';
import { sendMessage, type StateMutation } from '@/shared/messages';
import { MESSAGE_TYPES } from '@/shared/constants';
import { defaultAppState } from '@/shared/default-state';
import { SETTINGS_ANCHORS } from '@/shared/panel-tabs';

interface Props {
  state: AppState;
  mutate: (mutation: StateMutation) => Promise<void>;
  prefs: UIPreferences;
  setPrefs: (next: UIPreferences) => Promise<void>;
}

export function Settings({ state, mutate, prefs, setPrefs }: Props): JSX.Element {
  return (
    <div className="pm-form" style={{ maxWidth: 820 }}>
      <Appearance prefs={prefs} setPrefs={setPrefs} />
      <Notifications prefs={prefs} setPrefs={setPrefs} />
      <ExportPanel state={state} />
      <ImportPanel state={state} mutate={mutate} />
      <DangerZone mutate={mutate} />
      <About />
    </div>
  );
}

function DangerZone({
  mutate,
}: {
  mutate: (mutation: StateMutation) => Promise<void>;
}): JSX.Element {
  const [done, setDone] = useState(false);

  async function resetAll(): Promise<void> {
    const ok = window.confirm(
      'Reset all data?\n\n' +
        'This permanently deletes every rule, group, storage profile, and cookie ' +
        'profile, and clears the hit log. Appearance & notification preferences are ' +
        'kept.\n\nThis cannot be undone — export a backup first if you need one.'
    );
    if (!ok) return;
    setDone(false);
    await mutate({ kind: 'replaceState', state: defaultAppState() });
    // Logs live outside AppState — clear them too. Best-effort; ignore failures.
    await Promise.allSettled([
      sendMessage({ type: MESSAGE_TYPES.CLEAR_HIT_LOG }),
      sendMessage({ type: MESSAGE_TYPES.CLEAR_DNR_MATCH_LOG }),
    ]);
    setDone(true);
  }

  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.danger}>
      <legend>Danger zone</legend>
      <div className="pm-field">
        <span style={{ color: 'var(--fg-muted)' }}>
          Permanently delete all rules, groups, storage profiles, and cookie profiles, and clear the
          hit log. Your appearance &amp; notification preferences are kept. Consider exporting a
          backup above first.
        </span>
        <div className="pm-row" style={{ marginTop: 8 }}>
          <button type="button" className="pm-btn danger" onClick={() => void resetAll()}>
            Reset all data
          </button>
          {done ? <span style={{ color: 'var(--ok)' }}>All data has been reset.</span> : null}
        </div>
      </div>
    </fieldset>
  );
}

function About(): JSX.Element {
  // The extension reads its own version from the manifest at runtime — no
  // build-time injection needed. The name also reveals which build is loaded:
  // "Phantom Mock" (store/packed) vs "Phantom Mock - Local" (unpacked dev build).
  const manifest = chrome.runtime?.getManifest?.();
  const name = manifest?.name ?? 'Phantom Mock';
  const version = manifest?.version ?? 'unknown';
  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.about}>
      <legend>About</legend>
      <div className="pm-field">
        <span style={{ color: 'var(--fg-muted)' }}>
          {name} · v{version}
        </span>
      </div>
    </fieldset>
  );
}

function Appearance({
  prefs,
  setPrefs,
}: {
  prefs: UIPreferences;
  setPrefs: (next: UIPreferences) => Promise<void>;
}): JSX.Element {
  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.appearance}>
      <legend>Appearance</legend>
      <div className="pm-field">
        <label>Font size</label>
        <div className="pm-row" style={{ gap: 6 }}>
          {(['small', 'normal', 'big', 'custom'] as FontSizeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`pm-btn secondary ${prefs.fontSizeMode === mode ? 'is-active' : ''}`}
              onClick={() => void setPrefs({ ...prefs, fontSizeMode: mode })}
            >
              {mode === 'custom'
                ? `Custom (${prefs.fontSizeCustomPx}px)`
                : `${mode[0]?.toUpperCase()}${mode.slice(1)} (${FONT_SIZE_PX[mode as 'small' | 'normal' | 'big']}px)`}
            </button>
          ))}
        </div>
        {prefs.fontSizeMode === 'custom' ? (
          <div className="pm-row" style={{ marginTop: 8 }}>
            <label style={{ minWidth: 120 }}>Custom size (10–24px)</label>
            <input
              type="number"
              min={10}
              max={24}
              value={prefs.fontSizeCustomPx}
              onChange={(e) =>
                void setPrefs({
                  ...prefs,
                  fontSizeCustomPx: clampFontSize(Number(e.target.value)),
                })
              }
              style={{ width: 80 }}
            />
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

function Notifications({
  prefs,
  setPrefs,
}: {
  prefs: UIPreferences;
  setPrefs: (next: UIPreferences) => Promise<void>;
}): JSX.Element {
  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.notifications}>
      <legend>Notifications</legend>
      <label className="pm-checkbox">
        <input
          type="checkbox"
          checked={prefs.showToast}
          onChange={(e) => void setPrefs({ ...prefs, showToast: e.target.checked })}
        />
        Show a small in-page toast when a mock rule fires (truncated to 20 characters)
      </label>
    </fieldset>
  );
}

type ExportSelectionState = {
  groups: Set<string>;
  rules: Set<string>;
  storageProfiles: Set<string>;
  cookieProfiles: Set<string>;
};

function ExportPanel({ state }: { state: AppState }): JSX.Element {
  const [selection, setSelection] = useState<ExportSelectionState>(() => allSelected(state));
  const [error, setError] = useState<string | null>(null);

  function toggleAll(): void {
    const everythingOn =
      selection.rules.size === state.rules.length &&
      selection.storageProfiles.size === state.storageProfiles.length &&
      selection.cookieProfiles.size === state.cookieProfiles.length;
    if (everythingOn) {
      setSelection({
        groups: new Set(),
        rules: new Set(),
        storageProfiles: new Set(),
        cookieProfiles: new Set(),
      });
    } else {
      setSelection(allSelected(state));
    }
  }

  function toggleGroup(g: Group): void {
    const rulesInGroup = state.rules.filter((r) => r.groupId === g.id).map((r) => r.id);
    const allOn = rulesInGroup.every((id) => selection.rules.has(id));
    const nextRules = new Set(selection.rules);
    const nextGroups = new Set(selection.groups);
    if (allOn) {
      for (const id of rulesInGroup) nextRules.delete(id);
      nextGroups.delete(g.id);
    } else {
      for (const id of rulesInGroup) nextRules.add(id);
      nextGroups.add(g.id);
    }
    setSelection({ ...selection, groups: nextGroups, rules: nextRules });
  }

  function toggleRule(r: Rule): void {
    const nextRules = new Set(selection.rules);
    if (nextRules.has(r.id)) nextRules.delete(r.id);
    else nextRules.add(r.id);
    setSelection({ ...selection, rules: nextRules });
  }

  function toggleProfile(p: StorageProfile): void {
    const next = new Set(selection.storageProfiles);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setSelection({ ...selection, storageProfiles: next });
  }

  function toggleAllProfiles(): void {
    const allOn = selection.storageProfiles.size === state.storageProfiles.length;
    setSelection({
      ...selection,
      storageProfiles: allOn ? new Set() : new Set(state.storageProfiles.map((p) => p.id)),
    });
  }

  function toggleCookieProfile(p: CookieProfile): void {
    const next = new Set(selection.cookieProfiles);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setSelection({ ...selection, cookieProfiles: next });
  }

  function toggleAllCookieProfiles(): void {
    const allOn = selection.cookieProfiles.size === state.cookieProfiles.length;
    setSelection({
      ...selection,
      cookieProfiles: allOn ? new Set() : new Set(state.cookieProfiles.map((p) => p.id)),
    });
  }

  function downloadSelection(): void {
    if (
      selection.rules.size === 0 &&
      selection.groups.size === 0 &&
      selection.storageProfiles.size === 0 &&
      selection.cookieProfiles.size === 0
    ) {
      setError('Select at least one rule, group, storage profile, or cookie profile to export.');
      return;
    }
    setError(null);
    const bundle = buildSelectiveExportBundle(state, {
      groupIds: selection.groups,
      ruleIds: selection.rules,
      storageProfileIds: selection.storageProfiles,
      cookieProfileIds: selection.cookieProfiles,
    });
    // YYYYMMDD-HHMMSS (UTC) so repeat exports on the same day don't collide
    // (which is what produces the browser's "… (1).json" suffix).
    const iso = new Date().toISOString();
    const stamp = `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 19).replace(/:/g, '')}`;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `phantom-mock-rules-${stamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const totalRules = state.rules.length;
  const totalProfiles = state.storageProfiles.length;
  const totalCookieProfiles = state.cookieProfiles.length;
  const selectedRules = selection.rules.size;
  const selectedProfiles = selection.storageProfiles.size;
  const selectedCookieProfiles = selection.cookieProfiles.size;
  const everythingOn =
    selectedRules === totalRules &&
    selectedProfiles === totalProfiles &&
    selectedCookieProfiles === totalCookieProfiles;

  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.export}>
      <legend>Export</legend>
      <div className="pm-toolbar pm-toolbar-tight">
        <button type="button" className="pm-btn secondary" onClick={toggleAll}>
          {everythingOn ? 'Deselect all' : 'Select all'}
        </button>
        <span style={{ color: 'var(--fg-muted)' }}>
          {selectedRules}/{totalRules} rule{totalRules === 1 ? '' : 's'}
          {totalProfiles > 0
            ? ` · ${selectedProfiles}/${totalProfiles} profile${totalProfiles === 1 ? '' : 's'}`
            : ''}
          {totalCookieProfiles > 0
            ? ` · ${selectedCookieProfiles}/${totalCookieProfiles} cookie${totalCookieProfiles === 1 ? '' : 's'}`
            : ''}
        </span>
        <div style={{ flex: 1 }} />
        <button type="button" className="pm-btn" onClick={downloadSelection}>
          Export selected
        </button>
      </div>
      <SelectionTree
        state={state}
        selection={selection}
        onToggleGroup={toggleGroup}
        onToggleRule={toggleRule}
        onToggleProfile={toggleProfile}
        onToggleAllProfiles={toggleAllProfiles}
        onToggleCookieProfile={toggleCookieProfile}
        onToggleAllCookieProfiles={toggleAllCookieProfiles}
      />
      {error ? <div className="pm-error">{error}</div> : null}
    </fieldset>
  );
}

function ImportPanel({
  state,
  mutate,
}: {
  state: AppState;
  mutate: (mutation: StateMutation) => Promise<void>;
}): JSX.Element {
  const [strategy, setStrategy] = useState<ImportStrategy>('merge-by-id');
  const [bundle, setBundle] = useState<ExportBundle | null>(null);
  const [selection, setSelection] = useState<ExportSelectionState | null>(null);
  const [conflicts, setConflicts] = useState<ImportConflicts | null>(null);
  const [resolutions, setResolutions] = useState<ImportResolutions>(() => ({
    rules: new Map(),
    groups: new Map(),
    storageProfiles: new Map(),
    cookieProfiles: new Map(),
  }));
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function chooseFile(file: File): Promise<void> {
    setError(null);
    setInfo(null);
    const text = await file.text();
    const parsed = parseExportBundle(text);
    if (!parsed.ok) {
      setError(parsed.error);
      setBundle(null);
      setSelection(null);
      setConflicts(null);
      return;
    }
    setBundle(parsed.value);
    setSelection({
      groups: new Set(parsed.value.groups.map((g) => g.id)),
      rules: new Set(parsed.value.rules.map((r) => r.id)),
      storageProfiles: new Set((parsed.value.storageProfiles ?? []).map((p) => p.id)),
      cookieProfiles: new Set((parsed.value.cookieProfiles ?? []).map((p) => p.id)),
    });
    const conf = detectConflicts(state, parsed.value);
    setConflicts(conf);
    // Default every conflict to "overwrite" (matches the legacy merge-by-id
    // behaviour). The user can flip individual conflicts to "rename".
    setResolutions({
      rules: new Map([...conf.ruleIds].map((id) => [id, 'overwrite' as const])),
      groups: new Map([...conf.groupIds].map((id) => [id, 'overwrite' as const])),
      storageProfiles: new Map([...conf.storageProfileIds].map((id) => [id, 'overwrite' as const])),
      cookieProfiles: new Map([...conf.cookieProfileIds].map((id) => [id, 'overwrite' as const])),
    });
  }

  function setRuleResolution(ruleId: string, res: ConflictResolution): void {
    setResolutions((prev) => ({ ...prev, rules: new Map(prev.rules).set(ruleId, res) }));
  }

  function setProfileResolution(profileId: string, res: ConflictResolution): void {
    setResolutions((prev) => ({
      ...prev,
      storageProfiles: new Map(prev.storageProfiles).set(profileId, res),
    }));
  }

  function setCookieProfileResolution(profileId: string, res: ConflictResolution): void {
    setResolutions((prev) => ({
      ...prev,
      cookieProfiles: new Map(prev.cookieProfiles).set(profileId, res),
    }));
  }

  function toggleGroup(g: Group): void {
    if (!bundle || !selection) return;
    const inGroup = bundle.rules.filter((r) => r.groupId === g.id).map((r) => r.id);
    const allOn = inGroup.every((id) => selection.rules.has(id));
    const nextRules = new Set(selection.rules);
    const nextGroups = new Set(selection.groups);
    if (allOn) {
      for (const id of inGroup) nextRules.delete(id);
      nextGroups.delete(g.id);
    } else {
      for (const id of inGroup) nextRules.add(id);
      nextGroups.add(g.id);
    }
    setSelection({ ...selection, groups: nextGroups, rules: nextRules });
  }

  function toggleRule(r: Rule): void {
    if (!selection) return;
    const next = new Set(selection.rules);
    if (next.has(r.id)) next.delete(r.id);
    else next.add(r.id);
    setSelection({ ...selection, rules: next });
  }

  function toggleProfile(p: StorageProfile): void {
    if (!selection) return;
    const next = new Set(selection.storageProfiles);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setSelection({ ...selection, storageProfiles: next });
  }

  function toggleAllProfiles(): void {
    if (!selection || !bundle) return;
    const profiles = bundle.storageProfiles ?? [];
    const allOn = selection.storageProfiles.size === profiles.length;
    setSelection({
      ...selection,
      storageProfiles: allOn ? new Set() : new Set(profiles.map((p) => p.id)),
    });
  }

  function toggleCookieProfile(p: CookieProfile): void {
    if (!selection) return;
    const next = new Set(selection.cookieProfiles);
    if (next.has(p.id)) next.delete(p.id);
    else next.add(p.id);
    setSelection({ ...selection, cookieProfiles: next });
  }

  function toggleAllCookieProfiles(): void {
    if (!selection || !bundle) return;
    const profiles = bundle.cookieProfiles ?? [];
    const allOn = selection.cookieProfiles.size === profiles.length;
    setSelection({
      ...selection,
      cookieProfiles: allOn ? new Set() : new Set(profiles.map((p) => p.id)),
    });
  }

  async function performImport(): Promise<void> {
    if (!bundle || !selection) return;
    const filtered = filterBundle(bundle, {
      groupIds: selection.groups,
      ruleIds: selection.rules,
      storageProfileIds: selection.storageProfiles,
      cookieProfileIds: selection.cookieProfiles,
    });
    if (
      filtered.rules.length === 0 &&
      filtered.groups.length === 0 &&
      (filtered.storageProfiles?.length ?? 0) === 0 &&
      (filtered.cookieProfiles?.length ?? 0) === 0
    ) {
      setError('Select at least one rule, group, storage profile, or cookie profile to import.');
      return;
    }
    const next =
      strategy === 'merge-by-id'
        ? applyImportWithResolutions(state, filtered, resolutions)
        : applyImport(state, filtered, strategy);
    await mutate({ kind: 'replaceState', state: next });
    const renamedRules = [...resolutions.rules.values()].filter((r) => r === 'rename').length;
    const renamedProfiles = [...resolutions.storageProfiles.values()].filter(
      (r) => r === 'rename'
    ).length;
    const renamedCookieProfiles = [...resolutions.cookieProfiles.values()].filter(
      (r) => r === 'rename'
    ).length;
    const renameTotal = renamedRules + renamedProfiles + renamedCookieProfiles;
    const profileCount = filtered.storageProfiles?.length ?? 0;
    const cookieProfileCount = filtered.cookieProfiles?.length ?? 0;
    setInfo(
      `Imported ${filtered.rules.length} rule(s), ${filtered.groups.length} group(s), ${profileCount} storage profile(s), and ${cookieProfileCount} cookie profile(s)` +
        (strategy === 'merge-by-id' && renameTotal > 0
          ? ` (${renameTotal} renamed to avoid id conflict).`
          : '.')
    );
    setBundle(null);
    setSelection(null);
    setConflicts(null);
    setResolutions({
      rules: new Map(),
      groups: new Map(),
      storageProfiles: new Map(),
      cookieProfiles: new Map(),
    });
    if (fileRef.current) fileRef.current.value = '';
  }

  const previewState = useMemo<AppState | null>(() => {
    if (!bundle) return null;
    return {
      schemaVersion: 1,
      masterEnabled: state.masterEnabled,
      groups: bundle.groups,
      rules: bundle.rules,
      storageProfiles: bundle.storageProfiles ?? [],
      cookieProfiles: bundle.cookieProfiles ?? [],
    };
  }, [bundle, state.masterEnabled]);

  return (
    <fieldset className="pm-fieldset" id={SETTINGS_ANCHORS.import}>
      <legend>Import</legend>
      <div className="pm-field">
        <label>Merge strategy</label>
        <select value={strategy} onChange={(e) => setStrategy(e.target.value as ImportStrategy)}>
          <option value="replace">Replace all</option>
          <option value="merge-by-id">Merge by id (overwrite duplicates)</option>
          <option value="append-as-new">Append as new (fresh ids)</option>
        </select>
      </div>
      <div className="pm-field">
        <label>Choose a Phantom Mock JSON file</label>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void chooseFile(file);
          }}
        />
      </div>
      {previewState && selection ? (
        <>
          <div className="pm-toolbar pm-toolbar-tight">
            <span style={{ color: 'var(--fg-muted)' }}>
              {selection.rules.size}/{bundle?.rules.length ?? 0} rule
              {(bundle?.rules.length ?? 0) === 1 ? '' : 's'}
              {(bundle?.storageProfiles?.length ?? 0) > 0
                ? ` · ${selection.storageProfiles.size}/${bundle?.storageProfiles?.length ?? 0} profile${(bundle?.storageProfiles?.length ?? 0) === 1 ? '' : 's'}`
                : ''}
              {(bundle?.cookieProfiles?.length ?? 0) > 0
                ? ` · ${selection.cookieProfiles.size}/${bundle?.cookieProfiles?.length ?? 0} cookie${(bundle?.cookieProfiles?.length ?? 0) === 1 ? '' : 's'}`
                : ''}
            </span>
            <div style={{ flex: 1 }} />
            <button type="button" className="pm-btn" onClick={() => void performImport()}>
              Import selected
            </button>
          </div>
          <SelectionTree
            state={previewState}
            selection={selection}
            onToggleGroup={toggleGroup}
            onToggleRule={toggleRule}
            onToggleProfile={toggleProfile}
            onToggleAllProfiles={toggleAllProfiles}
            onToggleCookieProfile={toggleCookieProfile}
            onToggleAllCookieProfiles={toggleAllCookieProfiles}
            conflicts={strategy === 'merge-by-id' ? conflicts : null}
            resolutions={resolutions}
            onSetRuleResolution={setRuleResolution}
            onSetProfileResolution={setProfileResolution}
            onSetCookieProfileResolution={setCookieProfileResolution}
          />
        </>
      ) : null}
      {error ? <div className="pm-error">{error}</div> : null}
      {info ? <div style={{ color: 'var(--ok)' }}>{info}</div> : null}
    </fieldset>
  );
}

interface SelectionTreeProps {
  state: AppState;
  selection: ExportSelectionState;
  onToggleGroup: (g: Group) => void;
  onToggleRule: (r: Rule) => void;
  onToggleProfile: (p: StorageProfile) => void;
  onToggleAllProfiles: () => void;
  onToggleCookieProfile: (p: CookieProfile) => void;
  onToggleAllCookieProfiles: () => void;
  conflicts?: ImportConflicts | null;
  resolutions?: ImportResolutions;
  onSetRuleResolution?: (ruleId: string, res: ConflictResolution) => void;
  onSetProfileResolution?: (profileId: string, res: ConflictResolution) => void;
  onSetCookieProfileResolution?: (profileId: string, res: ConflictResolution) => void;
}

function SelectionTree({
  state,
  selection,
  onToggleGroup,
  onToggleRule,
  onToggleProfile,
  onToggleAllProfiles,
  onToggleCookieProfile,
  onToggleAllCookieProfiles,
  conflicts,
  resolutions,
  onSetRuleResolution,
  onSetProfileResolution,
  onSetCookieProfileResolution,
}: SelectionTreeProps): JSX.Element {
  const groups = [...state.groups].sort((a, b) => a.order - b.order);
  const profiles = state.storageProfiles;
  const allProfilesOn =
    profiles.length > 0 && profiles.every((p) => selection.storageProfiles.has(p.id));
  const cookieProfiles = state.cookieProfiles;
  const allCookieProfilesOn =
    cookieProfiles.length > 0 && cookieProfiles.every((p) => selection.cookieProfiles.has(p.id));
  return (
    <div className="pm-selection-tree">
      {groups.map((g) => {
        const rules = state.rules.filter((r) => r.groupId === g.id);
        const allOn = rules.length > 0 && rules.every((r) => selection.rules.has(r.id));
        const groupConflict = conflicts?.groupIds.has(g.id) ?? false;
        return (
          <div key={g.id} className="pm-selection-group">
            <label className="pm-checkbox">
              <input
                type="checkbox"
                checked={allOn}
                ref={(el) => {
                  if (!el) return;
                  el.indeterminate = !allOn && rules.some((r) => selection.rules.has(r.id));
                }}
                onChange={() => onToggleGroup(g)}
              />
              <strong>{g.name}</strong>
              <span style={{ color: 'var(--fg-muted)' }}> · {rules.length}</span>
              {groupConflict ? (
                <span
                  className="pm-conflict-hint"
                  title="A group with this ID already exists — imported rules will land in your existing group; the existing group's name and settings are not changed."
                >
                  · merging into existing group
                </span>
              ) : null}
            </label>
            <div style={{ paddingLeft: 24 }}>
              {rules.length === 0 ? (
                <em style={{ color: 'var(--fg-muted)' }}>No rules.</em>
              ) : (
                rules.map((r) => {
                  const ruleConflict = conflicts?.ruleIds.has(r.id) ?? false;
                  const ruleResolution = resolutions?.rules.get(r.id);
                  return (
                    <div key={r.id} className="pm-selection-rule-wrap">
                      <label className="pm-checkbox" style={{ display: 'flex' }}>
                        <input
                          type="checkbox"
                          checked={selection.rules.has(r.id)}
                          onChange={() => onToggleRule(r)}
                        />
                        <span className={`pm-badge ${r.action.kind}`}>
                          {r.action.kind.toUpperCase()}
                        </span>
                        <span className="pm-method" style={{ marginLeft: 6 }}>
                          {r.match.method}
                        </span>
                        <span style={{ marginLeft: 6, flex: 1 }} title={r.match.urlPattern}>
                          <strong>{r.name}</strong>
                          <br />
                          <small style={{ color: 'var(--fg-muted)' }}>
                            {r.match.urlMatchType}: {r.match.urlPattern}
                          </small>
                        </span>
                      </label>
                      {ruleConflict && onSetRuleResolution ? (
                        <div className="pm-conflict-row">
                          <span className="pm-conflict-badge">⚠ already exists</span>
                          <ConflictRadio
                            name={`rule-${r.id}`}
                            resolution={ruleResolution}
                            onChange={(res) => onSetRuleResolution(r.id, res)}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}

      {profiles.length > 0 ? (
        <div className="pm-selection-group">
          <label className="pm-checkbox">
            <input
              type="checkbox"
              checked={allProfilesOn}
              ref={(el) => {
                if (!el) return;
                el.indeterminate =
                  !allProfilesOn && profiles.some((p) => selection.storageProfiles.has(p.id));
              }}
              onChange={onToggleAllProfiles}
            />
            <strong>Storage profiles</strong>
            <span style={{ color: 'var(--fg-muted)' }}> · {profiles.length}</span>
          </label>
          <div style={{ paddingLeft: 24 }}>
            {profiles.map((p) => {
              const profileConflict = conflicts?.storageProfileIds.has(p.id) ?? false;
              const profileResolution = resolutions?.storageProfiles.get(p.id);
              return (
                <div key={p.id} className="pm-selection-rule-wrap">
                  <label className="pm-checkbox" style={{ display: 'flex' }}>
                    <input
                      type="checkbox"
                      checked={selection.storageProfiles.has(p.id)}
                      onChange={() => onToggleProfile(p)}
                    />
                    <span className="pm-badge header">STORAGE</span>
                    <span style={{ marginLeft: 6, flex: 1 }} title={p.key}>
                      <strong>{p.name || '(unnamed)'}</strong>
                      <br />
                      <small style={{ color: 'var(--fg-muted)' }}>
                        {p.key} · {p.values.length} value{p.values.length === 1 ? '' : 's'}
                      </small>
                    </span>
                  </label>
                  {profileConflict && onSetProfileResolution ? (
                    <div className="pm-conflict-row">
                      <span className="pm-conflict-badge">⚠ already exists</span>
                      <ConflictRadio
                        name={`sprof-${p.id}`}
                        resolution={profileResolution}
                        onChange={(res) => onSetProfileResolution(p.id, res)}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {cookieProfiles.length > 0 ? (
        <div className="pm-selection-group">
          <label className="pm-checkbox">
            <input
              type="checkbox"
              checked={allCookieProfilesOn}
              ref={(el) => {
                if (!el) return;
                el.indeterminate =
                  !allCookieProfilesOn &&
                  cookieProfiles.some((p) => selection.cookieProfiles.has(p.id));
              }}
              onChange={onToggleAllCookieProfiles}
            />
            <strong>Cookie profiles</strong>
            <span style={{ color: 'var(--fg-muted)' }}> · {cookieProfiles.length}</span>
          </label>
          <div style={{ paddingLeft: 24 }}>
            {cookieProfiles.map((p) => {
              const profileConflict = conflicts?.cookieProfileIds.has(p.id) ?? false;
              const profileResolution = resolutions?.cookieProfiles.get(p.id);
              return (
                <div key={p.id} className="pm-selection-rule-wrap">
                  <label className="pm-checkbox" style={{ display: 'flex' }}>
                    <input
                      type="checkbox"
                      checked={selection.cookieProfiles.has(p.id)}
                      onChange={() => onToggleCookieProfile(p)}
                    />
                    <span className="pm-badge mock">COOKIE</span>
                    <span style={{ marginLeft: 6, flex: 1 }} title={p.cookieName}>
                      <strong>{p.name || '(unnamed)'}</strong>
                      <br />
                      <small style={{ color: 'var(--fg-muted)' }}>
                        {p.cookieName} · {p.values.length} value{p.values.length === 1 ? '' : 's'}
                      </small>
                    </span>
                  </label>
                  {profileConflict && onSetCookieProfileResolution ? (
                    <div className="pm-conflict-row">
                      <span className="pm-conflict-badge">⚠ already exists</span>
                      <ConflictRadio
                        name={`cprof-${p.id}`}
                        resolution={profileResolution}
                        onChange={(res) => onSetCookieProfileResolution(p.id, res)}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ConflictRadio({
  name,
  resolution,
  onChange,
}: {
  name: string;
  resolution: ConflictResolution | undefined;
  onChange: (res: ConflictResolution) => void;
}): JSX.Element {
  const value = resolution ?? 'overwrite';
  return (
    <span className="pm-conflict-radios" role="radiogroup">
      <label>
        <input
          type="radio"
          name={name}
          checked={value === 'overwrite'}
          onChange={() => onChange('overwrite')}
        />{' '}
        Overwrite
      </label>
      <label>
        <input
          type="radio"
          name={name}
          checked={value === 'rename'}
          onChange={() => onChange('rename')}
        />{' '}
        Rename as new
      </label>
    </span>
  );
}

function allSelected(state: AppState): ExportSelectionState {
  return {
    groups: new Set(state.groups.map((g) => g.id)),
    rules: new Set(state.rules.map((r) => r.id)),
    storageProfiles: new Set(state.storageProfiles.map((p) => p.id)),
    cookieProfiles: new Set(state.cookieProfiles.map((p) => p.id)),
  };
}

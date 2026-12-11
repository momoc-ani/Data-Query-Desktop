import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isTauri } from "@tauri-apps/api/core";
import { call } from "./api";

export const defaults = {
  showSchemas: true,
  showTableObjects: true,
  objectDefaultFont: true,
  objectFont: "-apple-system, Segoe UI, sans-serif",
  objectFontSize: 12,
  safeConfirm: true,
  askSaveQuery: true,
  askSaveTable: true,
  sqlPreview: true,
  startup: "objects",
  multipleTabs: false,
  alwaysTabs: true,
  completion: true,
  autoCompletion: true,
  selectFirst: true,
  hoverInfo: true,
  hoverDelay: 500,
  maxSqlMB: 10,
  lineNumbers: true,
  folding: true,
  brackets: true,
  highlighting: true,
  spaces: false,
  tabWidth: 2,
  wordWrap: false,
  editorDefaultFont: true,
  editorFont: "Menlo, Consolas, monospace",
  editorFontSize: 12,
  commonColor: "",
  backgroundColor: "",
  keywordColor: "#367fc5",
  commentColor: "#798477",
  stringColor: "#b35069",
  numberColor: "#619547",
  limitRecords: true,
  pageSize: 1000,
  autoApply: true,
  gridDefaultFont: true,
  gridFont: "-apple-system, Segoe UI, sans-serif",
  gridFontSize: 12,
  rowShading: 3,
  gridZoom: 100,
  pendingColor: "#d78b00",
  showAI: true,
  aiEnabled: false,
  aiEndpoint: "",
  aiModel: "",
  aiLanguage: "auto",
  queryAutosave: 30,
  externalEditor: "",
  logDirectory: "",
  historyLogging: true,
  diagnosticLogging: false,
  limitHistoryLogFiles: true,
  limitHistoryLogSize: true,
  limitDiagnosticLogFiles: true,
  limitDiagnosticLogSize: true,
  diagnosticLogFiles: 10,
  diagnosticLogSizeMB: 50,
  logFiles: 10,
  logSizeMB: 50,
  verifyCertificate: false,
  maxResultRows: 2000,
};
export type Preferences = typeof defaults;
interface Context {
  prefs: Preferences;
  set: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  reset: (keys: (keyof Preferences)[]) => void;
}
const PreferencesContext = createContext<Context | null>(null);

/** Load supported preferences with type checking to keep earlier versions compatible. */
function loadPreferences(): Preferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem("querydesk.preferences") ?? "{}",
    );
    // Carry the previous shared limits into both independent log groups on upgrade.
    const migrated = {
      ...saved,
      diagnosticLogFiles: saved.diagnosticLogFiles ?? saved.logFiles,
      diagnosticLogSizeMB: saved.diagnosticLogSizeMB ?? saved.logSizeMB,
    };
    const values = Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [
        key,
        typeof migrated[key] === typeof value ? migrated[key] : value,
      ]),
    ) as Preferences;
    const bounds: Partial<Record<keyof Preferences, [number, number]>> = {
      pageSize: [1, 10000],
      tabWidth: [1, 8],
      maxSqlMB: [1, 100],
      maxResultRows: [1, 100000],
      logFiles: [1, 100],
      diagnosticLogFiles: [1, 100],
      diagnosticLogSizeMB: [1, 1000],
      logSizeMB: [1, 1000],
      gridZoom: [75, 200],
      hoverDelay: [0, 5000],
      queryAutosave: [0, 3600],
      objectFontSize: [8, 36],
      editorFontSize: [8, 36],
      gridFontSize: [8, 36],
    };
    for (const [key, [min, max]] of Object.entries(bounds)) {
      const value = Number(values[key as keyof Preferences]);
      Object.assign(values, {
        [key]: Number.isFinite(value)
          ? Math.max(min, Math.min(max, value))
          : defaults[key as keyof Preferences],
      });
    }
    return values;
  } catch {
    return { ...defaults };
  }
}

/** Persist preferences and synchronize the backend options used by future connections and queries. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, update] = useState(loadPreferences);
  const pendingSync = useRef(Promise.resolve());
  useEffect(() => {
    localStorage.setItem("querydesk.preferences", JSON.stringify(prefs));
    if (!isTauri()) return;
    // Apply snapshots in order so rapid setting changes cannot restore an older snapshot.
    pendingSync.current = pendingSync.current
      .then(() => call<void>("set_preferences", { preferences: prefs }))
      .catch((error) => console.error("[preferences]", error));
  }, [prefs]);
  /** Update one preference immediately. */
  function set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    update((previous) => ({ ...previous, [key]: value }));
  }
  /** Restore only the settings shown on the selected settings page. */
  function reset(keys: (keyof Preferences)[]) {
    update((previous) => ({
      ...previous,
      ...Object.fromEntries(keys.map((key) => [key, defaults[key]])),
    }));
  }
  return (
    <PreferencesContext.Provider value={{ prefs, set, reset }}>
      {children}
    </PreferencesContext.Provider>
  );
}

/** Read the application preferences shared by settings and workspace components. */
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error("PreferencesProvider is missing");
  return context;
}

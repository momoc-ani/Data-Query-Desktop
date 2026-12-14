import { createRoot } from "react-dom/client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { confirm } from "@tauri-apps/plugin-dialog";
import {
  Workflow,
  ChartNoAxesColumn,
  Download,
  Upload,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Database,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  FunctionSquare,
  HardDrive,
  Info,
  LayoutGrid,
  List,
  Network,
  PanelLeft,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Star,
  Table2,
  Unplug,
  X,
} from "lucide-react";
import { call, drivers, type DbObject, type Profile, type Saved } from "./api";
import { initialLocale, translator, type Locale } from "./i18n";
import { MysqlOtherMenu, MysqlOtherObjects, type MysqlOtherKind } from "./MysqlOtherObjects";
import { WorkspaceTabStrip } from "./WorkspaceTabStrip";
import { ConnectionDialog } from "./ConnectionDialog";
import {
  QueryWorkspace,
  TableWorkspace,
  type ConnectionOption,
  type Tab,
} from "./WorkTabs";
import {
  installDesktopMenu,
  type DesktopMenuController,
  type DesktopMenuState,
  type MenuAction,
} from "./desktopMenu";
import { PreferencesProvider, usePreferences } from "./preferences";
import { Settings } from "./Settings";
import "./style.css";

const tools = [
  ["tables", Table2],
  ["views", Eye],
  ["functions", FunctionSquare],
  ["queries", FileText],
  ["backup", HardDrive],
  ["automation", Workflow],
  ["model", Network],
  ["bi", ChartNoAxesColumn],
] as const;
type Section = "tables" | "views" | "queries" | MysqlOtherKind;
type Theme = "system" | "light" | "dark";
interface Group {
  databases: string[];
  open: boolean;
}
interface Catalog extends ConnectionOption {
  profile: string;
  database: string;
}

/** Render and coordinate the connections, object browser, and independent workspace tabs. */
function App() {
  const { prefs } = usePreferences();
  const [locale, setLocale] = useState(initialLocale);
  const t = useMemo(() => translator(locale), [locale]);
  const [theme, setTheme] = useState<Theme>(() => {
    const preference = localStorage.getItem("querydesk.theme");
    return preference === "light" || preference === "dark"
      ? preference
      : "system";
  });
  const [systemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const dark = theme === "dark" || (theme === "system" && systemDark);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [queries, setQueries] = useState<Saved[]>([]);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [groups, setGroups] = useState<Record<string, Group>>({});
  const [catalogs, setCatalogs] = useState<Record<string, Catalog>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [profileId, setProfileId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [object, setObject] = useState<DbObject>();
  const [section, setSection] = useState<Section>("tables");
  const [tabs, setTabs] = useState<Tab[]>(() => {
    try {
      return prefs.startup === "continue"
        ? (JSON.parse(
            localStorage.getItem("querydesk.recovery") ?? "[]",
          ) as Tab[])
        : [];
    } catch {
      return [];
    }
  });
  const [exitPending, setExitPending] = useState(false);
  const [exitError, setExitError] = useState("");
  const closeRequested = useRef<() => boolean>(() => false);
  const [closing, setClosing] = useState<Tab>();
  const [closeName, setCloseName] = useState("");
  const [dirtyTables, setDirtyTables] = useState<Record<string, boolean>>({});
  const [treeFields, setTreeFields] = useState<Record<string, string[]>>({});
  const [active, setActive] = useState("");
  const draggedTab = useRef<{ id: string; pointerId: number; x: number } | undefined>(undefined);
  const [dialog, setDialog] = useState<{ profile?: Profile; password?: string }>();
  const [connectionMenu, setConnectionMenu] = useState<{
    profile: Profile;
    x: number;
    y: number;
  }>();
  const [side, setSide] = useState(true);
  const [info, setInfo] = useState(true);
  const [settings, setSettings] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"general" | "logging">("general");
  const [toolbarVisible, setToolbarVisible] = useState(true);
  const [statusVisible, setStatusVisible] = useState(true);
  const [detailedInfoVisible, setDetailedInfoVisible] = useState(true);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(
        localStorage.getItem("querydesk.favorites") ?? "[]",
      ) as string[];
    } catch {
      return [];
    }
  });
  const menuAction = useRef<(action: MenuAction) => void>(() => {});
  const menuQueue = useRef(Promise.resolve());
  const desktopMenu = useRef<DesktopMenuController | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [objectSearch, setObjectSearch] = useState("");
  const [objectView, setObjectView] = useState<"list" | "cards">("list");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const currentProfile = profiles.find((p) => p.id === profileId);
  const catalog = catalogs[sessionId];
  const otherKind = catalog?.kind === "mysql" && (section === "tablespaces" || section === "events")
    ? section : undefined;
  const visibleObjects = (catalog?.objects ?? []).filter(
    (o) =>
      o.kind === (section === "views" ? "view" : "table") &&
      `${o.schema}.${o.name}`
        .toLowerCase()
        .includes(objectSearch.toLowerCase()),
  );

  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    /** Update the preferred theme when the operating system changes. */
    const change = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    system.addEventListener("change", change);
    if (!isTauri()) return () => system.removeEventListener("change", change);
    call<Profile[]>("list_profiles")
      .then(setProfiles)
      .catch((e) => setError(String(e)));
    call<Saved[]>("list_queries")
      .then(setQueries)
      .catch((e) => setError(String(e)));
    return () => system.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!prefs.queryAutosave) return;
    // Keep recoverable query drafts separate from explicitly saved query documents.
    const timer = window.setInterval(
      () =>
        localStorage.setItem(
          "querydesk.recovery",
          JSON.stringify(tabs.filter((tab) => tab.type === "query")),
        ),
      prefs.queryAutosave * 1000,
    );
    const flush = () =>
      localStorage.setItem(
        "querydesk.recovery",
        JSON.stringify(tabs.filter((tab) => tab.type === "query")),
      );
    window.addEventListener("beforeunload", flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", flush);
    };
  }, [tabs, prefs.queryAutosave]);
  useEffect(() => {
    document.documentElement.lang = locale;
    localStorage.setItem("querydesk.locale", locale);
  }, [locale]);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("querydesk.theme", theme);
  }, [dark, theme]);

  useEffect(() => {
    localStorage.setItem("querydesk.favorites", JSON.stringify(favorites));
  }, [favorites]);
  // Keep the native menu snapshot stable while editing SQL within a named tab.
  const windowTabsKey = JSON.stringify([
    { id: "", title: t("objects") },
    ...tabs.map((tab) => ({ id: tab.id, title: workspaceTabTitle(tab) })),
  ]);
  const windowTabs = useMemo(() => JSON.parse(windowTabsKey) as DesktopMenuState["workspaceTabs"], [windowTabsKey]);
  const [windowMenuSelection, refreshWindowMenuSelection] = useState(0);

  useEffect(() => {
    if (!isTauri() || !/Mac/.test(navigator.platform)) return;
    // Keep the selection listener active when AppKit replaces the Window submenu.
    const unlisten = listen<string>("workspace-tab-selected", ({ payload }) => {
      menuAction.current({ selectTab: payload });
    });
    return () => { void unlisten.then((dispose) => dispose()); };
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    // Install one localized menu and retain its controller for display-state updates.
    menuQueue.current = menuQueue.current
      .then(async () => {
        const menuState: DesktopMenuState = {
          navigationVisible: side,
          informationVisible: info,
          statusVisible,
          detailedInfoVisible,
          toolbarVisible,
          workspaceTabs: windowTabs,
          activeTab: active,
        };
        desktopMenu.current = await installDesktopMenu(
          locale,
          (action) => menuAction.current(action),
          menuState,
        );
      })
      .catch((error: unknown) => {
        console.error("[menu] installation failed", error);
        setError(String(error));
      });
  }, [locale]);

  useEffect(() => {
    if (!isTauri()) return;
    const menuState: DesktopMenuState = {
      navigationVisible: side,
      informationVisible: info,
      statusVisible,
      detailedInfoVisible,
      toolbarVisible,
      workspaceTabs: windowTabs,
      activeTab: active,
    };
    // Apply native menu check marks in order when several view options change quickly.
    menuQueue.current = menuQueue.current
      .then(async () => desktopMenu.current?.update(menuState))
      .catch((error: unknown) => {
        console.error("[menu] state update failed", error);
        setError(String(error));
      });
  }, [side, info, statusVisible, detailedInfoVisible, toolbarVisible, windowTabs, active, windowMenuSelection]);

  useEffect(() => {
    if (!isTauri()) return;
    const unlisten = getCurrentWindow().onCloseRequested((event) => {
      if (closeRequested.current()) event.preventDefault();
    });
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  /** Match the unsaved indicator to the query close prompt. */
  function isUnsavedQuery(tab: Tab) {
    return tab.type === "query" && Boolean(tab.sql.trim()) &&
      queries.find((query) => query.id === tab.id)?.sql !== tab.sql;
  }

  /** Format workspace labels from the tab's own connection context. */
  function workspaceTabTitle(tab: Tab) {
    const tabCatalog = catalogs[tab.session];
    const connection = profiles.find((entry) => entry.id === (
      tabCatalog?.profile ?? (tab.type === "query" ? tab.profile : undefined)
    ));
    const sqlTitle = tab.type === "query" ? tab.sql.trim().split(/\r?\n/, 1)[0].trim() : "";
    const name = tab.name || sqlTitle || t("untitled");
    const database = tabCatalog?.database ? `@${tabCatalog.database}` : "";
    return `${name}${database}${connection ? ` (${connection.name})` : ""}`;
  }

  /** Preserve recovery drafts and ask before closing with unsaved SQL or grid changes. */
  closeRequested.current = () => {
    if (prefs.queryAutosave)
      localStorage.setItem(
        "querydesk.recovery",
        JSON.stringify(tabs.filter((tab) => tab.type === "query")),
      );
    const unsaved = tabs.some(isUnsavedQuery);
    const pending = Object.values(dirtyTables).some(Boolean);
    if ((prefs.askSaveQuery && unsaved) || (prefs.askSaveTable && pending)) {
      setExitPending(true);
      return true;
    }
    return false;
  };

  /** Save query documents when requested before closing the desktop window. */
  async function finishExit(save: boolean) {
    try {
      if (save)
        for (const tab of tabs)
          if (tab.type === "query" && tab.sql.trim())
            await call("save_query", {
              query: {
                id: tab.id,
                name: tab.name || t("untitled"),
                sql: tab.sql,
              },
            });
      await getCurrentWindow().destroy();
    } catch (error) {
      setExitError(String(error));
    }
  }

  /** Run one connection operation and display its status. */
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Use the current session value first, then load an opted-in system credential. */
  async function profilePassword(profile: Profile) {
    return passwords[profile.id] ?? (profile.kind === "mysql" && profile.savePassword
      ? await call<string | null>("load_profile_password", { id: profile.id }) ?? ""
      : "");
  }

  /** Load a database session and cache its catalog for the object tree and SQL editor. */
  async function ensureCatalog(
    profile: Profile,
    database: string,
    password?: string,
  ) {
    const cached = Object.values(catalogs).find((entry) => entry.profile === profile.id && entry.database === database);
    if (cached) return cached.id;
    const id = await call<string>("open_connection", {
      profile,
      password: password ?? await profilePassword(profile),
      database,
    });
    const objects = await call<DbObject[]>("list_objects", { id });
    setCatalogs((all) => ({
      ...all,
      [id]: {
        id,
        database,
        profile: profile.id,
        label: `${profile.name} · ${database}`,
        kind: profile.kind,
        objects,
      },
    }));
    return id;
  }

  /** Open a database from the object tree and show its catalog. */
  async function loadCatalog(profile: Profile, database: string, password?: string) {
    const id = await ensureCatalog(profile, database, password);
    setExpanded((all) => ({ ...all, [id]: true }));
    setSessionId(id);
    setProfileId(profile.id);
    setActive("");
    setObject(undefined);
    setSection("tables");
  }

  /** Open a connection and read its configured or server-provided database list. */
  async function loadDatabaseList(
    profile: Profile,
    password?: string,
  ) {
    password ??= await profilePassword(profile);
    const custom = profile.kind === "mysql" && profile.mysqlDatabases?.enabled
      ? profile.mysqlDatabases.entries.filter((entry) => entry.enabled)
      : undefined;
    const id = await call<string>("open_connection", {
      profile,
      password,
      database: custom ? "" : null,
    });
    const databases = custom
      ? custom.map((entry) => entry.name)
      : await call<string[]>("list_databases", { id });
    setGroups((all) => ({ ...all, [profile.id]: { databases, open: true } }));
    return { databases, custom };
  }

  /** Open a profile from the tree and select its configured startup database. */
  async function connect(profile: Profile, password?: string) {
    password ??= await profilePassword(profile);
    const { custom } = await loadDatabaseList(profile, password);
    setProfileId(profile.id);
    setActive("");
    setSessionId("");
    const initial = custom
      ? custom.filter((entry) => entry.autoOpen).map((entry) => entry.name)
      : [profile.kind === "sqlite" ? "main" : profile.database || (profile.kind === "postgres" ? "postgres" : "")].filter(Boolean);
    const failures: string[] = [];
    // Keep successful catalogs usable while attempting every configured auto-open entry.
    for (const database of initial) {
      try {
        await loadCatalog(profile, database, password);
      } catch (error) {
        failures.push(`${database}: ${String(error)}`);
      }
    }
    if (failures.length) throw new Error(failures.join("\n"));
    setStatus(t("connected"));
  }

  /** Close a profile's database pools and remove them from active connection choices. */
  async function disconnect(profile: Profile) {
    await call("disconnect_profile", { id: profile.id });
    setGroups((all) =>
      Object.fromEntries(
        Object.entries(all).filter(([id]) => id !== profile.id),
      ),
    );
    setCatalogs((all) =>
      Object.fromEntries(
        Object.entries(all).filter(([, c]) => c.profile !== profile.id),
      ),
    );
    setTabs((all) => all.map((tab) => tab.type === "query" && tab.profile === profile.id
      ? { ...tab, profile: undefined, session: "" } : tab));
    if (catalog?.profile === profile.id) setSessionId("");
    setStatus(t("disconnected"));
  }

  /** Toggle the navigation filter shared by the menu and footer. */
  function toggleFavoritesOnly() {
    setFavoritesOnly((enabled) => !enabled);
  }

  /** Fold the connection roots while keeping their open sessions and child expansion state. */
  function collapseConnections() {
    setGroups((previous) => {
      const next = { ...previous };
      for (const [id, group] of Object.entries(previous)) {
        if (group.open) next[id] = { ...group, open: false };
      }
      return next;
    });
  }

  /** Select a profile in the browser without connecting to a server. */
  function selectProfile(profile: Profile) {
    setProfileId(profile.id);
    setSessionId("");
    setObject(undefined);
    setActive("");
    setSection("tables");
  }

  /** Open the connection root context menu at the pointer location. */
  function showConnectionMenu(event: React.MouseEvent, profile: Profile) {
    event.preventDefault();
    selectProfile(profile);
    setConnectionMenu({
      profile,
      x: Math.max(0, Math.min(event.clientX, window.innerWidth - 190)),
      y: Math.max(0, Math.min(event.clientY, window.innerHeight - 132)),
    });
  }

  /** Open settings at the requested category from either the toolbar or desktop menu. */
  function openSettings(section: "general" | "logging" = "general") {
    setSettingsSection(section);
    setSettings(true);
  }

  /** Refresh the visible database catalog. */
  async function refresh() {
    if (!catalog) return;
    const objects = await call<DbObject[]>("list_objects", { id: catalog.id });
    setCatalogs((all) => ({ ...all, [catalog.id]: { ...catalog, objects } }));
  }

  /** Open a table once and focus its existing tab on subsequent opens. */
  function openTable(
    target: DbObject,
    id = sessionId,
    mode: "data" | "structure" = "data",
  ) {
    const key = prefs.multipleTabs
      ? crypto.randomUUID()
      : JSON.stringify([id, target.schema, target.name]);
    setTabs((all) =>
      all.some((tab) => tab.id === key)
        ? all
        : [
            ...all,
            {
              type: "table",
              id: key,
              name: target.name,
              session: id,
              object: target,
              mode,
            },
          ],
    );
    setActive(key);
    setObject(target);
  }

  /** Open a query in the active tab’s database or the selected object catalog. */
  function newQuery(query?: Saved) {
    const id = query?.id ?? crypto.randomUUID();
    const activeTab = tabs.find((tab) => tab.id === active);
    const activeCatalog = activeTab ? catalogs[activeTab.session] : catalog;
    const queryProfile = activeTab?.type === "query" ? activeTab.profile : activeCatalog?.profile;
    const selectedProfile = activeTab || !groups[profileId]?.open ? queryProfile : queryProfile ?? profileId;
    setTabs((all) =>
      all.some((tab) => tab.id === id)
        ? all
        : [
            ...all,
            {
              type: "query",
              id,
              name: query?.name ?? "",
              sql: query?.sql ?? "",
              session: activeCatalog?.id ?? "",
              profile: selectedProfile,
            },
          ],
    );
    setActive(id);
  }

  /** Switch a query's connection or database while preserving edits made during loading. */
  async function changeQueryContext(tabId: string, nextProfile: string, database?: string) {
    const profile = profiles.find((entry) => entry.id === nextProfile);
    let session = "";
    if (profile) {
      const databases = groups[profile.id]?.databases ?? (await loadDatabaseList(profile)).databases;
      const selected = database ?? (databases.includes(profile.database)
        ? profile.database : databases.length === 1 ? databases[0] : undefined);
      if (selected) session = await ensureCatalog(profile, selected);
    }
    setTabs((all) => all.map((entry) => entry.id === tabId && entry.type === "query"
      ? { ...entry, session, profile: profile?.id } : entry));
  }

  /** Patch a workspace tab without affecting any other tab. */
  function updateTab(tab: Tab) {
    setTabs((all) => all.map((entry) => (entry.id === tab.id ? tab : entry)));
  }

  /** Close a tab and focus the nearest open workspace. */
  function removeTab(tab: Tab) {
    const index = tabs.findIndex((entry) => entry.id === tab.id);
    const remaining = tabs.filter((entry) => entry.id !== tab.id);
    setTabs(remaining);
    if (active === tab.id)
      setActive(remaining[Math.min(index, remaining.length - 1)]?.id ?? "");
  }

  /** Ask before closing an unsaved query or discarding staged table changes. */
  async function closeTab(tab: Tab) {
    if (prefs.askSaveQuery && isUnsavedQuery(tab)) {
      setClosing(tab);
      setCloseName(tab.name || t("untitled"));
      return;
    }
    if (
      tab.type === "table" &&
      prefs.askSaveTable &&
      dirtyTables[tab.id] &&
      !(await confirm(t("discardConfirm")))
    )
      return;
    removeTab(tab);
  }

  /** Save a closing query before removing its workspace tab. */
  async function saveClosingQuery() {
    if (closing?.type !== "query" || !closeName.trim()) return;
    try {
      const query = {
        id: closing.id,
        name: closeName.trim(),
        sql: closing.sql,
      };
      await call("save_query", { query });
      querySaved(query);
      removeTab(closing);
      setClosing(undefined);
    } catch (error) {
      setError(String(error));
    }
  }

  /** Load field children only when their table disclosure is opened. */
  async function showFields(target: DbObject, id: string) {
    const key = JSON.stringify([id, target.schema, target.name]);
    if (treeFields[key]) {
      setTreeFields((previous) => {
        const next = { ...previous };
        delete next[key];
        return next;
      });
      return;
    }
    const fields = await call<{ name: string }[]>("table_fields", {
      id,
      schema: target.schema,
      table: target.name,
    });
    setTreeFields((previous) => ({
      ...previous,
      [key]: fields.map((field) => field.name),
    }));
  }

  /** Remove a confirmed profile and its associated UI state. */
  async function removeProfile(profile: Profile) {
    if (prefs.safeConfirm && !(await confirm(t("removeConfirm")))) return;
    await disconnect(profile);
    await call("delete_profile", { id: profile.id });
    setProfiles((all) => all.filter((p) => p.id !== profile.id));
    setPasswords((all) =>
      Object.fromEntries(
        Object.entries(all).filter(([id]) => id !== profile.id),
      ),
    );
    if (profileId === profile.id) setProfileId("");
  }

  /** Add or replace local connection metadata immediately after saving. */
  function addProfile(profile: Profile) {
    setProfiles((all) =>
      [...all.filter((p) => p.id !== profile.id), profile].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    setProfileId(profile.id);
    setSessionId("");
    setActive("");
  }

  /** Save the latest version of a named query in the object browser. */
  function querySaved(query: Saved) {
    setQueries((all) => [...all.filter((q) => q.id !== query.id), query]);
  }

  /** Create and open the bundled SQLite example using the same commands as normal connections. */
  async function sample() {
    const profile = await call<Profile>("create_sample");
    addProfile(profile);
    await connect(profile);
  }

  /** Switch the object browser to a supported object category. */
  function showSection(next: Section) {
    setSection(next);
    setActive("");
    setObject(undefined);
  }

  /** Capture the pointer on the tab so drag events stay inside the WebView. */
  function startWorkspaceTabDrag(event: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || tabs.length < 2) return;
    draggedTab.current = { id, pointerId: event.pointerId, x: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  /** Move a tab before or after the document beneath the released pointer. */
  function dropWorkspaceTab(event: React.PointerEvent<HTMLButtonElement>) {
    const source = draggedTab.current;
    if (!source || source.pointerId !== event.pointerId) return;
    draggedTab.current = undefined;
    if (Math.abs(event.clientX - source.x) < 5) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-workspace-tab]");
    const targetId = target?.dataset.workspaceTab;
    if (!target || !targetId || source.id === targetId) return;
    const bounds = target.getBoundingClientRect();
    const after = event.clientX >= bounds.left + bounds.width / 2;
    setTabs((current) => {
      const moved = current.find(({ id }) => id === source.id);
      if (!moved) return current;
      const reordered = current.filter(({ id }) => id !== source.id);
      const index = reordered.findIndex(({ id }) => id === targetId);
      if (index < 0) return current;
      reordered.splice(index + Number(after), 0, moved);
      return reordered;
    });
    setActive(source.id);
  }

  /** Release the pending drag when the WebView cancels pointer capture. */
  function cancelWorkspaceTabDrag(event: React.PointerEvent<HTMLButtonElement>) {
    if (draggedTab.current?.pointerId === event.pointerId) draggedTab.current = undefined;
  }

  /** Cycle through Objects and the open document tabs in their visual order. */
  function stepWorkspaceTab(direction: -1 | 1) {
    const ids = windowTabs.map(({ id }) => id);
    if (ids.length > 1) {
      setActive((current) => {
        const index = Math.max(0, ids.indexOf(current));
        return ids[(index + direction + ids.length) % ids.length];
      });
    }
  }

  /** Dispatch native menu commands through the same handlers as the workspace buttons. */
  menuAction.current = (action) => {
    if (typeof action === "object") {
      if (windowTabs.some(({ id }) => id === action.selectTab)) setActive(action.selectTab);
      refreshWindowMenuSelection((revision) => revision + 1);
      return;
    }
    switch (action) {
      case "previous-tab":
        stepWorkspaceTab(-1);
        break;
      case "next-tab":
        stepWorkspaceTab(1);
        break;
      case "settings":
        openSettings();
        break;
      case "history-log":
        openSettings("logging");
        break;
      case "detailed-info":
        setDetailedInfoVisible((visible) => !visible);
        break;
      case "status-bar":
        setStatusVisible((visible) => !visible);
        break;
      case "toolbar":
        setToolbarVisible((visible) => !visible);
        break;
      case "connection":
        setDialog({});
        break;
      case "query":
        newQuery();
        break;
      case "navigation":
        setSide((shown) => !shown);
        break;
      case "information":
        setInfo((shown) => !shown);
        break;
      case "objects":
        setActive("");
        break;
      case "refresh":
        void perform(refresh);
        break;
      case "select-favorite":
        toggleFavoritesOnly();
        break;
      case "toggle-favorite":
        if (profileId)
          setFavorites((previous) =>
            previous.includes(profileId)
              ? previous.filter((id) => id !== profileId)
              : [...previous, profileId],
          );
        break;
      default:
        showSection(action);
    }
  };

  return (
    <main
      className="app-shell"
      style={
        {
          "--object-font": prefs.objectDefaultFont
            ? "inherit"
            : prefs.objectFont,
          "--object-font-size": `${prefs.objectFontSize}px`,
        } as React.CSSProperties
      }
    >
      <header className="toolbar" hidden={!toolbarVisible}>
        <button
          className="tool"
          title={t("newConnection")}
          onClick={() => setDialog({})}
        >
          <Plug />
          <span>{t("connection")}</span>
        </button>
        <button className="tool" onClick={() => newQuery()}>
          <FilePlus2 />
          <span>{t("newQuery")}</span>
        </button>
        <div className="divider" />
        {tools.map(([name, Icon]) => {
          const enabled =
            name === "tables" || name === "views" || name === "queries";
          return (
            <Fragment key={name}>
              {name === "queries" && <MysqlOtherMenu chinese={locale === "zh-CN"}
                enabled={catalog?.kind === "mysql"} selected={!active ? otherKind : undefined} choose={showSection} />}
              <button
                className={`tool ${!active && section === name ? "selected" : ""}`}
                title={enabled ? t(name) : `${t(name)} · ${t("pending")}`}
                disabled={!enabled}
                onClick={() => {
                  if (enabled) showSection(name);
                }}
              >
                <Icon />
                <span>{t(name)}</span>
              </button>
            </Fragment>
          );
        })}
        <div className="toolbar-spacer" />
        <button
          className={`icon-button ${side ? "selected" : ""}`}
          title={t("hideSidebar")}
          aria-label={t("hideSidebar")}
          onClick={() => setSide(!side)}
        >
          <PanelLeft size={17} />
        </button>
        <button
          className={`icon-button ${info ? "selected" : ""}`}
          title={t("info")}
          aria-label={t("info")}
          onClick={() => setInfo(!info)}
        >
          <Info size={17} />
        </button>
        <button
          className="icon-button"
          title={t("settings")}
          aria-label={t("settings")}
          onClick={() => openSettings()}
        >
          <Settings2 size={17} />
        </button>
      </header>
      <div
        className="panes"
        style={{
          gridTemplateColumns: `${side ? "230px " : ""}minmax(0, 1fr)${info ? " 225px" : ""}`,
        }}
      >
        {side && (
          <aside className="navigation">
            <div className="section-label">
              <Plug size={14} />
              {t("myConnections")}
              <button
                className="icon-button"
                title={t("newConnection")}
                onClick={() => setDialog({})}
              >
                <Plus size={15} />
              </button>
            </div>
            <div className="tree">
              {profiles
                .filter(
                  (p) =>
                    (!favoritesOnly || favorites.includes(p.id)) &&
                    p.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((p) => (
                  <div key={p.id}>
                    <div
                      className={`tree-row ${p.id === profileId && !sessionId ? "selected" : ""}`}
                      onContextMenu={(event) => showConnectionMenu(event, p)}
                    >
                      <button
                        className="disclosure"
                        title={groups[p.id]?.open ? t("close") : t("open")}
                        disabled={busy}
                        onClick={() =>
                          groups[p.id]
                            ? setGroups((all) => ({
                                ...all,
                                [p.id]: { ...all[p.id], open: !all[p.id].open },
                              }))
                            : void perform(() => connect(p))
                        }
                      >
                        {groups[p.id]?.open ? (
                          <ChevronDown size={13} />
                        ) : (
                          <ChevronRight size={13} />
                        )}
                      </button>
                      <button
                        className="tree-name"
                        onClick={() => selectProfile(p)}
                        onDoubleClick={() => void perform(() => connect(p))}
                      >
                        <Database
                          size={15}
                          className={
                            groups[p.id] ? "green" : `driver-${p.kind}`
                          }
                        />
                        <span>{p.name}</span>
                        {favorites.includes(p.id) && (
                          <Star size={12} fill="currentColor" />
                        )}
                      </button>
                    </div>
                    {groups[p.id]?.open &&
                      groups[p.id].databases.map((name) => {
                        const id = `${p.id}:${name}`,
                          entry = catalogs[id];
                        return (
                          <div key={name}>
                            <div
                              className={`tree-row nested ${sessionId === id ? "selected" : ""}`}
                            >
                              <button
                                className="disclosure"
                                aria-label={name}
                                disabled={busy}
                                onClick={() =>
                                  entry
                                    ? setExpanded((all) => ({
                                        ...all,
                                        [id]: !all[id],
                                      }))
                                    : void perform(() => loadCatalog(p, name))
                                }
                              >
                                {expanded[id] ? (
                                  <ChevronDown size={13} />
                                ) : (
                                  <ChevronRight size={13} />
                                )}
                              </button>
                              <button
                                className="tree-name"
                                disabled={busy}
                                onClick={() =>
                                  entry
                                    ? (setSessionId(id),
                                      setProfileId(p.id),
                                      setActive(""),
                                      setObject(undefined))
                                    : void perform(() => loadCatalog(p, name))
                                }
                              >
                                <Database
                                  size={14}
                                  className={entry ? "green" : ""}
                                />
                                <span>{name}</span>
                              </button>
                            </div>
                            {entry &&
                              expanded[id] &&
                              [
                                ...new Set(entry.objects.map((o) => o.schema)),
                              ].map((schema) => (
                                <div key={schema}>
                                  <div
                                    className="tree-row schema"
                                    hidden={!prefs.showSchemas}
                                  >
                                    <button
                                      className="tree-name"
                                      onClick={() =>
                                        setExpanded((all) => ({
                                          ...all,
                                          [`${id}/${schema}`]:
                                            all[`${id}/${schema}`] === false,
                                        }))
                                      }
                                    >
                                      {expanded[`${id}/${schema}`] === false ? (
                                        <ChevronRight size={12} />
                                      ) : (
                                        <ChevronDown size={12} />
                                      )}
                                      <Folder size={14} />
                                      <span>{schema}</span>
                                    </button>
                                  </div>
                                  {(!prefs.showSchemas || expanded[`${id}/${schema}`] !== false) &&
                                    entry.objects
                                      .filter((o) => o.schema === schema)
                                      .map((o) => (
                                        <div key={`${o.kind}:${o.name}`}>
                                          <div
                                            className="tree-row object-node"
                                            style={
                                              !prefs.showSchemas
                                                ? { paddingLeft: 38 }
                                                : undefined
                                            }
                                          >
                                            {prefs.showTableObjects && (
                                              <button
                                                className="disclosure"
                                                title={t("structure")}
                                                onClick={() =>
                                                  void perform(() =>
                                                    showFields(o, id),
                                                  )
                                                }
                                              >
                                                {treeFields[
                                                  JSON.stringify([
                                                    id,
                                                    o.schema,
                                                    o.name,
                                                  ])
                                                ] ? (
                                                  <ChevronDown size={11} />
                                                ) : (
                                                  <ChevronRight size={11} />
                                                )}
                                              </button>
                                            )}
                                            <button
                                              className="tree-name"
                                              onClick={() => {
                                                setSessionId(id);
                                                setProfileId(p.id);
                                                setObject(o);
                                                setSection(
                                                  o.kind === "table"
                                                    ? "tables"
                                                    : "views",
                                                );
                                                setActive("");
                                              }}
                                              onDoubleClick={() =>
                                                openTable(o, id)
                                              }
                                            >
                                              {o.kind === "view" ? (
                                                <Eye size={14} />
                                              ) : (
                                                <Table2 size={14} />
                                              )}
                                              <span>{o.name}</span>
                                            </button>
                                          </div>
                                          {prefs.showTableObjects &&
                                            treeFields[
                                              JSON.stringify([
                                                id,
                                                o.schema,
                                                o.name,
                                              ])
                                            ]?.map((name) => (
                                              <div
                                                className="tree-field"
                                                key={name}
                                              >
                                                {name}
                                              </div>
                                            ))}
                                        </div>
                                      ))}
                                </div>
                              ))}
                          </div>
                        );
                      })}
                  </div>
                ))}
            </div>
            <div className="search navigation-footer">
              <Search size={14} aria-hidden="true" />
              <input
                aria-label={t("search")}
                placeholder={t("search")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <div className="navigation-footer-actions">
                <button
                  type="button"
                  className="icon-button"
                  title={t("navigationFavoritesOnly")}
                  aria-label={t("navigationFavoritesOnly")}
                  aria-pressed={favoritesOnly}
                  onClick={toggleFavoritesOnly}
                >
                  <Star size={14} fill={favoritesOnly ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title={t("collapseConnections")}
                  aria-label={t("collapseConnections")}
                  disabled={busy || !Object.values(groups).some((group) => group.open)}
                  onClick={collapseConnections}
                >
                  <ChevronsDownUp size={14} />
                </button>
              </div>
            </div>
          </aside>
        )}
        <section className="center">
          <div
            className="tabs"
            role="tablist"
            hidden={!prefs.alwaysTabs && !tabs.length}
          >
            <button
              role="tab"
              aria-selected={!active}
              className={!active ? "selected" : ""}
              onClick={() => setActive("")}
            >
              <Folder size={14} />
              {t("objects")}
            </button>
            <WorkspaceTabStrip active={active} t={t}>
              {tabs.map((tab) => {
                const title = workspaceTabTitle(tab);
                const unsaved = isUnsavedQuery(tab);
                return (
                  <div
                    className={`workspace-tab ${active === tab.id ? "selected" : ""}`}
                    key={tab.id}
                    data-workspace-tab={tab.id}
                  >
                    <button
                      role="tab"
                      onPointerDown={(event) => startWorkspaceTabDrag(event, tab.id)}
                      onPointerUp={dropWorkspaceTab}
                      onLostPointerCapture={cancelWorkspaceTabDrag}
                      aria-selected={active === tab.id}
                      aria-label={unsaved ? `${title} · ${t("unsavedQuery")}` : title}
                      title={title}
                      onClick={() => setActive(tab.id)}
                    >
                      {unsaved && <span className="workspace-tab-unsaved" aria-hidden="true" />}
                      {tab.type === "table" ? (
                        <Table2 size={15} />
                      ) : (
                        <FileText size={15} />
                      )}
                      <span className="workspace-tab-label">{title}</span>
                    </button>
                    <button
                      className="tab-close"
                      title={t("close")}
                      aria-label={`${t("close")} ${tab.name || t("untitled")}`}
                      onClick={() => closeTab(tab)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
            </WorkspaceTabStrip>
            <button
              className="new-tab icon-button"
              title={t("newQuery")}
              onClick={() => newQuery()}
            >
              <Plus size={16} />
            </button>
          </div>
          <section className="workspace" hidden={!!active}>
            <div className="action-bar object-toolbar" hidden={Boolean(otherKind)}>
              <button
                className="icon-button"
                title={t("open")}
                aria-label={t("open")}
                disabled={!catalog || !object || busy}
                onClick={() => object && openTable(object)}
              >
                <FileText size={15} />
              </button>
              <button
                className="icon-button"
                title={t("editStructure")}
                aria-label={t("editStructure")}
                disabled={!catalog || !object || busy}
                onClick={() => object && openTable(object, sessionId, "structure")}
              >
                <Pencil size={15} />
              </button>
              <button
                className="icon-button"
                title={t("newObjectPlanned")}
                aria-label={t("newObjectPlanned")}
                disabled
              >
                <FilePlus2 size={15} />
              </button>
              <button
                className="icon-button"
                title={t("deleteObjectPlanned")}
                aria-label={t("deleteObjectPlanned")}
                disabled
              >
                <X size={15} />
              </button>
              <button
                className="icon-button"
                title={t("importPlanned")}
                aria-label={t("importPlanned")}
                disabled
              >
                <Upload size={15} />
              </button>
              <button
                className="icon-button"
                title={t("exportPlanned")}
                aria-label={t("exportPlanned")}
                disabled
              >
                <Download size={15} />
              </button>
              <button
                className="icon-button"
                title={t("refresh")}
                aria-label={t("refresh")}
                disabled={!catalog || busy}
                onClick={() => void perform(refresh)}
              >
                <RefreshCw size={15} />
              </button>
              <span className="toolbar-spacer" />
              <div className="object-view-toggle" role="group" aria-label={t("objectView")}>
                <button
                  className="icon-button"
                  title={t("listView")}
                  aria-label={t("listView")}
                  aria-pressed={objectView === "list"}
                  disabled={!catalog}
                  onClick={() => setObjectView("list")}
                >
                  <List size={15} />
                </button>
                <button
                  className="icon-button"
                  title={t("iconView")}
                  aria-label={t("iconView")}
                  aria-pressed={objectView === "cards"}
                  disabled={!catalog}
                  onClick={() => setObjectView("cards")}
                >
                  <LayoutGrid size={15} />
                </button>
              </div>
              <label className="search object-search">
                <Search size={14} />
                <input
                  aria-label={t("search")}
                  placeholder={t("search")}
                  value={objectSearch}
                  onChange={(e) => setObjectSearch(e.target.value)}
                />
              </label>
            </div>
            {otherKind ? (
              <MysqlOtherObjects kind={otherKind} chinese={locale === "zh-CN"} />
            ) : section === "queries" ? (
              <div className="grid-scroll">
                <table className="grid">
                  <thead>
                    <tr>
                      <th>{t("name")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queries
                      .filter((q) =>
                        q.name
                          .toLowerCase()
                          .includes(objectSearch.toLowerCase()),
                      )
                      .map((q) => (
                        <tr key={q.id}>
                          <td>
                            <button
                              className="table-name"
                              onClick={() => newQuery(q)}
                            >
                              <FileText size={15} />
                              {q.name}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                {!queries.length && (
                  <div className="empty">{t("noQueries")}</div>
                )}
              </div>
            ) : catalog ||
            (currentProfile && !sessionId && groups[currentProfile.id]) ? (
              catalog && objectView === "cards" ? (
                <div className="grid-scroll object-cards">
                  {visibleObjects.map((entry) => (
                    <button
                      className={`object-card ${object?.name === entry.name && object.schema === entry.schema ? "selected" : ""}`}
                      key={`${entry.schema}.${entry.name}`}
                      onClick={() => setObject(entry)}
                      onDoubleClick={() => openTable(entry)}
                    >
                      {entry.kind === "view" ? <Eye size={18} /> : <Table2 size={18} />}
                      <span>{entry.name}</span>
                      <small>{entry.schema}</small>
                    </button>
                  ))}
                  {!visibleObjects.length && <div className="empty">{t("noObjects")}</div>}
                </div>
              ) : (
              <div className="grid-scroll">
                <table className="grid object-grid">
                  <thead>
                    <tr>
                      <th>{t("name")}</th>
                      <th>{t("schema")}</th>
                      <th>{t("type")}</th>
                      <th>{t("structure")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalog &&
                      visibleObjects.map((o) => (
                      <tr
                        key={`${o.schema}.${o.name}`}
                        className={
                          object?.name === o.name && object.schema === o.schema
                            ? "selected"
                            : ""
                        }
                        onClick={() => setObject(o)}
                        onDoubleClick={() => openTable(o)}
                      >
                        <td>
                          <button
                            className="table-name"
                            onClick={(event) => {
                              event.stopPropagation();
                              openTable(o);
                            }}
                          >
                            {o.kind === "view" ? (
                              <Eye size={15} />
                            ) : (
                              <Table2 size={15} />
                            )}{" "}
                            {o.name}
                          </button>
                        </td>
                        <td>{o.schema}</td>
                        <td>{t(o.kind === "view" ? "views" : "tables")}</td>
                        <td>
                          <button
                            className="icon-button"
                            title={t("structure")}
                            onClick={(event) => {
                              event.stopPropagation();
                              openTable(o, sessionId, "structure");
                            }}
                          >
                            <Settings2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {catalog && !visibleObjects.length && (
                  <div className="empty">{t("noObjects")}</div>
                )}
              </div>
              )
            ) : (
              <div className="empty start">
                <Database size={36} />
                <p>{t(profiles.length ? "objectHint" : "noConnections")}</p>
                <div>
                  <button className="primary" onClick={() => setDialog({})}>
                    <Plus size={16} />
                    {t("newConnection")}
                  </button>
                  <button disabled={busy} onClick={() => void perform(sample)}>
                    {t("sample")}
                  </button>
                </div>
              </div>
            )}
          </section>
          {tabs.map((tab) => (
            <section
              className="workspace"
              hidden={active !== tab.id}
              key={tab.id}
            >
              {tab.type === "query" ? (
                <QueryWorkspace
                  t={t}
                  tab={tab}
                  update={updateTab}
                  catalog={catalogs[tab.session]}
                  profiles={profiles}
                  databases={groups[tab.profile ?? ""]?.databases ?? []}
                  changeContext={changeQueryContext}
                  dark={dark}
                  saved={querySaved}
                />
              ) : (
                <TableWorkspace
                  t={t}
                  tab={tab}
                  update={updateTab}
                  status={setStatus}
                  connected={!!catalogs[tab.session]}
                  dirty={(value) =>
                    setDirtyTables((previous) =>
                      previous[tab.id] === value
                        ? previous
                        : { ...previous, [tab.id]: value },
                    )
                  }
                />
              )}
            </section>
          ))}
        </section>
        {info && (
          <aside className="inspector">
            <div className="section-label">
              <Info size={15} />
              {t("info")}
            </div>
            {currentProfile ? (
              <div className="inspector-body">
                <div className="inspector-heading">
                  <Database size={31} />
                  <div>
                    <strong>{object?.name ?? currentProfile.name}</strong>
                    <small>
                      {object
                        ? t(object.kind === "view" ? "views" : "tables")
                        : drivers[currentProfile.kind]}
                    </small>
                  </div>
                </div>
                <dl hidden={!detailedInfoVisible}>
                  <dt>{t("connection")}</dt>
                  <dd>{currentProfile.name}</dd>
                  <dt>{t("driver")}</dt>
                  <dd>{drivers[currentProfile.kind]}</dd>
                  {currentProfile.kind === "sqlite" ? (
                    <>
                      <dt>{t("path")}</dt>
                      <dd>{currentProfile.path}</dd>
                    </>
                  ) : (
                    <>
                      <dt>{t("host")}</dt>
                      <dd>{currentProfile.host}</dd>
                      <dt>{t("port")}</dt>
                      <dd>{currentProfile.port}</dd>
                      <dt>{t("username")}</dt>
                      <dd>{currentProfile.username}</dd>
                    </>
                  )}
                  {catalog && (
                    <>
                      <dt>{t("database")}</dt>
                      <dd>{catalog.database}</dd>
                    </>
                  )}
                  {object && (
                    <>
                      <dt>{t("schema")}</dt>
                      <dd>{object.schema}</dd>
                    </>
                  )}
                  </dl>
              </div>
            ) : (
              <div className="empty">{t("selectObject")}</div>
            )}
          </aside>
        )}
      </div>
      {statusVisible && <footer className={`status ${error ? "error" : ""}`} role="status">
        <span>
          {busy
            ? t("busy")
            : error
              ? `${t("error")} · ${error}`
              : currentProfile && !sessionId && groups[currentProfile.id]
                ? `${t("connected")} · ${t("databaseCountStatus").replace(
                    "{count}",
                    String(groups[currentProfile.id].databases.length),
                  )}`
                : status || t("ready")}
        </span>
        {error && (
          <button onClick={() => setError("")} aria-label={t("clear")}>
            <X size={13} />
          </button>
        )}
      </footer>}
      {connectionMenu && (
        <div className="context-menu-backdrop" onClick={() => setConnectionMenu(undefined)}>
          <div
            className="connection-context-menu"
            role="menu"
            aria-label={t("connection")}
            style={{ left: connectionMenu.x, top: connectionMenu.y }}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key === "Escape" && setConnectionMenu(undefined)}
            tabIndex={-1}
            ref={(element) => element?.focus()}
          >
            <button role="menuitem" disabled={busy} onClick={() => {
              const profile = connectionMenu.profile;
              setConnectionMenu(undefined);
              void perform(() => groups[profile.id] ? disconnect(profile) : connect(profile));
            }}>
              {groups[connectionMenu.profile.id] ? <Unplug size={15} /> : <Plug size={15} />}
              {t(groups[connectionMenu.profile.id] ? "disconnect" : "connect")}
            </button>
            <button role="menuitem" disabled={busy} onClick={() => {
              const profile = connectionMenu.profile;
              setConnectionMenu(undefined);
              void perform(async () => setDialog({ profile, password: await profilePassword(profile) }));
            }}><Settings2 size={15} />{t("editConnection")}</button>
            <button role="menuitem" disabled={busy} onClick={() => {
              const profile = connectionMenu.profile;
              setConnectionMenu(undefined);
              void perform(() => removeProfile(profile));
            }}><X size={15} />{t("remove")}</button>
          </div>
        </div>
      )}
      {settings && (
        <Settings
          locale={locale}
          language={setLocale}
          theme={theme}
          dark={dark}
          setTheme={setTheme}
          key={settingsSection}
          initialSection={settingsSection}
          close={() => setSettings(false)}
        />
      )}
      {exitPending && (
        <div className="modal-backdrop">
          <section className="dialog" role="dialog" aria-modal="true">
            <h2>{t("save")}</h2>
            <p>
              {locale === "zh-CN"
                ? "关闭前保存查询？尚未提交的表格更改需要回到表格处理。"
                : "Save queries before closing? Return to the table to handle uncommitted grid changes."}
            </p>
            {exitError && <p className="error">{exitError}</p>}
            <div className="dialog-actions">
              <button onClick={() => setExitPending(false)}>
                {t("cancel")}
              </button>
              <button onClick={() => void finishExit(false)}>
                {t("discard")}
              </button>
              <button
                disabled={Object.values(dirtyTables).some(Boolean)}
                onClick={() => void finishExit(true)}
              >
                {t("save")}
              </button>
            </div>
          </section>
        </div>
      )}
      {closing && (
        <div className="modal-backdrop">
          <section className="dialog" role="dialog" aria-modal="true">
            <h2>{t("save")}</h2>
            <input
              aria-label={t("name")}
              value={closeName}
              onChange={(event) => setCloseName(event.target.value)}
            />
            <div className="dialog-actions">
              <button onClick={() => setClosing(undefined)}>
                {t("cancel")}
              </button>
              <button
                onClick={() => {
                  removeTab(closing);
                  setClosing(undefined);
                }}
              >
                {t("discard")}
              </button>
              <button
                className="primary"
                onClick={() => void saveClosingQuery()}
              >
                {t("save")}
              </button>
            </div>
          </section>
        </div>
      )}
      {dialog && (
        <ConnectionDialog
          t={t}
          locale={locale}
          current={dialog.profile}
          currentPassword={dialog.password ?? ""}
          close={() => setDialog(undefined)}
          saved={async (profile, password) => {
            if (groups[profile.id]) await disconnect(profile);
            addProfile(profile);
            setPasswords((all) => ({ ...all, [profile.id]: password }));
          }}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <PreferencesProvider>
    <App />
  </PreferencesProvider>,
);

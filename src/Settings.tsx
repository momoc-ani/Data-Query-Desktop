import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { useSqlEditor } from "./useSqlEditor";
import {
  Bot,
  Braces,
  Clock3,
  Code2,
  FileClock,
  Globe,
  Layers,
  MonitorCog,
  Settings2,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { usePreferences, type Preferences } from "./preferences";
import { call } from "./api";
import type { Locale } from "./i18n";

const sections = [
  ["general", "General", "常规", Settings2],
  ["tabs", "Tabs", "标签页", Layers],
  ["insight", "Code Insight", "代码智能", Braces],
  ["editor", "Editor", "编辑器", Code2],
  ["records", "Records", "记录", Table2],
  ["ai", "AI", "AI", Bot],
  ["recovery", "Auto Recovery", "自动恢复", Clock3],
  ["environment", "Environment", "环境", MonitorCog],
  ["logging", "Logging", "日志", FileClock],
  ["advanced", "Advanced", "高级", SlidersHorizontal],
] as const;
type Section = (typeof sections)[number][0];
const keys: Record<Section, (keyof Preferences)[]> = {
  general: [
    "showSchemas",
    "showTableObjects",
    "objectDefaultFont",
    "objectFont",
    "objectFontSize",
    "safeConfirm",
    "askSaveQuery",
    "askSaveTable",
    "sqlPreview",
  ],
  tabs: ["startup", "multipleTabs", "alwaysTabs"],
  insight: [
    "completion",
    "autoCompletion",
    "selectFirst",
    "hoverInfo",
    "hoverDelay",
  ],
  editor: [
    "maxSqlMB",
    "lineNumbers",
    "folding",
    "brackets",
    "highlighting",
    "spaces",
    "tabWidth",
    "wordWrap",
    "editorDefaultFont",
    "editorFont",
    "editorFontSize",
    "commonColor",
    "backgroundColor",
    "keywordColor",
    "commentColor",
    "stringColor",
    "numberColor",
  ],
  records: [
    "limitRecords",
    "pageSize",
    "autoApply",
    "gridDefaultFont",
    "gridFont",
    "gridFontSize",
    "rowShading",
    "gridZoom",
    "pendingColor",
  ],
  ai: ["showAI", "aiEnabled", "aiEndpoint", "aiModel", "aiLanguage"],
  recovery: ["queryAutosave"],
  environment: ["externalEditor"],
  logging: [
    "logDirectory",
    "historyLogging",
    "diagnosticLogging",
    "limitHistoryLogFiles",
    "limitHistoryLogSize",
    "limitDiagnosticLogFiles",
    "limitDiagnosticLogSize",
    "logFiles",
    "logSizeMB",
    "diagnosticLogFiles",
    "diagnosticLogSizeMB",
  ],
  advanced: ["verifyCertificate", "maxResultRows"],
};
interface Props {
  locale: Locale;
  language: (locale: Locale) => void;
  theme: string;
  dark: boolean;
  setTheme: (theme: "system" | "light" | "dark") => void;
  close: () => void;
  initialSection?: "general" | "logging";
}

/** Display each settings category with working controls and explicit dependency status. */
export function Settings({ locale, language, theme, dark, setTheme, close, initialSection = "general" }: Props) {
  const { prefs, set, reset } = usePreferences();
  const [section, selectSection] = useState<Section>(initialSection);
  const [message, setMessage] = useState("");
  const [log, setLog] = useState("");
  const [logDirectory, showLogDirectory] = useState("");
  const [choosingLogDirectory, setChoosingLogDirectory] = useState(false);
  // Refresh the displayed location when restoring defaults or choosing another folder.
  useEffect(() => {
    if (section !== "logging") return;
    let active = true;
    setLog("");
    call<string>("get_log_directory", { directory: prefs.logDirectory })
      .then((path) => {
        if (active) showLogDirectory(path);
      })
      .catch((error) => {
        if (active) setMessage(String(error));
      });
    return () => {
      active = false;
    };
  }, [section, prefs.logDirectory]);
  const [preview, setPreview] = useState(
    "/* SQL Editor Preview · 编辑器预览 */\nSELECT p.name, COUNT(*) AS total, 42 AS sample\nFROM projects AS p\nWHERE p.status = 'active'\nGROUP BY p.name\nORDER BY total DESC;",
  );
  const sqlEditor = useSqlEditor(preview, prefs, dark);
  const l = (en: string, zh: string) => (locale === "zh-CN" ? zh : en);
  const pending = l("Planned", "待实现");

  /** Render a persisted checkbox setting. */
  function check(key: keyof Preferences, en: string, zh: string, disabled = false) {
    return (
      <label className="setting-check" key={key}>
        <input
          type="checkbox"
          disabled={disabled}
          checked={Boolean(prefs[key])}
          onChange={(event) => set(key, event.target.checked)}
        />
        {l(en, zh)}
      </label>
    );
  }
  /** Render an unavailable setting with its implementation dependency. */
  function planned(en: string, zh: string) {
    return (
      <label className="setting-check unavailable">
        <input type="checkbox" disabled />
        {l(en, zh)}
        <small>{pending}</small>
      </label>
    );
  }
  /** Render a persisted numeric option with bounds enforced before saving. */
  function number(
    key: keyof Preferences,
    min: number,
    max: number,
    en: string,
    zh: string,
    unit = "",
    disabled = false,
  ) {
    return (
      <label className="setting-line">
        {l(en, zh)}
        <input
          type="number"
          disabled={disabled}
          min={min}
          max={max}
          value={Number(prefs[key])}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value) && value >= min && value <= max)
              set(key, value);
          }}
        />
        {unit}
      </label>
    );
  }
  /** Render the font family and size options used by the selected component. */
  function font(prefix: "object" | "editor" | "grid") {
    const defaultKey = `${prefix}DefaultFont` as keyof Preferences;
    const fontKey = `${prefix}Font` as keyof Preferences;
    const sizeKey = `${prefix}FontSize` as keyof Preferences;
    return (
      <div className="setting-font">
        {check(defaultKey, "Use default font", "使用默认字体")}
        <label>
          {l("Font family", "字体")}
          <input
            disabled={Boolean(prefs[defaultKey])}
            value={String(prefs[fontKey])}
            onChange={(event) => set(fontKey, event.target.value)}
          />
        </label>
        {number(sizeKey, 8, 36, "Font size", "字号")}
      </div>
    );
  }
  /** Read the application's own query and diagnostic log. */
  async function readLog() {
    try {
      setLog(await call<string>("read_log", { directory: prefs.logDirectory }));
    } catch (error) {
      setMessage(String(error));
    }
  }
  /** Choose and validate a writable folder for subsequent query logs. */
  async function pickLogDirectory() {
    setChoosingLogDirectory(true);
    setMessage("");
    try {
      const directory = await open({
        directory: true,
        multiple: false,
        defaultPath: logDirectory || undefined,
      });
      if (typeof directory !== "string") return;
      await call("check_log_directory", { directory });
      set("logDirectory", directory);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setChoosingLogDirectory(false);
    }
  }
  /** Open the effective logs folder in Finder, Explorer or the desktop file manager. */
  async function openLogDirectory() {
    try {
      await call("open_log_directory", { directory: prefs.logDirectory });
    } catch (error) {
      setMessage(String(error));
    }
  }
  /** Choose an external editor executable that can accept a SQL file as an argument. */
  async function pickEditor() {
    try {
      const path = await open({ multiple: false });
      if (typeof path === "string") set("externalEditor", path);
    } catch (error) {
      setMessage(String(error));
    }
  }

  return (
    <div
      className="modal-backdrop"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <section
        className="settings-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="settings-title">
          <h2 id="settings-title">{l("Settings", "设置")}</h2>
          <button
            className="icon-button"
            aria-label={l("Close", "关闭")}
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
        <nav
          className="settings-tabs"
          aria-label={l("Settings categories", "设置分类")}
        >
          {sections.map(([id, en, zh, Icon]) => (
            <button
              key={id}
              className={id === section ? "selected" : ""}
              onClick={() => {
                selectSection(id);
                setMessage("");
              }}
            >
              <Icon size={23} />
              <span>{l(en, zh)}</span>
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {section === "general" && (
            <>
              <div className="settings-row">
                <div>{l("Appearance", "外观")}</div>
                <div>
                  <select
                    aria-label={l("Appearance", "外观")}
                    value={theme}
                    onChange={(event) =>
                      setTheme(
                        event.target.value as "system" | "light" | "dark",
                      )
                    }
                  >
                    <option value="system">
                      {l("System Default", "跟随系统")}
                    </option>
                    <option value="light">{l("Light", "浅色")}</option>
                    <option value="dark">{l("Dark", "深色")}</option>
                  </select>
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Language", "语言")}</div>
                <select
                  aria-label={l("Language", "语言")}
                  value={locale}
                  onChange={(event) => language(event.target.value as Locale)}
                >
                  <option value="zh-CN">简体中文</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div className="settings-row">
                <div>{l("Main Window", "主窗口")}</div>
                <div>
                  {check(
                    "showSchemas",
                    "Show objects under schema in navigation pane",
                    "在导航栏按模式显示对象",
                  )}
                  {check(
                    "showTableObjects",
                    "Show objects under table in navigation pane",
                    "在导航栏显示表下的字段",
                  )}
                  {font("object")}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Confirm Dialog", "确认对话框")}</div>
                <div>
                  {check(
                    "safeConfirm",
                    "Use safe confirm dialog",
                    "使用操作确认对话框",
                  )}
                  {check(
                    "askSaveQuery",
                    "Ask to save new queries before closing",
                    "关闭前询问是否保存查询",
                  )}
                  {check(
                    "askSaveTable",
                    "Ask before discarding table changes",
                    "关闭表前询问是否放弃更改",
                  )}
                  {check(
                    "sqlPreview",
                    "Show SQL preview before saving records",
                    "保存数据前预览 SQL",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Database Items", "数据库对象")}</div>
                <div>{planned("Show function wizard", "显示函数向导")}</div>
              </div>
              <div className="settings-row">
                <div>{l("Update", "更新")}</div>
                <div>
                  {planned("Automatically check for updates", "自动检查更新")}
                </div>
              </div>
            </>
          )}
          {section === "tabs" && (
            <>
              <div className="settings-row">
                <div>{l("On Startup", "启动时")}</div>
                <div>
                  {[
                    ["objects", "Open Objects tab only", "仅打开对象标签页"],
                    [
                      "continue",
                      "Continue where you left off",
                      "继续上次的工作区",
                    ],
                  ].map(([value, en, zh]) => (
                    <label className="setting-check" key={value}>
                      <input
                        type="radio"
                        name="startup"
                        value={value}
                        checked={prefs.startup === value}
                        onChange={() => set("startup", value)}
                      />
                      {l(en, zh)}
                    </label>
                  ))}
                  {planned(
                    "Open a specific set of tabs",
                    "打开指定的一组标签页",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Open Tabs", "打开标签页")}</div>
                <div>
                  <p>{l("Main window", "主窗口")}</p>
                  {check(
                    "multipleTabs",
                    "Allow opening multiple forms for same object",
                    "允许同一对象打开多个标签页",
                  )}
                  {planned("Open tabs in new windows", "在新窗口中打开标签页")}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Tab Bar Style", "标签栏样式")}</div>
                <div>
                  {check(
                    "alwaysTabs",
                    "Always show the tab bar",
                    "始终显示标签栏",
                  )}
                </div>
              </div>
            </>
          )}
          {section === "insight" && (
            <>
              <div className="settings-row">
                <div>{l("Code Completion", "代码补全")}</div>
                <div>
                  {check("completion", "Use code completion", "启用代码补全")}
                  {check(
                    "autoCompletion",
                    "Show suggestions while typing",
                    "输入时自动显示建议",
                  )}
                  {check(
                    "selectFirst",
                    "Auto select first suggestion",
                    "自动选择第一个建议",
                  )}
                  {planned(
                    "Include system objects in completion info",
                    "补全信息包含系统对象",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Hover Info", "悬停信息")}</div>
                <div>
                  {check(
                    "hoverInfo",
                    "Show details when hovering over SQL elements",
                    "悬停时显示 SQL 对象信息",
                  )}
                  {number(
                    "hoverDelay",
                    0,
                    5000,
                    "Hover delay",
                    "悬停延迟",
                    "ms",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Navigation", "代码导航")}</div>
                <div>
                  {planned(
                    "Cmd-click resolve identifier references locally first",
                    "Cmd 单击优先解析本地标识符",
                  )}
                  {planned(
                    "Refactoring and real-time schema diagnostics",
                    "重构与实时模式错误检查",
                  )}
                </div>
              </div>
            </>
          )}
          {section === "editor" && (
            <>
              <div className="settings-row">
                <div>{l("Large SQL", "大文件")}</div>
                <div>
                  {number(
                    "maxSqlMB",
                    1,
                    100,
                    "Disable highlighting and completion above",
                    "超过此大小关闭高亮和补全",
                    "MB",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Show", "显示")}</div>
                <div>
                  {check("lineNumbers", "Show line number", "显示行号")}
                  {check("folding", "Use code folding", "启用代码折叠")}
                  {check("brackets", "Use brace highlighting", "启用括号匹配")}
                  {check(
                    "highlighting",
                    "Use syntax highlighting",
                    "启用语法高亮",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Text Layout", "文本布局")}</div>
                <div>
                  {check(
                    "spaces",
                    "Insert spaces when pressing Tab",
                    "按 Tab 时插入空格",
                  )}
                  {number("tabWidth", 1, 8, "Tab width", "Tab 宽度")}
                  {check("wordWrap", "Use word wrap", "自动换行")}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Editor Font", "编辑器字体")}</div>
                {font("editor")}
              </div>
              <div className="settings-row">
                <div>{l("Syntax Colors", "语法颜色")}</div>
                <div>
                  <div className="color-settings">
                    {(
                      [
                        [
                          "commonColor",
                          "Common",
                          "普通文本",
                          dark ? "#e7e9ef" : "#24262b",
                        ],
                        ["keywordColor", "Keyword", "关键字", ""],
                        ["commentColor", "Comment", "注释", ""],
                        ["stringColor", "String", "字符串", ""],
                        ["numberColor", "Number", "数字", ""],
                        [
                          "backgroundColor",
                          "Background",
                          "背景",
                          dark ? "#25272c" : "#ffffff",
                        ],
                      ] as const
                    ).map(([key, en, zh, fallback]) => (
                      <label key={key}>
                        {l(en, zh)}
                        <input
                          type="color"
                          value={prefs[key] || fallback}
                          onChange={(event) => set(key, event.target.value)}
                        />
                      </label>
                    ))}
                  </div>
                  <p>
                    {l(
                      "Common text and background follow appearance until customized. Restore defaults to follow appearance again.",
                      "普通文本和背景默认跟随外观。选色后使用自定义颜色，恢复默认值后重新跟随外观。",
                    )}
                  </p>
                </div>
              </div>
              <div className="settings-row">
                <div>{l("SQL Preview", "SQL 预览")}</div>
                <div className="settings-sql-preview">
                  <CodeMirror
                    aria-label={l("SQL editor preview", "SQL 编辑器预览")}
                    value={preview}
                    extensions={sqlEditor.extensions}
                    basicSetup={sqlEditor.basicSetup}
                    indentWithTab={false}
                    theme="none"
                    height="180px"
                    onChange={setPreview}
                  />
                </div>
              </div>
            </>
          )}
          {section === "records" && (
            <>
              <div className="settings-row">
                <div>{l("Records", "记录")}</div>
                <div>
                  {check("limitRecords", "Limit records", "限制每页记录")}
                  {number(
                    "pageSize",
                    1,
                    10000,
                    "Records per page",
                    "每页记录数",
                  )}
                  {check(
                    "autoApply",
                    "Auto-apply single-cell changes",
                    "自动提交单元格更改",
                  )}
                  {planned(
                    "Auto begin transaction for SQL sessions",
                    "SQL 会话自动开始事务",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Grid", "表格")}</div>
                <div>
                  {font("grid")}
                  <label className="setting-line">
                    {l("Row Shading", "行底纹")}
                    <select
                      value={prefs.rowShading}
                      onChange={(event) =>
                        set("rowShading", Number(event.target.value))
                      }
                    >
                      <option value={0}>{l("None", "无")}</option>
                      <option value={2}>
                        {l("Every Other Row", "每隔一行")}
                      </option>
                      <option value={3}>
                        {l("Every Third Row", "每三行")}
                      </option>
                    </select>
                  </label>
                  {number("gridZoom", 75, 200, "Zoom", "缩放", "%")}
                  <label className="setting-line">
                    {l("Pending records color", "待提交记录颜色")}
                    <input
                      type="color"
                      value={prefs.pendingColor}
                      onChange={(event) =>
                        set("pendingColor", event.target.value)
                      }
                    />
                  </label>
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Data Profiling", "数据剖析")}</div>
                <div>
                  {planned("Bar and spotlight colors", "条形图和高亮颜色")}
                  {planned("MongoDB time zone offset", "MongoDB 时区偏移")}
                </div>
              </div>
            </>
          )}
          {section === "ai" && (
            <>
              <div className="settings-row">
                <div>AI</div>
                <div>
                  {check("showAI", "Show AI features", "显示 AI 功能")}
                  {check("aiEnabled", "Enable AI Assistant", "启用 AI 助手")}
                  <p className="muted">
                    {l(
                      "Configure a compatible chat-completions service. Each request is sent only when you click Ask AI.",
                      "配置兼容 chat-completions 的服务，每次点击询问 AI 时发送请求。",
                    )}
                  </p>
                </div>
              </div>
              {(["aiEndpoint", "aiModel"] as const).map((key) => (
                <div className="settings-row" key={key}>
                  <label htmlFor={key}>
                    {key === "aiEndpoint"
                      ? l("Service URL", "服务地址")
                      : l("Model", "模型")}
                  </label>
                  <input
                    id={key}
                    value={prefs[key]}
                    placeholder={
                      key === "aiEndpoint"
                        ? "https://host/v1/chat/completions"
                        : "model-name"
                    }
                    onChange={(event) => set(key, event.target.value)}
                  />
                </div>
              ))}
              <div className="settings-row">
                <div>{l("Ask AI Language", "AI 回复语言")}</div>
                <select
                  aria-label={l("Ask AI Language", "AI 回复语言")}
                  value={prefs.aiLanguage}
                  onChange={(event) => set("aiLanguage", event.target.value)}
                >
                  <option value="auto">{l("Auto", "自动")}</option>
                  <option value="zh-CN">简体中文</option>
                  <option value="en">English</option>
                </select>
              </div>
            </>
          )}
          {section === "recovery" && (
            <>
              <div className="settings-row">
                <div>{l("Modified Queries", "已修改的查询")}</div>
                <select
                  aria-label={l("Query autosave", "查询自动保存")}
                  value={prefs.queryAutosave}
                  onChange={(event) =>
                    set("queryAutosave", Number(event.target.value))
                  }
                >
                  {[0, 15, 30, 60, 180, 300].map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {seconds
                        ? l(`Every ${seconds} seconds`, `每 ${seconds} 秒`)
                        : l("Disabled", "关闭")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="settings-row">
                <div>{l("Other Workspaces", "其他工作区")}</div>
                <div>
                  {planned("Autosave modified models", "自动保存已修改的模型")}
                  {planned(
                    "Autosave modified BI workspaces",
                    "自动保存已修改的 BI 工作区",
                  )}
                </div>
              </div>
            </>
          )}
          {section === "environment" && (
            <>
              <div className="settings-row">
                <div>{l("External Editor", "外部编辑器")}</div>
                <div className="path-field">
                  <input
                    aria-label={l("External Editor", "外部编辑器")}
                    value={prefs.externalEditor}
                    onChange={(event) =>
                      set("externalEditor", event.target.value)
                    }
                  />
                  <button onClick={() => void pickEditor()}>…</button>
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Executables", "可执行程序")}</div>
                <div>
                  {[
                    "SQL*Plus",
                    "Mongo Shell",
                    "MongoDump",
                    "MongoRestore",
                    "MongoImport",
                    "MongoExport",
                    "SnowSQL",
                    "OCI / ORACLE_HOME / TNS_ADMIN",
                  ].map((name) => (
                    <label className="setting-line unavailable" key={name}>
                      {name}
                      <input disabled placeholder={pending} />
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}
          {section === "logging" && (
            <>
              <div className="settings-row">
                <div>{l("Logs Location", "日志位置")}</div>
                <div>
                  <div className="path-field">
                    <input
                      aria-label={l("Logs Location", "日志位置")}
                      value={logDirectory}
                      title={logDirectory}
                      readOnly
                    />
                    <button
                      aria-label={l("Choose log folder", "选择日志目录")}
                      disabled={choosingLogDirectory}
                      onClick={() => void pickLogDirectory()}
                    >
                      …
                    </button>
                  </div>
                  <button onClick={() => void openLogDirectory()}>
                    {l("Show in file manager", "在文件管理器中显示")}
                  </button>
                </div>
              </div>
              <div className="settings-row">
                <div>{l("History Logging", "历史日志")}</div>
                <div>
                  {check(
                    "historyLogging",
                    "Enable history logging",
                    "启用查询历史日志",
                  )}
                  {check(
                    "limitHistoryLogFiles",
                    "Maximum number of files to keep",
                    "限制历史日志文件数量",
                    !prefs.historyLogging,
                  )}
                  {number(
                    "logFiles",
                    1,
                    100,
                    "Number of history files",
                    "历史日志文件数量",
                    "",
                    !prefs.historyLogging || !prefs.limitHistoryLogFiles,
                  )}
                  {check(
                    "limitHistoryLogSize",
                    "Maximum size of each file",
                    "限制单个历史日志大小",
                    !prefs.historyLogging,
                  )}
                  {number(
                    "logSizeMB",
                    1,
                    1000,
                    "History file size",
                    "历史日志文件大小",
                    "MB",
                    !prefs.historyLogging || !prefs.limitHistoryLogSize,
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("Diagnostic Logging", "诊断日志")}</div>
                <div>
                  {check(
                    "diagnosticLogging",
                    "Enable diagnostic logging",
                    "启用诊断日志",
                  )}
                  {check(
                    "limitDiagnosticLogFiles",
                    "Maximum number of files to keep",
                    "限制诊断日志文件数量",
                    !prefs.diagnosticLogging,
                  )}
                  {number(
                    "diagnosticLogFiles",
                    1,
                    100,
                    "Number of diagnostic files",
                    "诊断日志文件数量",
                    "",
                    !prefs.diagnosticLogging || !prefs.limitDiagnosticLogFiles,
                  )}
                  {check(
                    "limitDiagnosticLogSize",
                    "Maximum size of each file",
                    "限制单个诊断日志大小",
                    !prefs.diagnosticLogging,
                  )}
                  {number(
                    "diagnosticLogSizeMB",
                    1,
                    1000,
                    "Diagnostic file size",
                    "诊断日志文件大小",
                    "MB",
                    !prefs.diagnosticLogging || !prefs.limitDiagnosticLogSize,
                  )}
                </div>
              </div>
              <p>
                {l(
                  "Changes apply to subsequent log writes. File counts include the current file for each log type. Oversized entries store a marked preview.",
                  "设置对后续日志写入生效。文件数量按日志类型分别计算，包含当前文件。单条日志超出大小限制时保存带标记的截断预览。",
                )}
              </p>
              <button onClick={() => void readLog()}>
                {l("View current log", "查看当前日志")}
              </button>
              {log && <pre className="settings-log">{log}</pre>}
            </>
          )}
          {section === "advanced" && (
            <>
              <div className="settings-row">
                <div>{l("General", "常规")}</div>
                <div>
                  {check(
                    "verifyCertificate",
                    "Verify server certificate against CA",
                    "验证数据库服务器 CA 证书",
                  )}
                  <p className="muted">
                    {l(
                      "Applies to new MySQL and PostgreSQL connections.",
                      "对新建的 MySQL 和 PostgreSQL 连接生效。",
                    )}
                  </p>
                  {number(
                    "maxResultRows",
                    1,
                    100000,
                    "Maximum displayed SQL result rows",
                    "SQL 结果最多显示行数",
                  )}
                </div>
              </div>
              <div className="settings-row">
                <div>{l("URI Protocol", "URI 协议")}</div>
                <div>
                  {planned(
                    "Register QueryDesk URI protocol",
                    "注册 QueryDesk URI 协议",
                  )}
                </div>
              </div>
            </>
          )}
          {message && (
            <p className="error" role="alert">
              {message}
            </p>
          )}
        </div>
        <footer className="settings-footer">
          <button onClick={() => {
            reset(keys[section]);
            if (section === 'general') setTheme('system');
          }}>
            {l("Restore Defaults", "恢复默认值")}
          </button>
          <button onClick={close}>{l("Close", "关闭")}</button>
        </footer>
      </section>
    </div>
  );
}

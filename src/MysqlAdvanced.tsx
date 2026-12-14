import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText } from "lucide-react";
import { MysqlSettingsLocation } from "./MysqlSettingsLocation";
import { defaultMysqlAdvanced, type MysqlAdvanced as AdvancedSettings } from "./api";

interface Props {
  value?: AdvancedSettings;
  chinese: boolean;
  disabled: boolean;
  change: (value: AdvancedSettings) => void;
  settingsLocation: string;
  sharedLocation?: boolean;
  changeSettingsLocation: (path: string) => void;
  driverVersion: "Default" | "Legacy";
  changeDriverVersion: (driver: "Default" | "Legacy") => void;
  openCompatibility?: () => void;
}

const characterSets = [
  "Auto", "None", "armscii8", "ascii", "big5", "binary", "cp1250", "cp1251", "cp1256", "cp1257",
  "cp850", "cp852", "cp866", "cp932", "dec8", "eucjpms", "euckr", "gb18030", "gb2312", "gbk",
  "geostd8", "greek", "hebrew", "hp8", "keybcs2", "koi8r", "koi8u", "latin1", "latin2", "latin5",
  "latin7", "macce", "macroman", "sjis", "swe7", "tis620", "ujis", "utf8", "utf8mb4",
];

/** Show the verified MySQL Advanced controls and preserve their profile settings. */
export function MysqlAdvanced({ value, chinese, disabled, change, settingsLocation, sharedLocation, changeSettingsLocation, driverVersion, changeDriverVersion, openCompatibility }: Props) {
  const settings = value ?? defaultMysqlAdvanced;
  const queryDialog = useRef<HTMLDialogElement>(null);
  const [queryDraft, setQueryDraft] = useState(settings.initialQueries);

  /** Update one advanced setting without replacing the other saved options. */
  function update<K extends keyof AdvancedSettings>(key: K, next: AdvancedSettings[K]) {
    change({ ...settings, [key]: next });
  }

  /** Open the initial-query editor with the last applied text. */
  function openQueries() {
    setQueryDraft(settings.initialQueries);
    queryDialog.current?.showModal();
  }

  /** Save the query editor draft only after the user presses Apply. */
  function applyQueries(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update("initialQueries", queryDraft);
    queryDialog.current?.close();
  }

  /** Render a labelled checkbox and retain the field's existing value. */
  function toggle(label: string, checked: boolean, key: keyof AdvancedSettings) {
    return <label className="advanced-toggle"><input type="checkbox" checked={checked} disabled={disabled}
      onChange={(event) => update(key, event.target.checked)} />{label}</label>;
  }

  /** Render a timeout row whose number field follows its checkbox state. */
  function timeout(label: string, enabledKey: keyof AdvancedSettings, secondsKey: keyof AdvancedSettings) {
    const enabled = Boolean(settings[enabledKey]);
    const seconds = Number(settings[secondsKey]);
    return <div className="advanced-timeout" key={label}>
      {toggle(label, enabled, enabledKey)}
      <input aria-label={label} type="number" min={0} value={seconds} disabled={disabled || !enabled}
        onChange={(event) => update(secondsKey, Math.max(0, Number(event.target.value)))} />
    </div>;
  }

  const labels = chinese
    ? { driver: "客户端驱动版本：", charset: "客户端字符集：", keepalive: "保活间隔（秒）：", connection: "连接超时（秒）：", read: "读超时（秒）：", write: "写超时（秒）：", compression: "使用压缩", auto: "自动连接", socket: "使用 Socket 文件：", sessions: "限制连接会话数：", queries: "初始查询：", compatibility: "兼容性" }
    : { driver: "Client Driver Version:", charset: "Client Character Set:", keepalive: "Keepalive interval (sec):", connection: "Connection Timeout (sec):", read: "Read Timeout (sec):", write: "Write Timeout (sec):", compression: "Use compression", auto: "Auto connect", socket: "Use socket file:", sessions: "Limit connection sessions:", queries: "Initial Queries:", compatibility: "Compatibility" };

  return <>
    <div className="advanced-settings-grid">
      <MysqlSettingsLocation value={settingsLocation} chinese={chinese} disabled={disabled}
        shared={sharedLocation} change={changeSettingsLocation} />
      <label htmlFor="mysql-driver-version">{labels.driver}</label>
      <select id="mysql-driver-version" value={driverVersion} disabled={disabled}
        onChange={(event) => changeDriverVersion(event.target.value === "Legacy" ? "Legacy" : "Default")}>
        <option>Default</option><option>Legacy</option>
      </select>
      <label htmlFor="mysql-character-set">{labels.charset}</label>
      <select id="mysql-character-set" value={settings.characterSet} disabled={disabled} onChange={(event) => update("characterSet", event.target.value)}>
        {characterSets.map((charset) => <option key={charset}>{charset}</option>)}
      </select>
      {settings.characterSet === "None" && <>
        <label htmlFor="mysql-encoding">Encoding:</label>
        <select id="mysql-encoding" value={settings.encoding} disabled title={chinese ? "编码转换尚未接入" : "Encoding conversion is not implemented yet"}><option>{settings.encoding}</option></select>
      </>}
      <div />
      <div className="advanced-timeout-list">
        {timeout(labels.keepalive, "keepaliveEnabled", "keepaliveSeconds")}
        {timeout(labels.connection, "connectionTimeoutEnabled", "connectionTimeoutSeconds")}
        {timeout(labels.read, "readTimeoutEnabled", "readTimeoutSeconds")}
        {timeout(labels.write, "writeTimeoutEnabled", "writeTimeoutSeconds")}
      </div>
      <div />{toggle(labels.compression, settings.compression, "compression")}
      <div />{toggle(labels.auto, settings.autoConnect, "autoConnect")}
      {toggle(labels.socket, settings.socketEnabled, "socketEnabled")}
      <input aria-label={labels.socket} value={settings.socketPath} disabled={disabled || !settings.socketEnabled}
        onChange={(event) => update("socketPath", event.target.value)} />
      {toggle(labels.sessions, settings.sessionLimitEnabled, "sessionLimitEnabled")}
      <input aria-label={labels.sessions} type="number" min={0} value={settings.sessionLimit}
        disabled={disabled || !settings.sessionLimitEnabled}
        onChange={(event) => update("sessionLimit", Math.max(0, Number(event.target.value)))} />
      <label htmlFor="mysql-initial-queries">{labels.queries}</label>
      <div className="initial-query-field">
        <input id="mysql-initial-queries" value={settings.initialQueries.replace(/\s+/g, " ")}
          readOnly disabled={disabled} onClick={openQueries} />
        <button type="button" aria-label={chinese ? "编辑初始查询" : "Edit initial queries"}
          disabled={disabled} onClick={openQueries}>…</button>
      </div>
      <div />
      <button type="button" className="advanced-compatibility" disabled={disabled || !openCompatibility} onClick={openCompatibility}>
        {labels.compatibility}
      </button>
    </div>
    {createPortal(
      <dialog ref={queryDialog} className="initial-query-dialog" aria-labelledby="initial-query-title"
        onCancel={(event) => { event.preventDefault(); queryDialog.current?.close(); }}>
      <form onSubmit={applyQueries}>
        <h2 id="initial-query-title">{labels.queries}</h2>
        <textarea aria-label={labels.queries} autoFocus value={queryDraft} onChange={(event) => setQueryDraft(event.target.value)} />
        <footer><button type="button" onClick={() => queryDialog.current?.close()}>{chinese ? "取消" : "Cancel"}</button>
          <button type="submit" className="primary">{chinese ? "应用" : "Apply"}</button></footer>
      </form>
      </dialog>, document.body)}
  </>;
}

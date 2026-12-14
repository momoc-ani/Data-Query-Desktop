import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, Database, FolderOpen, LockKeyhole, PanelLeft, Server, X } from "lucide-react";
import { call, defaultMysqlAdvanced, defaultMysqlSsl, drivers, type Kind, type Profile } from "./api";
import type { Locale, Translate } from "./i18n";
import { ConnectionUriDialog } from "./ConnectionUriDialog";
import { ConnectionPicker, rememberConnectionKind } from "./ConnectionPicker";
import { MysqlDatabases } from "./MysqlDatabases";
import { MysqlAdvanced } from "./MysqlAdvanced";
import { MysqlCompatibility } from "./MysqlCompatibility";
import { MysqlSsl } from "./MysqlSsl";
import { MysqlHttp } from "./MysqlHttp";
import { MysqlProfileConfirm, MysqlProfiles, type MysqlProfileDraft } from "./MysqlProfiles";
import { MysqlSsh } from "./MysqlSsh";

const mysqlTabs = [
  ["general", "General", "常规"], ["advanced", "Advanced", "高级"],
  ["databases", "Databases", "数据库"], ["ssl", "SSL", "SSL"],
  ["ssh", "SSH", "SSH"], ["http", "HTTP", "HTTP"],
  ["compatibility", "Compatibility", "兼容性"], ["remarks", "Remarks", "备注"],
] as const;
type ConnectionSection = typeof mysqlTabs[number][0];
const draftSections: readonly ConnectionSection[] = ["general", "advanced", "ssl", "remarks"];

const defaults: Profile = {
  id: "",
  name: "",
  kind: "sqlite",
  host: "127.0.0.1",
  port: 0,
  username: "",
  database: "",
  path: "",
  remarks: "",
  mysqlAdvanced: defaultMysqlAdvanced,
  mysqlSsl: { ...defaultMysqlSsl, transportConfigured: true },
};
/** Build driver defaults shared by type selection and URI import. */
function newProfile(kind: Kind): Profile {
  return {
    ...defaults,
    kind,
    savePassword: kind === "mysql",
    host: kind === "mysql" ? "localhost" : defaults.host,
    port: kind === "mysql" ? 3306 : kind === "postgres" ? 5432 : 0,
    username: kind === "mysql" ? "root" : kind === "postgres" ? "postgres" : "",
  };
}

interface Props {
  t: Translate;
  locale: Locale;
  current?: Profile;
  currentPassword: string;
  close: () => void;
  saved: (profile: Profile, password: string) => Promise<void>;
}

/** Route new connections through the type picker and edit existing profiles directly. */
export function ConnectionDialog(props: Props) {
  const [kind, selectKind] = useState<Kind>();
  const [configuring, setConfiguring] = useState(false);
  const [uriOpen, setUriOpen] = useState(false);
  const [imported, setImported] = useState<{ profile: Profile; password: string; revision: number }>();
  if (props.current) return <ConnectionForm {...props} />;
  return (
    <>
      <ConnectionPicker
        t={props.t}
        locale={props.locale}
        close={props.close}
        hidden={configuring}
        selectedKind={kind}
        openUri={() => setUriOpen(true)}
        next={(selected) => {
          if (selected !== kind) setImported(undefined);
          selectKind(selected);
          setConfiguring(true);
        }}
      />
      {kind && (
        <div hidden={!configuring}>
          <ConnectionForm
            key={`${kind}-${imported?.revision ?? 0}`}
            {...props}
            initialKind={kind}
            initialProfile={imported?.profile}
            currentPassword={imported?.password ?? props.currentPassword}
            back={() => setConfiguring(false)}
          />
        </div>
      )}
      {uriOpen && <ConnectionUriDialog profile={newProfile("mysql")} password=""
        locale={props.locale} t={props.t} empty close={() => setUriOpen(false)}
        apply={(profile, password) => {
          setImported((previous) => ({ profile, password, revision: (previous?.revision ?? 0) + 1 }));
          selectKind("mysql");
          setUriOpen(false);
          setConfiguring(true);
        }} />}
    </>
  );
}

/** Let the user create or edit a connection and verify the supplied settings. */
function ConnectionForm({
  t,
  locale,
  current,
  currentPassword,
  close,
  saved,
  initialKind = "sqlite",
  initialProfile,
  back,
}: Props & { initialKind?: Kind; initialProfile?: Profile; back?: () => void }) {
  const [profile, setProfile] = useState(() => current ?? initialProfile ?? newProfile(initialKind));
  const [section, setSection] = useState<ConnectionSection>("general");
  const [settingsLocation, setSettingsLocation] = useState("");
  const [driverVersion, setDriverVersion] = useState<"Default" | "Legacy">("Default");
  const advancedPreview = profile.kind === "mysql" && (driverVersion === "Legacy" || settingsLocation.trim() !== "");
  const [compatibilityVisible, setCompatibilityVisible] = useState(false);
  const [compatibilityEnabled, setCompatibilityEnabled] = useState(false);
  const [tunnel, setTunnel] = useState<"ssh" | "http">();
  const [password, setPassword] = useState(currentPassword);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [uriOpen, setUriOpen] = useState(false);
  const [profilesOpen, setProfilesOpen] = useState(false);
  const [drafts, setDrafts] = useState<MysqlProfileDraft[]>([]);
  const [selectedDraft, setSelectedDraft] = useState(-1);
  const [editingDraft, setEditingDraft] = useState<number>();
  const [confirmDraft, setConfirmDraft] = useState(false);
  const draft = drafts[selectedDraft];
  const general = draft?.general ?? profile;
  const ssl = draft?.ssl ?? profile.mysqlSsl;
  const displayedPassword = draft ? draft.password : password;
  const sshEnabled = !draft && tunnel === "ssh";
  const httpEnabled = !draft && tunnel === "http";
  const tabs = mysqlTabs.filter(([key]) => key !== "compatibility" || (!draft && compatibilityVisible));
  const availableTabs = draft ? tabs.filter(([key]) => draftSections.includes(key)) : tabs;
  const profileToggleLabel = locale === "zh-CN" ? "显示或隐藏连接配置档" : "Hide or show the Connection Profile";

  /** Update one connection property while retaining the other fields. */
  function field<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
  }

  /** Update the general field in the selected draft or in the main connection. */
  function generalField<K extends keyof MysqlProfileDraft["general"]>(key: K, value: Profile[K]) {
    if (!draft) field(key, value);
    else setDrafts((previous) => previous.map((item, index) => index === selectedDraft
      ? { ...item, general: { ...item.general, [key]: value } } : item));
  }

  /** Keep the password typed for this draft separate from the main connection password. */
  function changePassword(value: string) {
    if (!draft) setPassword(value);
    else setDrafts((previous) => previous.map((item, index) => index === selectedDraft ? { ...item, password: value } : item));
  }

  /** Store Advanced edits in the current profile without changing other drafts. */
  function changeAdvanced(value: MysqlProfileDraft["advanced"]) {
    if (!draft) field("mysqlAdvanced", value);
    else setDrafts((previous) => previous.map((item, index) => index === selectedDraft ? { ...item, advanced: value } : item));
  }

  /** Store SSL settings for the profile currently being edited. */
  function changeSsl(value: MysqlProfileDraft["ssl"]) {
    if (!draft) field("mysqlSsl", value);
    else setDrafts((previous) => previous.map((item, index) => index === selectedDraft ? { ...item, ssl: value } : item));
  }

  /** Retain the selected client driver separately for each profile. */
  function changeDriver(value: MysqlProfileDraft["driverVersion"]) {
    if (!draft) setDriverVersion(value);
    else setDrafts((previous) => previous.map((item, index) => index === selectedDraft ? { ...item, driverVersion: value } : item));
  }

  /** Show the chosen draft without changing which profile is active. */
  function selectDraft(index: number) {
    setSelectedDraft(index);
    if (index !== -1 && !draftSections.includes(section)) setSection(section === "compatibility" ? "advanced" : "general");
    setMessage("");
    setFailed(false);
  }

  /** Seed a draft from its source with independent Advanced and SSL settings. */
  function appendDraft(sourceIndex: number, editName: boolean) {
    const source = drafts[sourceIndex];
    const { host, port, username, savePassword } = source?.general ?? profile;
    const defaultName = locale === "zh-CN" ? "新配置档" : "New Profile";
    const base = source?.name ?? defaultName;
    let name = source ? `${base} 1` : base;
    let suffix = source ? 2 : 1;
    while (drafts.some((item) => item.name === name)) name = `${base} ${suffix++}`;
    const advanced = { ...(source?.advanced ?? profile.mysqlAdvanced ?? defaultMysqlAdvanced) };
    const ssl = { ...(source?.ssl ?? profile.mysqlSsl ?? defaultMysqlSsl) };
    const newDraft = { name, general: { host, port, username, savePassword }, password: "",
      advanced, ssl, driverVersion: source?.driverVersion ?? driverVersion };
    setDrafts((previous) => [...previous, newDraft]);
    selectDraft(drafts.length);
    if (editName) {
      setEditingDraft(drafts.length);
    }
  }

  /** Commit the inline name, keeping the default if the input was cleared. */
  function finishRename(index: number, name: string) {
    setDrafts((previous) => previous.map((item, itemIndex) => itemIndex === index
      ? { ...item, name: name.trim() || item.name } : item));
    setEditingDraft(undefined);
  }

  /** Choose an existing SQLite file or the path for a new one. */
  async function pickFile(create: boolean) {
    try {
      const filters = [
        { name: "SQLite", extensions: ["sqlite", "sqlite3", "db", "db3"] },
      ];
      const path = create
        ? await save({ filters, defaultPath: "database.sqlite" })
        : await open({ filters, multiple: false });
      if (typeof path === "string")
        setProfile((p) => ({
          ...p,
          path,
          name: p.name || path.split(/[/\\]/).pop() || "",
        }));
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
    }
  }

  /** Move keyboard focus between the implemented connection tabs. */
  function switchSection(event: React.KeyboardEvent<HTMLButtonElement>) {
    const sections = availableTabs.map(([key]) => key);
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === "ArrowLeft" ? -1 : 1;
    let index = (sections.indexOf(section) + offset + sections.length) % sections.length;
    if (event.key === "Home") index = 0;
    if (event.key === "End") index = sections.length - 1;
    const next = sections[index];
    setSection(next);
    document.getElementById(`mysql-${next}-tab`)?.focus();
  }

  /** Switch the draft transport and clear feedback from the previous transport. */
  function changeTunnel(next: typeof tunnel) {
    setTunnel(next);
    setMessage("");
    setFailed(false);
  }

  /** Refresh a draft's database choices with an isolated short-lived connection. */
  async function refreshDatabases() {
    if (draft) return;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const names = await call<string[]>("preview_databases", { profile, password });
      setProfile((previous) => {
        const list = previous.mysqlDatabases ?? { enabled: true, entries: [] };
        const known = new Set(list.entries.map((entry) => entry.name));
        const added = names.filter((name) => !known.has(name)).map((name) => ({ name, enabled: false, autoOpen: false }));
        return { ...previous, mysqlDatabases: { ...list, entries: [...list.entries, ...added] } };
      });
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  /** Validate the profile and run the requested test or save operation. */
  async function submit(test: boolean) {
    if (draft || (!test && drafts.length)) return;
    setBusy(true);
    setMessage("");
    setFailed(false);
    const next = {
      ...profile,
      name: profile.name.trim(),
      database: profile.database.trim(),
      host: profile.host.trim(),
    };
    try {
      if (!test && next.kind === "mysql" && next.mysqlDatabases?.enabled) {
        const names = next.mysqlDatabases.entries.map((entry) => entry.name);
        if (names.some((name) => !name.trim()) || new Set(names).size !== names.length) {
          throw new Error(chinese ? "数据库名称不能为空或重复。" : "Database names must be nonempty and unique.");
        }
      }
      if (test) {
        await call("test_connection", { profile: next, password });
        setMessage(t("connectionTested"));
      } else {
        await saved(
          await call<Profile>("save_profile", { profile: next, password: next.kind === "mysql" && next.savePassword ? password : null }),
          password,
        );
        if (!current) rememberConnectionKind(next.kind);
        close();
      }
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  const canTest =
    !draft && !tunnel && !advancedPreview && !(profile.kind === "mysql" && compatibilityEnabled) && (profile.kind === "sqlite"
      ? profile.path.trim()
      : profile.host.trim() &&
        profile.username.trim() &&
        Number.isInteger(profile.port) &&
        profile.port > 0 &&
        profile.port <= 65535);
  const valid = Boolean(profile.name.trim() && (draft
    ? general.host.trim() && general.username.trim() && Number.isInteger(general.port) && general.port > 0 && general.port <= 65535
    : !drafts.length && canTest));
  const mysql = profile.kind === "mysql";
  const chinese = locale === "zh-CN";
  return (
    <div className="modal-backdrop">
      <form
        className={`dialog ${mysql ? "mysql-connection-dialog" : ""} ${mysql && section === "advanced" ? "advanced-active" : ""}${profilesOpen ? " with-profiles" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="connection-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) {
            if (draft) setConfirmDraft(true);
            else void submit(false);
          }
        }}
      >
        {mysql && profilesOpen && <MysqlProfiles chinese={chinese} drafts={drafts} selected={selectedDraft}
          editing={editingDraft} busy={busy} add={() => appendDraft(-1, true)} select={selectDraft}
          duplicate={(index) => appendDraft(index, false)} rename={setEditingDraft} finishRename={finishRename} />}
        <div className="dialog-title">
          <Database size={19} />
          <h2 id="connection-title">
            {t(current ? "editConnection" : "newConnection")}
            {mysql && " (MySQL)"}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t("close")}
            disabled={busy}
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
        {mysql && (
          <>
            <div className="connection-sections" role="tablist" aria-label={chinese ? "连接设置" : "Connection settings"}>
              {tabs.map(([key, english, chineseLabel]) => (
                <button key={key} type="button" role="tab" aria-selected={section === key}
                  aria-controls={`mysql-${key}-panel`} id={`mysql-${key}-tab`}
                  tabIndex={section === key ? 0 : -1} disabled={busy || !availableTabs.some(([available]) => available === key)}
                  onClick={() => setSection(key)} onKeyDown={switchSection}>
                  {chinese ? chineseLabel : english}
                </button>
              ))}
            </div>
            {draft && <p className="mysql-selected-profile">{chinese ? "配置档名称" : "Profile Name"}: {draft.name}</p>}
            <div className={`connection-diagram ${failed ? "failed" : ""}`} aria-hidden="true">
              <div><Database size={36} strokeWidth={1.3} /><span>QueryDesk</span></div>
              <span className="connection-line">
                {(sshEnabled || (!httpEnabled && ssl?.useSsl)) && <LockKeyhole className="connection-ssl-lock" size={14} />}
                {failed && <AlertTriangle size={14} />}
              </span>
              {!draft && tunnel && <>
                <div><Server size={30} strokeWidth={1.5} /><span>{tunnel.toUpperCase()} {chinese ? "服务器" : "server"}</span></div>
                <span className="connection-line">{sshEnabled && <LockKeyhole className="connection-ssl-lock" size={14} />}</span>
              </>}
              <div><Database size={36} strokeWidth={1.3} /><span>{t("database")}</span></div>
            </div>
          </>
        )}
        <div className="connection-form-body" id={mysql ? "mysql-general-panel" : undefined}
          role={mysql ? "tabpanel" : undefined} aria-labelledby={mysql ? "mysql-general-tab" : undefined}
          hidden={mysql && section !== "general"}>
        <div className="form-grid">
          <label htmlFor="driver" hidden={mysql}>{t("driver")}</label>
          <select
            id="driver"
            hidden={mysql}
            disabled={Boolean(back)}
            value={profile.kind}
            onChange={(e) => {
              const kind = e.target.value as Kind;
              setProfile((p) => ({
                ...p,
                kind,
                port: kind === "mysql" ? 3306 : kind === "postgres" ? 5432 : 0,
                database: "",
                username:
                  kind === "mysql"
                    ? "root"
                    : kind === "postgres"
                      ? "postgres"
                      : "",
              }));
            }}
          >
            {Object.entries(drivers).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <label htmlFor="conn-name">{mysql ? (chinese ? "连接名称" : "Connection Name") : t("name")}</label>
          <input
            id="conn-name"
            autoFocus
            value={profile.name}
            readOnly={Boolean(draft)}
            onChange={(e) => field("name", e.target.value)}
            required
          />
          {profile.kind === "sqlite" ? (
            <>
              <label htmlFor="conn-path">{t("path")}</label>
              <div className="path-field">
                <input
                  id="conn-path"
                  value={profile.path}
                  onChange={(e) => field("path", e.target.value)}
                  placeholder="/path/to/database.sqlite"
                  required
                />
                <button
                  type="button"
                  title={t("browse")}
                  onClick={() => void pickFile(false)}
                >
                  <FolderOpen size={15} />
                </button>
                <button type="button" onClick={() => void pickFile(true)}>
                  {t("createFile")}
                </button>
              </div>
            </>
          ) : (
            <>
              <label htmlFor="conn-host">{t("host")}</label>
              <input
                id="conn-host"
                value={general.host}
                onChange={(e) => generalField("host", e.target.value)}
                required
              />
              <label htmlFor="conn-port">{t("port")}</label>
              <input
                id="conn-port"
                type="number"
                min={1}
                max={65535}
                value={general.port}
                onChange={(e) => generalField("port", Number(e.target.value))}
                required
              />
              <label htmlFor="conn-user">{t("username")}</label>
              <input
                id="conn-user"
                value={general.username}
                onChange={(e) => generalField("username", e.target.value)}
                required
              />
              <label htmlFor="conn-password">{t("password")}</label>
              <input
                id="conn-password"
                type="password"
                placeholder={general.savePassword ? undefined : t("sessionPassword")}
                value={displayedPassword}
                onChange={(e) => changePassword(e.target.value)}
              />
              {mysql && <label className="connection-save-password">
                <input type="checkbox" checked={Boolean(general.savePassword)} disabled={busy}
                  onChange={(event) => generalField("savePassword", event.target.checked)} />
                {t("savePassword")}
              </label>}
              {!draft && <>
                <label htmlFor="conn-db">{t("database")}</label>
                <input id="conn-db" placeholder={t("databaseHint")} value={profile.database}
                  onChange={(e) => field("database", e.target.value)} />
              </>}
            </>
          )}
        </div>
        </div>
        {mysql && (
          <div className="connection-form-body connection-advanced" id="mysql-advanced-panel"
            role="tabpanel" aria-labelledby="mysql-advanced-tab" hidden={section !== "advanced"}>
            <MysqlAdvanced value={draft?.advanced ?? profile.mysqlAdvanced} chinese={chinese} disabled={busy}
              settingsLocation={settingsLocation} sharedLocation={Boolean(draft)} changeSettingsLocation={setSettingsLocation}
              driverVersion={draft?.driverVersion ?? driverVersion} changeDriverVersion={changeDriver}
              change={changeAdvanced} openCompatibility={draft ? undefined : () => {
                setCompatibilityVisible(true);
                setSection("compatibility");
                requestAnimationFrame(() => document.getElementById("mysql-compatibility-tab")?.focus());
              }} />
          </div>
        )}
        {mysql && (
          <div className="connection-form-body connection-ssl" id="mysql-ssl-panel"
            role="tabpanel" aria-labelledby="mysql-ssl-tab" hidden={section !== "ssl"}>
            <MysqlSsl value={ssl} chinese={chinese} disabled={busy} change={changeSsl} />
          </div>
        )}
        {mysql && (
          <div className="connection-form-body connection-databases" id="mysql-databases-panel"
            role="tabpanel" aria-labelledby="mysql-databases-tab" hidden={section !== "databases"}>
            <MysqlDatabases value={profile.mysqlDatabases ?? { enabled: false, entries: [] }}
              chinese={chinese} busy={busy} canRefresh={Boolean(canTest)}
              change={(value) => field("mysqlDatabases", value)} refresh={refreshDatabases} />
          </div>
        )}
        {mysql && (
          <div className="connection-form-body" id="mysql-ssh-panel"
            role="tabpanel" aria-labelledby="mysql-ssh-tab" hidden={section !== "ssh"}>
            <MysqlSsh enabled={sshEnabled} blocked={httpEnabled} chinese={chinese} busy={busy}
              toggle={(enabled) => changeTunnel(enabled ? "ssh" : undefined)} />
          </div>
        )}
        {mysql && (
          <div className="connection-form-body" id="mysql-http-panel"
            role="tabpanel" aria-labelledby="mysql-http-tab" hidden={section !== "http"}>
            <MysqlHttp enabled={httpEnabled} blocked={sshEnabled} chinese={chinese} busy={busy}
              toggle={(enabled) => changeTunnel(enabled ? "http" : undefined)} />
          </div>
        )}
        {mysql && compatibilityVisible && (
          <div className="connection-form-body connection-compatibility" id="mysql-compatibility-panel"
            role="tabpanel" aria-labelledby="mysql-compatibility-tab" hidden={section !== "compatibility"}>
            <MysqlCompatibility chinese={chinese} disabled={busy} enabled={compatibilityEnabled}
              toggle={setCompatibilityEnabled} />
          </div>
        )}
        {mysql && (
          <div className="connection-form-body connection-remarks" id="mysql-remarks-panel"
            role="tabpanel" aria-labelledby="mysql-remarks-tab" hidden={section !== "remarks"}>
            <label htmlFor="conn-remarks">{chinese ? "备注" : "Remarks"} *</label>
            <textarea id="conn-remarks" value={profile.remarks ?? ""}
              aria-describedby="conn-remarks-note"
              onChange={(event) => field("remarks", event.target.value)} />
            <p id="conn-remarks-note">{chinese
              ? "* 改动将应用于此连接的所有配置档。"
              : "* Changes will be applied to all connection profiles."}</p>
          </div>
        )}
        {!draft && advancedPreview && <p className="connection-message" role="status">
          {chinese ? "设置目录和 Legacy 驱动仅供预览。清空设置目录并选择 Default 后可保存和测试。"
            : "Settings location and Legacy are preview options. Clear the location and select Default to save or test."}
        </p>}
        {!draft && tunnel && <div className="connection-message" role="status"><Server size={15} />
          {chinese ? `${tunnel.toUpperCase()} 草稿预览。隧道接通后即可保存和测试。` : `${tunnel.toUpperCase()} draft preview. Saving and testing are available once tunnel support is connected.`}
        </div>}
        {message && (
          <div className={`connection-message ${failed ? "error" : "positive"}`} role="status">
            {failed && <AlertTriangle size={14} />}
            <span>{failed && (chinese ? "操作失败　" : "Operation failed　")}{message}</span>
            <button type="button" className="icon-button" aria-label={chinese ? "关闭消息" : "Dismiss message"}
              onClick={() => { setMessage(""); setFailed(false); }}><X size={14} /></button>
          </div>
        )}
        {drafts.length > 0 && <p id="mysql-profile-preview" className="connection-message" role="status">
          {chinese ? "副配置档仅供预览。保存和切换活动配置档待接入。"
            : "Additional profiles are a preview. Saving and switching the active profile are pending."}
        </p>}
        <div className="dialog-actions">
          {mysql && <button type="button" title={profileToggleLabel} aria-label={profileToggleLabel} aria-pressed={profilesOpen}
            disabled={busy} onClick={() => setProfilesOpen((previous) => !previous)}><PanelLeft size={16} /></button>}
          {mysql && <button type="button" disabled={busy || Boolean(draft || tunnel)} onClick={() => setUriOpen(true)}>URI</button>}
          <button
            type="button"
            disabled={!canTest || busy}
            onClick={() => void submit(true)}
          >
            {t("test")}
          </button>
          <span />
          <button type="button" disabled={busy} onClick={close}>
            {t("cancel")}
          </button>
          {back && <button type="button" disabled={busy} onClick={back}>
            {chinese ? "上一步" : "Back"}
          </button>}
          <button className="primary" type="submit" disabled={!valid || busy}>
            {mysql ? (chinese ? "好" : "OK") : t("save")}
          </button>
        </div>
      </form>
      {confirmDraft && draft && <MysqlProfileConfirm chinese={chinese} name={draft.name} close={() => setConfirmDraft(false)} />}
      {uriOpen && <ConnectionUriDialog profile={profile} password={password} locale={locale} t={t}
        close={() => setUriOpen(false)}
        apply={(next, nextPassword) => {
          setProfile(next);
          setPassword(nextPassword);
          setMessage("");
          setFailed(false);
          setUriOpen(false);
        }} />}
    </div>
  );
}

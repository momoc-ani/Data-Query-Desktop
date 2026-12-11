import { useState } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { Database, FolderOpen, X } from "lucide-react";
import { call, drivers, type Kind, type Profile } from "./api";
import type { Locale, Translate } from "./i18n";
import { ConnectionPicker, rememberConnectionKind } from "./ConnectionPicker";

const defaults: Profile = {
  id: "",
  name: "",
  kind: "sqlite",
  host: "127.0.0.1",
  port: 0,
  username: "",
  database: "",
  path: "",
};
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
  if (props.current) return <ConnectionForm {...props} />;
  return (
    <>
      <ConnectionPicker
        t={props.t}
        locale={props.locale}
        close={props.close}
        hidden={configuring}
        next={(selected) => {
          selectKind(selected);
          setConfiguring(true);
        }}
      />
      {configuring && kind && (
        <ConnectionForm
          {...props}
          initialKind={kind}
          back={() => setConfiguring(false)}
        />
      )}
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
  back,
}: Props & { initialKind?: Kind; back?: () => void }) {
  const [profile, setProfile] = useState(() => current ?? {
    ...defaults,
    kind: initialKind,
    port: initialKind === "mysql" ? 3306 : initialKind === "postgres" ? 5432 : 0,
    username: initialKind === "mysql" ? "root" : initialKind === "postgres" ? "postgres" : "",
  });
  const [password, setPassword] = useState(currentPassword);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Update one connection property while retaining the other fields. */
  function field<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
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

  /** Validate the profile and run the requested test or save operation. */
  async function submit(test: boolean) {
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
      if (test) {
        await call("test_connection", { profile: next, password });
        setMessage(t("connectionTested"));
      } else {
        await saved(
          await call<Profile>("save_profile", { profile: next }),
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

  const valid =
    profile.name.trim() &&
    (profile.kind === "sqlite"
      ? profile.path.trim()
      : profile.host.trim() &&
        profile.username.trim() &&
        profile.port > 0 &&
        profile.port <= 65535);
  return (
    <div className="modal-backdrop">
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="connection-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) void submit(false);
        }}
      >
        <div className="dialog-title">
          <Database size={19} />
          <h2 id="connection-title">
            {t(current ? "editConnection" : "newConnection")}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t("close")}
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
        <div className="form-grid">
          <label htmlFor="driver">{t("driver")}</label>
          <select
            id="driver"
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
          <label htmlFor="conn-name">{t("name")}</label>
          <input
            id="conn-name"
            autoFocus
            value={profile.name}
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
                value={profile.host}
                onChange={(e) => field("host", e.target.value)}
                required
              />
              <label htmlFor="conn-port">{t("port")}</label>
              <input
                id="conn-port"
                type="number"
                min={1}
                max={65535}
                value={profile.port}
                onChange={(e) => field("port", Number(e.target.value))}
                required
              />
              <label htmlFor="conn-user">{t("username")}</label>
              <input
                id="conn-user"
                value={profile.username}
                onChange={(e) => field("username", e.target.value)}
                required
              />
              <label htmlFor="conn-password">{t("password")}</label>
              <input
                id="conn-password"
                type="password"
                placeholder={t("sessionPassword")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <label htmlFor="conn-db">{t("database")}</label>
              <input
                id="conn-db"
                placeholder={t("databaseHint")}
                value={profile.database}
                onChange={(e) => field("database", e.target.value)}
              />
            </>
          )}
        </div>
        {message && (
          <p className={failed ? "error" : "positive"} role="status">
            {message}
          </p>
        )}
        <div className="dialog-actions">
          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => void submit(true)}
          >
            {t("test")}
          </button>
          <span />
          {back && <button type="button" disabled={busy} onClick={back}>
            {locale === "zh-CN" ? "上一步" : "Back"}
          </button>}
          <button type="button" onClick={close}>
            {t("cancel")}
          </button>
          <button className="primary" type="submit" disabled={!valid || busy}>
            {t("save")}
          </button>
        </div>
      </form>
    </div>
  );
}

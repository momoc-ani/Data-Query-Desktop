import { useEffect, useRef, useState } from "react";
import { defaultMysqlSsl, type Profile } from "./api";
import type { Locale, Translate } from "./i18n";

interface Props {
  profile: Profile;
  password: string;
  locale: Locale;
  t: Translate;
  close: () => void;
  empty?: boolean;
  apply: (profile: Profile, password: string) => void;
}

const sslFlags = {
  "Conn.UseSSL": "useSsl",
  "Conn.SSL.UseAuthentication": "useAuthentication",
  "Conn.SSL.VerifyCAName": "verifyServerCertificate",
} as const;
const clientKeyPassword = "Conn.SSL.ClientKeyPassword";
const passwordPlaceholder = "<PASSWORD>";

/** Edit the verified MySQL URI fields without changing the form until Apply. */
export function ConnectionUriDialog({ profile, password, locale, t, close, apply, empty = false }: Props) {
  const chinese = locale === "zh-CN";
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(() => {
    if (empty) return "";
    const ssl = profile.mysqlSsl ?? defaultMysqlSsl;
    const params = new URLSearchParams({
      "Conn.Host": profile.host,
      "Conn.Name": profile.name,
      "Conn.Port": String(profile.port),
      "Conn.UseHTTP": "false",
      "Conn.UseSSH": "false",
      "Conn.UseSSL": String(ssl.useSsl),
      "Conn.UseSocketFile": "false",
      "Conn.Username": profile.username,
      "Conn.Password": passwordPlaceholder,
    });
    if (ssl.useSsl) {
      params.set("Conn.SSL.UseAuthentication", String(ssl.useAuthentication));
      if (ssl.useAuthentication) {
        params.set("Conn.SSL.VerifyCAName", String(ssl.verifyServerCertificate));
        params.set(clientKeyPassword, passwordPlaceholder);
      }
    } else if (!ssl.transportConfigured) {
      // An older profile without an explicit switch still uses the legacy TLS policy.
      params.delete("Conn.UseSSL");
    }
    return `navicat://conn.mysql?${params}`;
  });
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  /** Validate every supplied option before applying the supported connection fields. */
  function submit() {
    try {
      const uri = new URL(text.trim());
      if (uri.protocol !== "navicat:" || uri.hostname !== "conn.mysql" ||
        uri.pathname || uri.hash || uri.username || uri.password || uri.port) {
        throw new Error(chinese ? "请输入 MySQL 的 navicat://conn.mysql URI。" : "Enter a MySQL navicat://conn.mysql URI.");
      }
      const params = uri.searchParams;
      const fields = ["Conn.Host", "Conn.Name", "Conn.Port", "Conn.Username", "Conn.Password"];
      const flags = ["Conn.UseHTTP", "Conn.UseSSH", "Conn.UseSocketFile"];
      const ssl = { ...(profile.mysqlSsl ?? defaultMysqlSsl) };
      // Reject options whose behavior has not been connected to the backend yet.
      for (const [key, value] of params) {
        if (params.getAll(key).length !== 1) {
          throw new Error(chinese ? `参数重复：${key}` : `Duplicate parameter: ${key}`);
        }
        if (Object.hasOwn(sslFlags, key)) {
          if (value !== "true" && value !== "false") {
            throw new Error(chinese ? `参数必须为 true 或 false：${key}` : `Use true or false for ${key}.`);
          }
          ssl[sslFlags[key as keyof typeof sslFlags]] = value === "true";
          if (key === "Conn.UseSSL") ssl.transportConfigured = true;
          continue;
        }
        if (key === clientKeyPassword && value === passwordPlaceholder) continue;
        if (!fields.includes(key) && !(flags.includes(key) && value === "false")) {
          throw new Error(chinese ? `暂不支持此 URI 参数：${key}` : `Unsupported URI parameter: ${key}`);
        }
      }
      const portText = params.get("Conn.Port") ?? String(profile.port);
      const port = Number(portText);
      const host = params.get("Conn.Host") ?? profile.host;
      const username = params.get("Conn.Username") ?? profile.username;
      if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535 ||
        !host.trim() || !username.trim()) {
        throw new Error(chinese ? "请填写主机、用户名和 1–65535 的整数端口。" : "Provide a host, username and integer port from 1 to 65535.");
      }
      const incomingPassword = params.get("Conn.Password");
      apply({
        ...profile,
        name: params.get("Conn.Name") ?? profile.name,
        host,
        port,
        username,
        mysqlSsl: ssl,
      }, incomingPassword === null || incomingPassword === passwordPlaceholder ? password : incomingPassword);
    } catch (reason) {
      setError(reason instanceof TypeError
        ? (chinese ? "URI 格式无效，请检查后重试。" : "Invalid URI. Check the format and try again.")
        : String(reason instanceof Error ? reason.message : reason));
    }
  }

  /** Copy the editor contents and report clipboard failures inside the dialog. */
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setError("");
    } catch {
      setError(chinese ? "复制失败，请选中文本手动复制。" : "Copy failed. Select the text and copy it manually.");
    }
  }

  return (
    <dialog ref={dialog} className="connection-uri-dialog" aria-labelledby="connection-uri-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <h2 id="connection-uri-title">URI</h2>
        <label htmlFor="connection-uri-input">Navicat URI</label>
        <textarea id="connection-uri-input" autoFocus spellCheck={false} value={text}
          onChange={(event) => { setText(event.target.value); setError(""); setCopied(false); }} />
        <button type="button" onClick={() => void copy()}>
          {copied ? (chinese ? "已复制" : "Copied") : (chinese ? "复制 Navicat URI" : "Copy Navicat URI")}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <span />
          <button type="button" onClick={close}>{t("cancel")}</button>
          <button type="submit" className="primary">{chinese ? "应用" : "Apply"}</button>
        </div>
      </form>
    </dialog>
  );
}

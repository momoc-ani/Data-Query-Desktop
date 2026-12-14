import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen } from "lucide-react";

type Authentication = "password" | "publicKey" | "combined";

interface Props {
  enabled: boolean;
  blocked: boolean;
  busy: boolean;
  chinese: boolean;
  toggle: (enabled: boolean) => void;
}

/** Edit an in-memory SSH draft while the tunnel backend is pending. */
export function MysqlSsh({ enabled, blocked, busy, chinese, toggle }: Props) {
  const [authentication, setAuthentication] = useState<Authentication>("password");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("22");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [savedPasswords, setSavedPasswords] = useState({ password: true, combined: false });
  const [savedPassphrases, setSavedPassphrases] = useState({ publicKey: false, combined: false });
  const [fileError, setFileError] = useState(false);
  const labels = chinese
    ? { tunnel: "使用 SSH 隧道", endpoint: "SSH 服务器", host: "主机", port: "端口", user: "用户名", auth: "认证方式", password: "密码", publicKey: "公钥", combined: "密码和公钥", savePassword: "保存密码", key: "私钥", passphrase: "密钥口令", savePassphrase: "保存口令", browse: "选择私钥", error: "无法打开私钥文件选择器。" }
    : { tunnel: "Use SSH tunnel", endpoint: "SSH server", host: "Host", port: "Port", user: "User Name", auth: "Authentication Method", password: "Password", publicKey: "Public Key", combined: "Password and Public Key", savePassword: "Save password", key: "Private Key", passphrase: "Passphrase", savePassphrase: "Save passphrase", browse: "Choose private key", error: "Could not open the private key picker." };

  /** Select a path without opening or reading the private key. */
  async function chooseKey() {
    setFileError(false);
    try {
      const path = await open({ multiple: false, directory: false });
      if (typeof path === "string") setPrivateKey(path);
    } catch {
      setFileError(true);
    }
  }

  return <div className="mysql-ssh-panel">
    <label className="advanced-toggle"><input type="checkbox" checked={enabled} disabled={blocked || busy}
      onChange={(event) => toggle(event.target.checked)} />{labels.tunnel}</label>
    {blocked && <span className="tunnel-conflict">{chinese ? "请先关闭 HTTP 隧道。" : "Turn off the HTTP tunnel first."}</span>}
    <fieldset disabled={!enabled || busy} className="mysql-tunnel-fieldset">
      <legend>{labels.endpoint}</legend>
      <div className="mysql-tunnel-fields">
        <label htmlFor="ssh-host">{labels.host}</label>
        <input id="ssh-host" value={host} onChange={(event) => setHost(event.target.value)} />
        <label htmlFor="ssh-port">{labels.port}</label>
        <input id="ssh-port" type="number" min={1} max={65535} value={port} onChange={(event) => setPort(event.target.value)} />
        <label htmlFor="ssh-user">{labels.user}</label>
        <input id="ssh-user" value={username} onChange={(event) => setUsername(event.target.value)} />
        <label htmlFor="ssh-auth">{labels.auth}</label>
        <select id="ssh-auth" value={authentication} onChange={(event) => setAuthentication(event.target.value as Authentication)}>
          <option value="password">{labels.password}</option>
          <option value="publicKey">{labels.publicKey}</option>
          <option value="combined">{labels.combined}</option>
        </select>
        {authentication !== "publicKey" && <>
          <label htmlFor="ssh-password">{labels.password}</label>
          <input id="ssh-password" type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />
          <label className="advanced-toggle tunnel-field-option"><input type="checkbox" checked={savedPasswords[authentication]}
            onChange={(event) => setSavedPasswords({ ...savedPasswords, [authentication]: event.target.checked })} />{labels.savePassword}</label>
        </>}
        {authentication !== "password" && <>
          <label htmlFor="ssh-key">{labels.key}</label>
          <div className="mysql-ssl-path">
            <input id="ssh-key" value={privateKey} onChange={(event) => { setPrivateKey(event.target.value); setFileError(false); }} />
            <button type="button" aria-label={labels.browse} onClick={() => void chooseKey()}><FolderOpen size={15} /></button>
          </div>
          {fileError && <p className="error tunnel-field-option" role="alert">{labels.error}</p>}
          <label htmlFor="ssh-passphrase">{labels.passphrase}</label>
          <input id="ssh-passphrase" type="password" autoComplete="off" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} />
          <label className="advanced-toggle tunnel-field-option"><input type="checkbox" checked={savedPassphrases[authentication]}
            onChange={(event) => setSavedPassphrases({ ...savedPassphrases, [authentication]: event.target.checked })} />{labels.savePassphrase}</label>
        </>}
      </div>
    </fieldset>
  </div>;
}

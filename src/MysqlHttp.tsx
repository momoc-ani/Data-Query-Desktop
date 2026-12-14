import { useState } from "react";

interface Props {
  enabled: boolean;
  blocked: boolean;
  busy: boolean;
  chinese: boolean;
  toggle: (enabled: boolean) => void;
}

/** Edit an HTTP tunnel draft without sending credentials or opening a connection. */
export function MysqlHttp({ enabled, blocked, busy, chinese, toggle }: Props) {
  const [url, setUrl] = useState("");
  const [authentication, setAuthentication] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [savePassword, setSavePassword] = useState(true);
  const [base64, setBase64] = useState(false);
  const labels = chinese
    ? { tunnel: "使用 HTTP 隧道", url: "隧道 URL", auth: "使用认证", user: "用户名", password: "密码", save: "保存密码", base64: "用 Base64 编码发送的查询", proxy: "代理设置…", script: "导出隧道脚本…", blocked: "请先关闭 SSH 隧道。", pending: "代理设置和脚本导出待接入。" }
    : { tunnel: "Use HTTP tunnel", url: "Tunnel URL", auth: "Use authentication", user: "User Name", password: "Password", save: "Save password", base64: "Encode outgoing query with Base64", proxy: "Proxy Settings…", script: "Export Tunnel Script…", blocked: "Turn off the SSH tunnel first.", pending: "Proxy settings and script export are pending." };

  return <div className="mysql-http-panel">
    <label className="advanced-toggle"><input type="checkbox" checked={enabled} disabled={blocked || busy}
      onChange={(event) => toggle(event.target.checked)} />{labels.tunnel}</label>
    {blocked && <span className="tunnel-conflict">{labels.blocked}</span>}
    <div className="mysql-http-url">
      <label htmlFor="http-tunnel-url">{labels.url}</label>
      <input id="http-tunnel-url" inputMode="url" value={url} disabled={!enabled || busy}
        onChange={(event) => setUrl(event.target.value)} />
    </div>
    <fieldset className="mysql-tunnel-fieldset" disabled={!enabled || busy}>
      <legend><label className="advanced-toggle"><input type="checkbox" checked={authentication}
        disabled={!enabled || busy} onChange={(event) => setAuthentication(event.target.checked)} />{labels.auth}</label></legend>
      <div className="mysql-tunnel-fields">
        <label htmlFor="http-tunnel-user">{labels.user}</label>
        <input id="http-tunnel-user" value={username} disabled={!authentication} onChange={(event) => setUsername(event.target.value)} />
        <label htmlFor="http-tunnel-password">{labels.password}</label>
        <input id="http-tunnel-password" type="password" autoComplete="off" value={password} disabled={!authentication}
          onChange={(event) => setPassword(event.target.value)} />
        <label className="advanced-toggle tunnel-field-option"><input type="checkbox" checked={savePassword} disabled={!authentication}
          onChange={(event) => setSavePassword(event.target.checked)} />{labels.save}</label>
      </div>
    </fieldset>
    <label className="advanced-toggle mysql-http-base64"><input type="checkbox" checked={base64} disabled={!enabled || busy}
      onChange={(event) => setBase64(event.target.checked)} />{labels.base64}</label>
    <div className="mysql-http-actions">
      <span>{labels.pending}</span>
      <button type="button" disabled>{labels.proxy}</button>
      <button type="button" disabled>{labels.script}</button>
    </div>
  </div>;
}

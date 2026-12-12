import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen } from "lucide-react";
import { defaultMysqlSsl, type MysqlSsl as SslSettings } from "./api";

interface Props {
  value?: SslSettings;
  chinese: boolean;
  disabled: boolean;
  change: (value: SslSettings) => void;
}

/** Render the SSL tab observed in Navicat and keep disabled fields' values intact. */
export function MysqlSsl({ value, chinese, disabled, change }: Props) {
  const settings = value ?? defaultMysqlSsl;
  const labels = chinese
    ? { ssl: "使用 SSL", auth: "使用认证", key: "客户端密钥：", certificate: "客户端证书：", ca: "CA 证书：", verify: "根据 CA 验证服务器证书", cipher: "指定密码套件：", browse: "选择文件" }
    : { ssl: "Use SSL", auth: "Use authentication", key: "Client Key:", certificate: "Client Certificate:", ca: "CA Certificate:", verify: "Verify server certificate against CA", cipher: "Specified Cipher:", browse: "Choose file" };

  /** Update one SSL setting without dropping the other values. */
  function update<K extends keyof SslSettings>(key: K, next: SslSettings[K]) {
    change({ ...settings, [key]: next });
  }

  /** Open the native picker for one certificate file and store only its path. */
  async function chooseFile(key: "clientKey" | "clientCertificate" | "caCertificate") {
    const path = await open({ multiple: false, directory: false });
    if (typeof path === "string") update(key, path);
  }

  /** Render a certificate path field with the same trailing browse action as Navicat. */
  function certificateField(label: string, key: "clientKey" | "clientCertificate" | "caCertificate") {
    return <>
      <label htmlFor={`mysql-ssl-${key}`}>{label}</label>
      <div className="mysql-ssl-path">
        <input id={`mysql-ssl-${key}`} value={settings[key]} disabled={disabled || !settings.useSsl || !settings.useAuthentication}
          onChange={(event) => update(key, event.target.value)} />
        <button type="button" aria-label={labels.browse} disabled={disabled || !settings.useSsl || !settings.useAuthentication}
          onClick={() => void chooseFile(key)}><FolderOpen size={14} /></button>
      </div>
    </>;
  }

  const authEnabled = settings.useSsl && settings.useAuthentication;
  return <div className="mysql-ssl-panel">
    <label className="mysql-ssl-toggle"><input type="checkbox" checked={settings.useSsl} disabled={disabled}
      onChange={(event) => change({ ...settings, useSsl: event.target.checked, transportConfigured: true })} />{labels.ssl}</label>
    <div className="mysql-ssl-card">
      <label className="mysql-ssl-toggle"><input type="checkbox" checked={settings.useAuthentication}
        disabled={disabled || !settings.useSsl} onChange={(event) => update("useAuthentication", event.target.checked)} />{labels.auth}</label>
      <div className="mysql-ssl-fields">
        {certificateField(labels.key, "clientKey")}
        {certificateField(labels.certificate, "clientCertificate")}
        {certificateField(labels.ca, "caCertificate")}
        <div />
        <label className="mysql-ssl-toggle mysql-ssl-verify"><input type="checkbox" checked={settings.verifyServerCertificate}
          disabled={disabled || !authEnabled} onChange={(event) => update("verifyServerCertificate", event.target.checked)} />{labels.verify}</label>
        <label htmlFor="mysql-ssl-cipher">{labels.cipher}</label>
        <input id="mysql-ssl-cipher" value={settings.specifiedCipher} disabled={disabled || !authEnabled}
          onChange={(event) => update("specifiedCipher", event.target.value)} />
      </div>
    </div>
  </div>;
}

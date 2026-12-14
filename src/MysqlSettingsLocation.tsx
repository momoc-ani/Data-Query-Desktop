import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen } from "lucide-react";

interface Props {
  value: string;
  chinese: boolean;
  disabled: boolean;
  shared?: boolean;
  change: (path: string) => void;
}

/** Preview the Navicat settings-directory chooser and hold its selection in the dialog draft. */
export function MysqlSettingsLocation({ value, chinese, disabled, shared, change }: Props) {
  const [error, setError] = useState(false);
  const labels = chinese
    ? { location: "设置目录：", browse: "选择 MySQL 设置目录", failed: "无法打开目录选择器。" }
    : { location: "Settings Location:", browse: "Choose MySQL settings directory", failed: "Could not open the directory picker." };

  /** Open a directory picker and retain the selected folder path in this form draft. */
  async function chooseDirectory() {
    setError(false);
    try {
      const path = await open({ directory: true, multiple: false });
      if (typeof path === "string") change(path);
    } catch {
      setError(true);
    }
  }

  return <>
    <label htmlFor="mysql-settings-location">{labels.location}</label>
    <div className="mysql-settings-location-field">
      <input id="mysql-settings-location" value={value} disabled={disabled || shared}
        placeholder={shared ? (chinese ? "使用主配置档的设置目录" : "Uses the main profile's settings location") : undefined}
        onChange={(event) => change(event.target.value)} />
      <button type="button" aria-label={labels.browse} disabled={disabled || shared} onClick={() => void chooseDirectory()}>
        <FolderOpen size={15} />
      </button>
      {error && !shared && <span className="error" role="alert">{labels.failed}</span>}
    </div>
  </>;
}

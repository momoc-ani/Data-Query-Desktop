import { useState } from "react";

interface Props {
  chinese: boolean;
  disabled: boolean;
  enabled: boolean;
  toggle: (enabled: boolean) => void;
}

/** Preview the verified compatibility controls without claiming backend overrides are active. */
export function MysqlCompatibility({ chinese, disabled, enabled, toggle }: Props) {
  const [overrides, setOverrides] = useState([false, false, false, false, false]);
  const [lowerCase, setLowerCase] = useState("0");
  const [sqlMode, setSqlMode] = useState("");
  const [ndb, setNdb] = useState("Not Support");
  const [databaseMethod, setDatabaseMethod] = useState("SHOW DATABASES Statement");
  const [viewMethod, setViewMethod] = useState("SHOW FULL TABLES Statement");
  const labels = chinese
    ? { enabled: "使用兼容模式", lower: "强制 lower_case_table_names：", skip: "跳过 \"show variables like 'lower_case_%'\"", sql: "强制 sql_mode：", ndb: "强制 NDB 集群支持：", database: "强制数据库列表方式：", view: "强制视图列表方式：", supported: "支持", unsupported: "不支持", showDatabases: "SHOW DATABASES Statement", infoDatabase: "INFORMATION_SCHEMA", showTables: "SHOW FULL TABLES Statement", infoTables: "INFORMATION_SCHEMA", note: "兼容性草稿预览。启用兼容模式时，保存和测试连接暂不可用。" }
    : { enabled: "Use Compatibility Mode", lower: "Force lower_case_table_names as:", skip: "Skip \"show variables like 'lower_case_%'\"", sql: "Force sql_mode as:", ndb: "Force NDB cluster support as:", database: "Force database listing method as:", view: "Force view listing method as:", supported: "Support", unsupported: "Not Support", showDatabases: "SHOW DATABASES Statement", infoDatabase: "INFORMATION_SCHEMA", showTables: "SHOW FULL TABLES Statement", infoTables: "INFORMATION_SCHEMA", note: "Compatibility preview. Saving and testing are unavailable while compatibility mode is enabled." };
  const rows = [
    { label: labels.lower, value: lowerCase, set: setLowerCase, options: ["0", "1", "2"] },
    { label: labels.sql, value: sqlMode, set: setSqlMode },
    { label: labels.ndb, value: ndb, set: setNdb, options: ["Support", "Not Support"] },
    { label: labels.database, value: databaseMethod, set: setDatabaseMethod, options: [labels.showDatabases, labels.infoDatabase] },
    { label: labels.view, value: viewMethod, set: setViewMethod, options: [labels.showTables, labels.infoTables] },
  ];

  /** Toggle one independently enabled compatibility override. */
  function toggleOverride(index: number, checked: boolean) {
    setOverrides((current) => current.map((value, item) => item === index ? checked : value));
  }

  /** Render one override row using the original checkbox-then-value layout. */
  function renderValue(row: typeof rows[number], index: number) {
    const valueDisabled = disabled || !enabled || !overrides[index];
    return row.options
      ? <select aria-label={row.label} value={row.value} disabled={valueDisabled} onChange={(event) => row.set(event.target.value)}>
          {row.options.map((option) => <option key={option} value={option}>{index === 2 ? (option === "Support" ? labels.supported : labels.unsupported) : option}</option>)}
        </select>
      : <input aria-label={row.label} value={row.value} disabled={valueDisabled} onChange={(event) => row.set(event.target.value)} />;
  }

  return <div className="mysql-compatibility-panel">
    <label className="advanced-toggle compatibility-master"><input type="checkbox" checked={enabled} disabled={disabled}
      onChange={(event) => toggle(event.target.checked)} />{labels.enabled}</label>
    <fieldset className="mysql-compatibility-card" disabled={!enabled || disabled}>
      {rows.map((row, index) => <div className="mysql-compatibility-row" key={row.label}>
        <label className="advanced-toggle"><input type="checkbox" checked={overrides[index]} disabled={!enabled || disabled}
          onChange={(event) => toggleOverride(index, event.target.checked)} />{row.label}</label>
        {renderValue(row, index)}
        {index === 0 && <span className="mysql-compatibility-help">{labels.skip}</span>}
      </div>)}
    </fieldset>
    <p className="connection-message" role="status">{labels.note}</p>
  </div>;
}

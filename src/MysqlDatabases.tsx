import { useRef, useState } from "react";
import { Database, Minus, Plus, RefreshCw } from "lucide-react";
import type { DatabaseListEntry, MysqlDatabaseList } from "./api";

interface Props {
  value: MysqlDatabaseList;
  chinese: boolean;
  busy: boolean;
  canRefresh: boolean;
  change: (value: MysqlDatabaseList) => void;
  refresh: () => Promise<void>;
}

/** Edit the custom database list and retain disabled entries for later reuse. */
export function MysqlDatabases({ value, chinese, busy, canRefresh, change, refresh }: Props) {
  const [selected, setSelected] = useState<number>();
  const pendingFocus = useRef(false);

  /** Update one row while preserving its other flags and the surrounding list. */
  function update(index: number, patch: Partial<DatabaseListEntry>) {
    change({ ...value, entries: value.entries.map((entry, i) => i === index ? { ...entry, ...patch } : entry) });
  }

  /** Add an enabled manual entry and focus its name for immediate typing. */
  function add() {
    pendingFocus.current = true;
    setSelected(value.entries.length);
    change({ ...value, entries: [...value.entries, { name: "", enabled: true, autoOpen: false }] });
  }

  /** Remove the selected draft entry and keep the nearest remaining row selected. */
  function remove() {
    change({ ...value, entries: value.entries.filter((_, index) => index !== selected) });
    setSelected(value.entries.length > 1 ? Math.min(selected ?? 0, value.entries.length - 2) : undefined);
  }

  return (
    <>
      <label className="database-list-toggle">
        <input type="checkbox" checked={value.enabled} disabled={busy}
          onChange={(event) => {
            change({ ...value, enabled: event.target.checked });
            if (event.target.checked && canRefresh) void refresh();
          }} />
        {chinese ? "使用自定义数据库列表" : "Use custom database list"}
      </label>
      <fieldset className="database-list-editor" disabled={!value.enabled || busy}>
        <div className="database-list-scroll">
          <table className="database-list-table">
            <thead><tr>
              <th aria-label={chinese ? "启用" : "Enabled"} />
              <th>{chinese ? "名称" : "Name"}</th>
              <th>{chinese ? "自动打开" : "Auto Open"}</th>
            </tr></thead>
            <tbody>{value.entries.map((entry, index) => (
              <tr key={index} className={selected === index ? "selected" : ""}
                onClick={() => setSelected(index)} onFocus={() => setSelected(index)}>
                <td><input type="checkbox" checked={entry.enabled}
                  aria-label={`${chinese ? "启用" : "Enable"} ${entry.name || index + 1}`}
                  onChange={(event) => update(index, { enabled: event.target.checked })} /></td>
                <td><div className="database-list-name"><Database size={15} aria-hidden="true" />
                  <input value={entry.name} aria-label={`${chinese ? "数据库名称" : "Database name"} ${index + 1}`}
                    ref={(element) => {
                      if (element && pendingFocus.current && index === value.entries.length - 1) {
                        element.focus();
                        pendingFocus.current = false;
                      }
                    }}
                    onChange={(event) => update(index, { name: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                    }} />
                </div></td>
                <td><input type="checkbox" checked={entry.autoOpen} disabled={!entry.enabled}
                  aria-label={`${chinese ? "自动打开" : "Auto open"} ${entry.name || index + 1}`}
                  onChange={(event) => update(index, { autoOpen: event.target.checked })} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="database-list-actions">
          <button type="button" className="icon-button" aria-label={chinese ? "添加数据库" : "Add database"} onClick={add}><Plus size={15} /></button>
          <button type="button" className="icon-button" aria-label={chinese ? "移除数据库" : "Remove database"}
            disabled={selected === undefined || !value.entries[selected]} onClick={remove}><Minus size={15} /></button>
          <button type="button" className="icon-button" aria-label={chinese ? "刷新数据库列表" : "Refresh database list"}
            disabled={!canRefresh} onClick={() => void refresh()}><RefreshCw size={14} /></button>
        </div>
      </fieldset>
    </>
  );
}

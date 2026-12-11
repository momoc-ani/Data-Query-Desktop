import { useEffect, useRef, useState } from "react";
import { Bird, Cloud, Database, Feather, Fish, Grid2X2, Leaf, List, Search, Server, Snowflake, X, Zap } from "lucide-react";
import type { Kind } from "./api";
import type { Locale, Translate } from "./i18n";

const engines = [
  { id: "mysql", name: "MySQL", color: "#28a637", icon: Fish },
  { id: "postgres", name: "PostgreSQL", color: "#356ded", icon: Database },
  { id: "sqlserver", name: "SQL Server", color: "#b96e00", icon: Server },
  { id: "oracle", name: "Oracle", color: "#e90035", icon: Database },
  { id: "sqlite", name: "SQLite", color: "#168681", icon: Feather },
  { id: "mariadb", name: "MariaDB", color: "#9c6b40", icon: Bird },
  { id: "mongodb", name: "MongoDB", color: "#a74700", icon: Leaf },
  { id: "redis", name: "Redis", color: "#d84248", icon: Zap },
  { id: "snowflake", name: "Snowflake", color: "#0084aa", icon: Snowflake },
] as const;
const vendors = ["AWS", "Fujitsu", "Google Cloud", "Microsoft", "Oracle", "Alibaba Cloud", "HighGo", "Huawei", "Kingbase", "OceanBase", "PingCAP", "Tencent Cloud"] as const;
type Vendor = (typeof vendors)[number];
type Engine = (typeof engines)[number];
type Entry = { id: string; name: string; engine: Engine; kind?: Kind; vendor?: Vendor };
const native: Entry[] = engines.map((engine) => ({
  id: engine.id,
  name: engine.name,
  engine,
  kind: engine.id === "mysql" || engine.id === "postgres" || engine.id === "sqlite"
    ? engine.id
    : undefined,
}));
const hosted: Entry[] = engines.filter((engine) =>
  ["mysql", "postgres", "sqlserver", "oracle", "mariadb"].includes(engine.id),
).map((engine) => ({ id: `aws-rds-${engine.id}`, name: `Amazon RDS for ${engine.name}`, engine, vendor: "AWS" }));
const recentKey = "querydesk.recentConnectionKinds";

/** Read only supported driver IDs from the local recent list. */
function recentKinds(): Kind[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    if (Array.isArray(stored)) {
      return Array.from(new Set(stored.filter((id): id is Kind =>
        native.some((entry) => entry.kind === id && entry.id === id),
      )));
    }
  } catch {
    // A restricted or malformed local store must not block opening the picker.
  }
  return [];
}

/** Remember the driver after the new connection has been saved. */
export function rememberConnectionKind(kind: Kind) {
  try {
    localStorage.setItem(recentKey, JSON.stringify([kind, ...recentKinds().filter((id) => id !== kind)]));
  } catch (error) {
    console.warn("[connection-picker] unable to save recent drivers", error);
  }
}

/** Toggle a checkbox filter without mutating the current selection. */
function toggle<T>(previous: T[], value: T): T[] {
  return previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value];
}

/** Show a recognizable, project-native icon for a connection type. */
function ConnectionIcon({ engine, vendor }: { engine: Engine; vendor?: Vendor }) {
  const Icon = vendor ? Cloud : engine.icon;
  return <span className="connection-type-icon" style={{ background: engine.color }} aria-hidden="true"><Icon /></span>;
}

interface Props {
  t: Translate;
  locale: Locale;
  close: () => void;
  next: (kind: Kind) => void;
  hidden: boolean;
  selectedKind?: Kind;
  openUri: () => void;
}

/** Pick a driver before opening its configuration form. */
export function ConnectionPicker({ t, locale, close, next, hidden, selectedKind, openUri }: Props) {
  /** Return the translated picker label. */
  const l = (en: string, zh: string) => locale === "zh-CN" ? zh : en;
  const [query, search] = useState("");
  const [engineFilter, setEngineFilter] = useState<Engine["id"][]>([]);
  const [vendorFilter, setVendorFilter] = useState<Vendor[]>([]);
  const [list, setList] = useState(false);
  const [choice, choose] = useState<Kind>();
  useEffect(() => {
    if (selectedKind) choose(selectedKind);
  }, [selectedKind]);
  const searchInput = useRef<HTMLInputElement>(null);
  // Restore keyboard focus when going back without resetting search or filters.
  useEffect(() => {
    if (!hidden) searchInput.current?.focus();
  }, [hidden]);
  const [recent] = useState(recentKinds);
  const term = query.trim().toLowerCase();

  /** Match any checked value within a group and combine both groups with search. */
  function matches(entry: Entry) {
    return (!engineFilter.length || engineFilter.includes(entry.engine.id)) &&
      (!vendorFilter.length || (entry.vendor !== undefined && vendorFilter.includes(entry.vendor))) &&
      `${entry.name} ${entry.engine.name} ${entry.vendor ?? ""}`.toLowerCase().includes(term);
  }

  const all = native.filter(matches);
  const providers = hosted.filter(matches);
  const lastUsed = recent.flatMap((kind) => all.filter((entry) => entry.kind === kind));
  const active = all.find((entry) => entry.kind && entry.kind === choice)?.kind;
  const planned = l("Planned", "待实现");

  /** Render one group using the current grid or list layout. */
  function entries(items: Entry[]) {
    return <div className={`connection-options${list ? " connection-options-list" : ""}`}>
      {items.map((entry) => (
        <button key={entry.id} type="button" className="connection-option"
          aria-pressed={entry.kind ? entry.kind === active : undefined}
          disabled={!entry.kind}
          onClick={() => choose(entry.kind)}
          onDoubleClick={() => { if (entry.kind) next(entry.kind); }}>
          <ConnectionIcon engine={entry.engine} vendor={entry.vendor} />
          <span>{entry.name}</span>
          {!entry.kind && <small>{planned}</small>}
        </button>
      ))}
    </div>;
  }

  if (hidden) return null;
  return (
    <div className="modal-backdrop">
      <section className="connection-picker" role="dialog" aria-modal="true" aria-labelledby="connection-picker-title"
        onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
        <header className="connection-picker-title">
          <h2 id="connection-picker-title">{t("newConnection")}</h2>
          <button type="button" className="icon-button" onClick={close} aria-label={t("close")}><X size={16} /></button>
        </header>
        <aside className="connection-filters">
          <fieldset>
            <legend>{l("Connection Filter", "连接筛选")}</legend>
            {engines.map((engine) => <label key={engine.id}>
              <input type="checkbox" checked={engineFilter.includes(engine.id)} onChange={() => setEngineFilter((previous) => toggle(previous, engine.id))} />
              <ConnectionIcon engine={engine} />{engine.name}
            </label>)}
          </fieldset>
          <fieldset>
            <legend>{l("Vendor Filter", "供应商筛选")}</legend>
            {vendors.map((vendor) => <label key={vendor}>
              <input type="checkbox" checked={vendorFilter.includes(vendor)} onChange={() => setVendorFilter((previous) => toggle(previous, vendor))} />
              <Cloud size={15} aria-hidden="true" />{vendor}
            </label>)}
          </fieldset>
        </aside>
        <div className="connection-picker-main">
          <div className="connection-picker-tools">
            <strong>{l("Select a connection type", "选择一个连接类型")}</strong>
            <button type="button" aria-pressed={!list} aria-label={l("Icon View", "图标视图")} onClick={() => setList(false)}><Grid2X2 size={15} /></button>
            <button type="button" aria-pressed={list} aria-label={l("List View", "列表视图")} onClick={() => setList(true)}><List size={15} /></button>
            <label className="connection-search">
              <Search size={15} aria-hidden="true" />
              <input ref={searchInput} type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(event) => search(event.target.value)} />
            </label>
          </div>
          <div className="connection-catalog">
            {lastUsed.length > 0 && <section><h3>{l("Recently Used", "最近使用的")}</h3>{entries(lastUsed)}</section>}
            {all.length > 0 && <section><h3>{l("All", "全部")}</h3>{entries(all)}</section>}
            {providers.length > 0 && <section className="connection-vendor-options" aria-label={l("Vendor connections", "供应商连接")}>{entries(providers)}</section>}
            {!all.length && !providers.length && <p className="empty" role="status">{l("No matching connection types", "没有匹配的连接类型")}</p>}
          </div>
          <footer className="connection-picker-actions">
            <button type="button" onClick={openUri}>{l("New Connection with URI", "通过 URI 新建连接")}</button>
            <button type="button" onClick={close}>{t("cancel")}</button>
            <button type="button" className="primary" disabled={!active} onClick={() => { if (active) next(active); }}>{l("Next", "下一步")}</button>
          </footer>
        </div>
      </section>
    </div>
  );
}

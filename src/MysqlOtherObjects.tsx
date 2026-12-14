import { useRef, useState } from "react";
import { AlarmClock, ChevronDown, HardDrive, Wrench } from "lucide-react";

export type MysqlOtherKind = "tablespaces" | "events";

const categories = {
  tablespaces: { en: "Tablespace", zh: "表空间", icon: HardDrive, columns: [
    ["Name", "名称"], ["Engine", "引擎"], ["Type", "类型"], ["Path", "路径"], ["State", "状态"],
    ["Encryption", "加密"], ["Row Format", "行格式"], ["File Size", "文件大小"], ["Extent Size", "区段大小"],
  ] },
  events: { en: "Event", zh: "事件", icon: AlarmClock, columns: [
    ["Name", "名称"], ["Definer", "定义者"], ["Type", "类型"], ["Status", "状态"], ["Created Date", "创建时间"],
    ["Modified Date", "修改时间"], ["Last Executed Time", "上次执行时间"], ["Comment", "备注"],
  ] },
} as const;

/** Switch between the MySQL categories shown in Navicat's Others menu. */
export function MysqlOtherMenu({ chinese, enabled, selected, choose }: {
  chinese: boolean;
  enabled: boolean;
  selected?: MysqlOtherKind;
  choose: (kind: MysqlOtherKind) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const Icon = selected ? categories[selected].icon : Wrench;
  const label = chinese ? "其他" : "Others";

  /** Open the category buttons below the toolbar without clipping them to the scroll area. */
  function toggle() {
    const bounds = trigger.current?.getBoundingClientRect();
    setPosition(position || !bounds ? undefined : { left: bounds.left, top: bounds.bottom });
  }

  return <div className="mysql-other-tool"
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setPosition(undefined);
    }}
    onKeyDown={(event) => {
      if (event.key === "Escape" && position) {
        setPosition(undefined);
        trigger.current?.focus();
      }
    }}>
    <button ref={trigger} className={`tool ${selected ? "selected" : ""}`} type="button"
      aria-label={label} aria-expanded={enabled && Boolean(position)} title={label} disabled={!enabled} onClick={toggle}>
      <span className="mysql-other-icon"><Icon /><ChevronDown size={10} /></span>
      <span>{selected ? categories[selected][chinese ? "zh" : "en"] : label}</span>
    </button>
    {enabled && position && <div className="mysql-other-menu" style={position} role="group" aria-label={label}>
      {(Object.keys(categories) as MysqlOtherKind[]).map((kind) => {
        const category = categories[kind];
        return <button key={kind} type="button" onClick={() => {
          choose(kind);
          setPosition(undefined);
          trigger.current?.focus();
        }}><category.icon size={22} />{category[chinese ? "zh" : "en"]}</button>;
      })}
    </div>}
  </div>;
}

/** Display verified columns while object metadata loading is pending. */
export function MysqlOtherObjects({ kind, chinese }: { kind: MysqlOtherKind; chinese: boolean }) {
  const category = categories[kind];
  return <div className="grid-scroll">
    <table className="grid mysql-other-grid" aria-label={category[chinese ? "zh" : "en"]}>
      <thead><tr>{category.columns.map(([en, zh]) => <th key={en} scope="col">{chinese ? zh : en}</th>)}</tr></thead>
      <tbody />
    </table>
    <p className="empty">{chinese ? "界面预览。对象列表读取待接入。" : "UI preview. Object loading is pending."}</p>
  </div>;
}

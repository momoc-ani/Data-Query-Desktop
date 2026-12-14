import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { CirclePlus } from "lucide-react";
import type { MysqlAdvanced, MysqlSsl, Profile } from "./api";

export interface MysqlProfileDraft {
  name: string;
  general: Pick<Profile, "host" | "port" | "username" | "savePassword">;
  password: string;
  advanced: MysqlAdvanced;
  ssl: MysqlSsl;
  driverVersion: "Default" | "Legacy";
}

interface SidebarProps {
  chinese: boolean;
  drafts: MysqlProfileDraft[];
  selected: number;
  editing: number | undefined;
  busy: boolean;
  add: () => void;
  select: (index: number) => void;
  duplicate: (index: number) => void;
  rename: (index: number) => void;
  finishRename: (index: number, name: string) => void;
}

/** Render the active main profile and the local, independently editable drafts. */
export function MysqlProfiles({ chinese, drafts, selected, editing, busy, add, select, duplicate, rename, finishRename }: SidebarProps) {
  const editor = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const menuElement = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number }>();
  useEffect(() => {
    // Select the full name when inline editing starts.
    editor.current?.focus();
    editor.current?.select();
  }, [editing]);
  const heading = chinese ? "连接配置档" : "Connection Profiles";
  const addLabel = chinese ? "添加配置档" : "Add profile";

  /** Select the row and anchor its command menu to the pointer or the keyboard-focused row. */
  function showMenu(event: MouseEvent<HTMLButtonElement> | KeyboardEvent<HTMLButtonElement>, index: number) {
    if (busy) return;
    event.preventDefault();
    const row = event.currentTarget;
    const bounds = row.getBoundingClientRect();
    opener.current = row;
    select(index);
    setMenu({ index, x: "clientX" in event ? event.clientX : bounds.left,
      y: "clientY" in event ? event.clientY : bounds.bottom });
  }

  useEffect(() => {
    if (!menu) return;
    const element = menuElement.current;
    if (!element) return;
    element.style.left = `${Math.max(0, Math.min(menu.x, window.innerWidth - element.offsetWidth))}px`;
    element.style.top = `${Math.max(0, Math.min(menu.y, window.innerHeight - element.offsetHeight))}px`;
    element.querySelector<HTMLButtonElement>("button:enabled")?.focus();
  }, [menu]);

  /** Dismiss the menu and return keyboard focus to its row. */
  function closeMenu() {
    setMenu(undefined);
    opener.current?.focus();
  }

  /** Support arrow navigation and dismissal from the keyboard. */
  function menuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      closeMenu();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    }
  }

  /** Open the same row menu with Shift+F10 or the context-menu key. */
  function rowKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) showMenu(event, index);
  }

  return <aside className="mysql-profile-sidebar" aria-label={heading}>
    <div className="mysql-profile-heading">
      <strong>{heading}</strong>
      <button type="button" className="icon-button" aria-label={addLabel} title={addLabel} disabled={busy} onClick={add}>
        <CirclePlus size={15} />
      </button>
    </div>
    <div className="mysql-profile-list">
      <button type="button" className="mysql-profile-row" aria-pressed={selected === -1} aria-haspopup="menu"
        disabled={busy} onClick={() => select(-1)} onContextMenu={(event) => showMenu(event, -1)}
        onKeyDown={(event) => rowKey(event, -1)}>
        <span>{chinese ? "主配置档" : "Main Profile"}</span> <span className="mysql-profile-active">({chinese ? "活动" : "Active"})</span>
      </button>
      {drafts.map(({ name }, index) => editing === index
        ? <input key={index} ref={editor} className="mysql-profile-name-input" defaultValue={name}
            aria-label={chinese ? "配置档名称" : "Profile name"}
            onBlur={(event) => finishRename(index, event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Escape") event.currentTarget.value = name;
              event.currentTarget.blur();
            }} />
        : <button key={index} type="button" className="mysql-profile-row" aria-pressed={selected === index}
            aria-haspopup="menu" title={name} disabled={busy} onClick={() => select(index)}
            onContextMenu={(event) => showMenu(event, index)} onKeyDown={(event) => rowKey(event, index)}>{name}</button>)}
    </div>
    {menu && <>
      <div className="context-menu-backdrop" onClick={closeMenu} onContextMenu={(event) => {
        event.preventDefault();
        closeMenu();
      }} />
      <div ref={menuElement} className="connection-context-menu mysql-profile-menu" role="menu" aria-label={heading}
        onKeyDown={menuKey}>
        <button type="button" role="menuitem" disabled>{chinese ? "设为活动配置档" : "Set As Active Profile"}</button>
        <button type="button" role="menuitem" tabIndex={-1} onClick={() => {
          closeMenu();
          duplicate(menu.index);
        }}>{chinese ? "复制配置档" : "Duplicate Profile"}</button>
        <button type="button" role="menuitem" disabled>{chinese ? "删除配置档" : "Delete Profile"}</button>
        <button type="button" role="menuitem" tabIndex={-1} disabled={menu.index === -1} onClick={() => {
          closeMenu();
          rename(menu.index);
        }}>{chinese ? "重命名" : "Rename"}</button>
      </div>
    </>}
  </aside>;
}

/** Show the original two choices while keeping the draft local during UI preview. */
export function MysqlProfileConfirm({ chinese, name, close }: { chinese: boolean; name: string; close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Native modality keeps keyboard focus within the confirmation.
    const dialog = modal.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={modal} className="mysql-profile-confirm" aria-labelledby="mysql-profile-confirm-title"
    aria-describedby="mysql-profile-confirm-note" onCancel={(event) => { event.preventDefault(); close(); }}>
    <h3 id="mysql-profile-confirm-title">{chinese ? `要将活动配置档切换为“${name}”吗？` : `Do you want to switch the active profile to "${name}"?`}</h3>
    <p id="mysql-profile-confirm-note">{chinese ? "仅预览，配置档保留在当前窗口。" : "Preview only. Profiles stay in this window."}</p>
    <div>
      <button type="button" onClick={close}>{chinese ? "不切换" : "Don't Switch"}</button>
      <button type="button" className="primary" autoFocus onClick={close}>{chinese ? "切换" : "Switch"}</button>
    </div>
  </dialog>;
}

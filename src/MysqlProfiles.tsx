import { useEffect, useRef } from "react";
import { CirclePlus } from "lucide-react";
import type { Profile } from "./api";

export interface MysqlProfileDraft {
  name: string;
  general: Pick<Profile, "host" | "port" | "username" | "savePassword">;
  password: string;
}

interface SidebarProps {
  chinese: boolean;
  drafts: MysqlProfileDraft[];
  selected: number;
  editing: number | undefined;
  busy: boolean;
  add: () => void;
  select: (index: number) => void;
  finishRename: (index: number, name: string) => void;
}

/** Render the active main profile and the local, independently editable drafts. */
export function MysqlProfiles({ chinese, drafts, selected, editing, busy, add, select, finishRename }: SidebarProps) {
  const editor = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Select the default name when the add button creates a draft.
    editor.current?.focus();
    editor.current?.select();
  }, [editing]);
  const heading = chinese ? "连接配置档" : "Connection Profiles";
  const addLabel = chinese ? "添加配置档" : "Add profile";
  return <aside className="mysql-profile-sidebar" aria-label={heading}>
    <div className="mysql-profile-heading">
      <strong>{heading}</strong>
      <button type="button" className="icon-button" aria-label={addLabel} title={addLabel} disabled={busy} onClick={add}>
        <CirclePlus size={15} />
      </button>
    </div>
    <div className="mysql-profile-list">
      <button type="button" className="mysql-profile-row" aria-pressed={selected === -1} disabled={busy} onClick={() => select(-1)}>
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
            title={name} disabled={busy} onClick={() => select(index)}>{name}</button>)}
    </div>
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

import { useEffect, useMemo, useState } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import {
  MySQL,
  PostgreSQL,
  SQLite,
  sql as sqlExtension,
} from "@codemirror/lang-sql";
import { useRef } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, hoverTooltip } from "@codemirror/view";
import {
  indentUnit,
  HighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { indentMore, insertTab } from "@codemirror/commands";
import { autocompletion } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import { usePreferences } from "./preferences";
import { confirm } from "@tauri-apps/plugin-dialog";
import {
  ChevronLeft,
  ChevronRight,
  Play,
  RefreshCw,
  Save,
  Undo2,
  WandSparkles,
} from "lucide-react";
import {
  call,
  cellText,
  type Cell,
  type CellEdit,
  type DbObject,
  type Field,
  type Kind,
  type Result,
  type Saved,
} from "./api";
import type { Translate } from "./i18n";

export interface ConnectionOption {
  id: string;
  label: string;
  kind: Kind;
  objects: DbObject[];
}
export interface QueryTab {
  type: "query";
  id: string;
  name: string;
  sql: string;
  session: string;
}
export interface TableTab {
  type: "table";
  id: string;
  name: string;
  session: string;
  object: DbObject;
  mode: "data" | "structure";
}
export type Tab = QueryTab | TableTab;
const dialects = { sqlite: SQLite, mysql: MySQL, postgres: PostgreSQL };

/** Display arbitrary SQL results and optionally expose editable grid cells. */
export function DataGrid({
  t,
  result,
  editable,
  edit,
  pending,
}: {
  t: Translate;
  result: Result;
  editable?: (column: string) => boolean;
  edit?: (row: number, column: number, value: Cell) => void;
  pending?: (row: number, column: number) => boolean;
}) {
  const { prefs } = usePreferences();
  const [active, setActive] = useState<{ row: number; column: number }>();
  const [value, setValue] = useState("");
  /** Stage a cell edit and leave inline edit mode. */
  function commit(next: Cell) {
    if (active) edit?.(active.row, active.column, next);
    setActive(undefined);
  }
  if (!result.columns.length)
    return <div className="empty">{t("resultEmpty")}</div>;
  return (
    <div
      className="grid-scroll"
      style={{
        fontFamily: prefs.gridDefaultFont ? undefined : prefs.gridFont,
        fontSize: `${(prefs.gridFontSize * prefs.gridZoom) / 100}px`,
      }}
    >
      <table className="grid">
        <thead>
          <tr>
            <th className="row-index">#</th>
            {result.columns.map((c, i) => (
              <th key={i} title={c.dataType}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, r) => (
            <tr
              key={r}
              style={{
                background:
                  r % prefs.rowShading === prefs.rowShading - 1
                    ? "var(--stripe)"
                    : "var(--bg)",
              }}
            >
              <td className="row-index">{r + 1}</td>
              {row.map((cell, c) => {
                const canEdit = editable?.(result.columns[c].name);
                return (
                  <td
                    key={c}
                    style={
                      pending?.(r, c)
                        ? { boxShadow: `inset 3px 0 ${prefs.pendingColor}` }
                        : undefined
                    }
                    className={cell === null ? "null" : ""}
                    title={cellText(cell)}
                    tabIndex={canEdit ? 0 : undefined}
                    onDoubleClick={() => {
                      if (canEdit) {
                        setActive({ row: r, column: c });
                        setValue(cell === null ? "" : cellText(cell));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        e.key === "Enter" &&
                        canEdit
                      ) {
                        setActive({ row: r, column: c });
                        setValue(cell === null ? "" : cellText(cell));
                      }
                    }}
                  >
                    {active?.row === r && active.column === c ? (
                      <div className="inline-edit">
                        <input
                          autoFocus
                          value={value}
                          onChange={(e) => setValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commit(value);
                            if (e.key === "Escape") setActive(undefined);
                          }}
                        />
                        <button title={t("save")} onClick={() => commit(value)}>
                          ✓
                        </button>
                        <button title={t("null")} onClick={() => commit(null)}>
                          ∅
                        </button>
                        <button
                          title={t("cancel")}
                          onClick={() => setActive(undefined)}
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      cellText(cell)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {!result.rows.length && <div className="empty">{t("noRows")}</div>}
    </div>
  );
}

/** Edit SQL, execute the selection or script, and inspect each result set. */
export function QueryWorkspace({
  t,
  tab,
  update,
  connections,
  dark,
  saved,
}: {
  t: Translate;
  tab: QueryTab;
  update: (tab: QueryTab) => void;
  connections: ConnectionOption[];
  dark: boolean;
  saved: (query: Saved) => void;
}) {
  const { prefs } = usePreferences();
  const editor = useRef<ReactCodeMirrorRef>(null);
  const [aiPrompt, setAiPrompt] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [naming, setNaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const connection = connections.find((c) => c.id === tab.session);
  const extensions = useMemo(() => {
    const large = new Blob([tab.sql]).size > prefs.maxSqlMB * 1024 * 1024;
    return [
      sqlExtension({
        dialect: dialects[connection?.kind ?? "sqlite"],
        schema: Object.fromEntries(
          (connection?.objects ?? []).map((o) => [o.name, []]),
        ),
      }),
      EditorState.tabSize.of(prefs.tabWidth),
      indentUnit.of(prefs.spaces ? " ".repeat(prefs.tabWidth) : "\t"),
      keymap.of([{ key: "Tab", run: prefs.spaces ? indentMore : insertTab }]),
      ...(prefs.completion && !large
        ? [
            autocompletion({
              activateOnTyping: prefs.autoCompletion,
              selectOnOpen: prefs.selectFirst,
            }),
          ]
        : []),
      ...(prefs.wordWrap ? [EditorView.lineWrapping] : []),
      ...(prefs.highlighting && !large
        ? [
            syntaxHighlighting(
              HighlightStyle.define([
                { tag: tags.keyword, color: prefs.keywordColor },
                { tag: tags.comment, color: prefs.commentColor },
                { tag: tags.string, color: prefs.stringColor },
                { tag: tags.number, color: prefs.numberColor },
              ]),
            ),
          ]
        : []),
      EditorView.theme({
        "&": {
          fontFamily: prefs.editorDefaultFont
            ? "Menlo,Consolas,monospace"
            : prefs.editorFont,
          fontSize: `${prefs.editorFontSize}px`,
        },
      }),
      ...(prefs.hoverInfo
        ? [
            hoverTooltip(
              (view, pos) => {
                const word = view.state.wordAt(pos);
                if (!word) return null;
                const name = view.state.sliceDoc(word.from, word.to);
                const object = connection?.objects.find(
                  (entry) => entry.name === name,
                );
                if (!object) return null;
                return {
                  pos: word.from,
                  end: word.to,
                  above: true,
                  create() {
                    const dom = document.createElement("div");
                    dom.textContent = `${object.schema}.${object.name} · ${object.kind}`;
                    dom.style.padding = "6px";
                    return { dom };
                  },
                };
              },
              { hoverTime: prefs.hoverDelay },
            ),
          ]
        : []),
    ];
  }, [prefs, connection, tab.sql.length > prefs.maxSqlMB * 1024 * 1024]);

  /** Send an explicit AI request to the user-configured compatible service. */
  async function askAI() {
    setAiBusy(true);
    try {
      setAiAnswer(
        await call<string>("ask_ai", {
          endpoint: prefs.aiEndpoint,
          model: prefs.aiModel,
          apiKey,
          prompt: aiPrompt,
          sql: tab.sql,
          language: prefs.aiLanguage,
        }),
      );
    } catch (error) {
      setAiAnswer(String(error));
    } finally {
      setAiBusy(false);
    }
  }

  /** Open the current SQL in the external editor selected in Environment settings. */
  async function externalEdit() {
    try {
      await call("open_external_editor", {
        executable: prefs.externalEditor,
        sql: tab.sql,
      });
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
      setSelected(-1);
    }
  }

  /** Run selected SQL when present, otherwise execute the entire editor. */
  async function run() {
    const state = editor.current?.view?.state;
    const range = state?.selection.main;
    const sql =
      range && !range.empty ? state!.sliceDoc(range.from, range.to) : tab.sql;
    if (busy || !connection || !sql.trim()) return;
    setBusy(true);
    setFailed(false);
    setMessage("");
    setResults([]);
    try {
      const next = await call<Result[]>("run_query", { id: tab.session, sql });
      setResults(next);
      setSelected(0);
      setMessage(t("querySucceeded"));
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
      setSelected(-1);
    } finally {
      setBusy(false);
    }
  }

  /** Persist a named query using the existing tab ID across edits. */
  async function saveQuery() {
    if (!draftName.trim()) return;
    const query = { id: tab.id, name: draftName.trim(), sql: tab.sql };
    try {
      await call("save_query", { query });
      update({ ...tab, name: query.name });
      saved(query);
      setNaming(false);
      setFailed(false);
      setMessage(t("saved"));
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
      setSelected(-1);
    }
  }

  /** Apply formatting using the selected database's SQL dialect. */
  async function formatSql() {
    try {
      const { format } = await import("sql-formatter");
      update({
        ...tab,
        sql: format(tab.sql, {
          language:
            connection?.kind === "postgres"
              ? "postgresql"
              : (connection?.kind ?? "sqlite"),
          tabWidth: prefs.tabWidth,
          useTabs: !prefs.spaces,
        }),
      });
    } catch (error) {
      setFailed(true);
      setMessage(String(error));
      setSelected(-1);
    }
  }

  return (
    <div className="query-workspace">
      <div className="action-bar">
        <button
          onClick={() => {
            setDraftName(tab.name ?? "");
            setNaming(true);
          }}
          title={t("save")}
        >
          <Save size={15} />
          {t("save")}
        </button>
        <button onClick={() => void formatSql()}>
          <WandSparkles size={15} />
          {t("format")}
        </button>
        {prefs.externalEditor && (
          <button onClick={() => void externalEdit()}>
            {t("externalEditor")}
          </button>
        )}
        {prefs.showAI && (
          <button
            disabled={!prefs.aiEnabled}
            onClick={() => setAiOpen(!aiOpen)}
          >
            {t("askAI")}
          </button>
        )}
      </div>
      {aiOpen && (
        <div className="ai-panel">
          <input
            type="password"
            aria-label="API key"
            placeholder="API key"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
          />
          <textarea
            aria-label={t("askAI")}
            value={aiPrompt}
            onChange={(event) => setAiPrompt(event.target.value)}
          />
          <button
            disabled={
              aiBusy || !aiPrompt.trim() || !prefs.aiEndpoint || !prefs.aiModel
            }
            onClick={() => void askAI()}
          >
            {t("askAI")}
          </button>
          {aiAnswer && <pre>{aiAnswer}</pre>}
        </div>
      )}
      {naming && (
        <form
          className="action-bar"
          onSubmit={(e) => {
            e.preventDefault();
            void saveQuery();
          }}
        >
          <input
            aria-label={t("name")}
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
          />
          <button>{t("save")}</button>
          <button type="button" onClick={() => setNaming(false)}>
            {t("cancel")}
          </button>
        </form>
      )}
      <div className="action-bar">
        <select
          aria-label={t("connection")}
          value={connection?.id ?? ""}
          onChange={(e) => update({ ...tab, session: e.target.value })}
        >
          <option value="">{t("selectConnection")}</option>
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <button
          className="run"
          disabled={busy || !connection || !tab.sql.trim()}
          onClick={() => void run()}
        >
          <Play size={14} />
          {t("run")}
        </button>
      </div>
      <div
        className="editor"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void run();
          }
        }}
      >
        <CodeMirror
          ref={editor}
          aria-label="SQL"
          value={tab.sql}
          extensions={extensions}
          basicSetup={{
            lineNumbers: prefs.lineNumbers,
            foldGutter: prefs.folding,
            bracketMatching: prefs.brackets,
            highlightSelectionMatches: prefs.brackets,
            syntaxHighlighting: false,
            autocompletion: false,
            closeBrackets: prefs.brackets,
          }}
          height="100%"
          theme={dark ? "dark" : "light"}
          onChange={(sql) => update({ ...tab, sql })}
        />
      </div>
      <div className="result-area">
        <div className="subtabs">
          <button
            className={selected < 0 ? "selected" : ""}
            onClick={() => setSelected(-1)}
          >
            {t("messages")}
          </button>
          {results.map((_, i) => (
            <button
              key={i}
              className={selected === i ? "selected" : ""}
              onClick={() => setSelected(i)}
            >
              {t("result")} {i + 1}
            </button>
          ))}
        </div>
        {busy ? (
          <div className="empty">{t("busy")}</div>
        ) : selected < 0 ? (
          <pre className={failed ? "message error" : "message"}>
            {message || t("noResult")}
          </pre>
        ) : results[selected] ? (
          <>
            <DataGrid t={t} result={results[selected]} />
            <div className="status inner">
              <span>
                {t("affected")} {results[selected].affectedRows}
              </span>
              <span>
                {t("elapsed")} {results[selected].elapsedMs} ms
              </span>
              {results[selected].truncated && <span>{t("truncated")}</span>}
            </div>
          </>
        ) : (
          <div className="empty">{t("noResult")}</div>
        )}
      </div>
    </div>
  );
}

/** Browse table structure and stage primary-key-addressed edits against a page. */
export function TableWorkspace({
  t,
  tab,
  update,
  status,
  connected,
  dirty,
}: {
  t: Translate;
  tab: TableTab;
  update: (tab: TableTab) => void;
  status: (message: string) => void;
  connected: boolean;
  dirty: (value: boolean) => void;
}) {
  const { prefs } = usePreferences();
  const pageSize = prefs.limitRecords ? prefs.pageSize : 0;
  const [preview, setPreview] = useState(false);
  const [previewSQL, setPreviewSQL] = useState("");
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result>();
  const [total, setTotal] = useState("0");
  const [fields, setFields] = useState<Field[]>([]);
  const [changes, setChanges] = useState<
    Record<string, { row: number; column: number; value: Cell }>
  >({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { schema, name, kind } = tab.object;
  const args = useMemo(
    () => ({ id: tab.session, schema, table: name }),
    [tab.session, schema, name],
  );
  const keys = fields.filter((f) => f.primaryKey);
  const entries = Object.values(changes);
  useEffect(() => {
    dirty(entries.length > 0);
  }, [entries.length, dirty]);
  useEffect(() => {
    setPage(0);
    setChanges({});
  }, [pageSize]);
  useEffect(() => {
    if (!connected) {
      setResult(undefined);
      setFields([]);
      setChanges({});
      setBusy(false);
      return;
    }
    let active = true;
    setBusy(true);
    setError("");
    const requests =
      tab.mode === "data"
        ? call<[Result, string]>("read_page", { ...args, page, size: pageSize })
        : Promise.resolve(undefined);
    Promise.all([call<Field[]>("table_fields", args), requests])
      .then(([next, data]) => {
        if (!active) return;
        setFields(next);
        if (data) {
          setResult(data[0]);
          setTotal(data[1]);
        }
      })
      .catch((e) => {
        if (active) {
          setError(String(e));
          setResult(undefined);
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [args, connected, page, pageSize, version, tab.mode]);

  /** Prompt before replacing a page that contains uncommitted changes. */
  async function navigate(action: () => void) {
    if (entries.length && !(await confirm(t("discardConfirm")))) return;
    setChanges({});
    action();
  }

  /** Stage a cell value and remove it from the batch if it returns to the original. */
  function stage(row: number, column: number, value: Cell) {
    if (prefs.autoApply) {
      void commitChanges([{ row, column, value }]);
      return;
    }
    setChanges((previous) => {
      const next = { ...previous },
        coordinate = `${row}:${column}`;
      const original = result?.rows[row][column];
      if (
        value === original ||
        (value !== null &&
          original !== null &&
          cellText(value) === cellText(original))
      )
        delete next[coordinate];
      else next[coordinate] = { row, column, value };
      return next;
    });
  }

  /** Build edits from the original page, keeping optimistic concurrency values unchanged. */
  function makeEdits(batch = entries): CellEdit[] {
    if (!result) return [];
    return batch.map(({ row, column, value }) => ({
      keys: keys.map((key) => [
        key.name,
        result.rows[row][result.columns.findIndex((c) => c.name === key.name)],
      ]),
      column: result.columns[column].name,
      original: result.rows[row][column],
      value,
    }));
  }

  /** Fetch the actual validated commit statements and bindings for the SQL preview. */
  async function showPreview() {
    try {
      const statements = await call<[string, (string | null)[]][]>(
        "preview_edits",
        { ...args, edits: makeEdits() },
      );
      setPreviewSQL(
        statements
          .map(([sql, bindings]) => `${sql};\n${JSON.stringify(bindings)}`)
          .join("\n\n"),
      );
      setPreview(true);
    } catch (error) {
      setError(String(error));
    }
  }

  /** Apply the complete staged batch and reload the current page after committing. */
  async function commitChanges(batch = entries) {
    if (!result || !batch.length) return;
    setBusy(true);
    setError("");
    const edits = makeEdits(batch);

    try {
      await call("save_edits", { ...args, edits });
      setChanges({});
      setVersion((v) => v + 1);
      status(t("changed"));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Allow text-like scalar edits on non-key fields of tables with a primary key. */
  function editable(column: string) {
    const field = fields.find((f) => f.name === column);
    return (
      !!field &&
      kind === "table" &&
      keys.length > 0 &&
      !field.primaryKey &&
      !/blob|binary|bytea|geometry|\[\]/i.test(field.dataType)
    );
  }

  const display = result && {
    ...result,
    rows: result.rows.map((row, r) =>
      row.map((value, c) => {
        const change = changes[`${r}:${c}`];
        return change ? change.value : value;
      }),
    ),
  };
  const start = Number(total) ? page * pageSize + 1 : 0;
  return (
    <div className="table-workspace">
      <div className="action-bar">
        <button
          className={tab.mode === "data" ? "selected" : ""}
          onClick={() => void navigate(() => update({ ...tab, mode: "data" }))}
        >
          {t("data")}
        </button>
        <button
          className={tab.mode === "structure" ? "selected" : ""}
          onClick={() =>
            void navigate(() => update({ ...tab, mode: "structure" }))
          }
        >
          {t("structure")}
        </button>
        <button
          disabled={busy || !connected}
          onClick={() => void navigate(() => setVersion((v) => v + 1))}
        >
          <RefreshCw size={14} />
          {t("refresh")}
        </button>
        {tab.mode === "data" && (
          <>
            <button
              disabled={busy || !entries.length || !connected}
              onClick={() =>
                prefs.sqlPreview ? void showPreview() : void commitChanges()
              }
            >
              <Save size={14} />
              {t("writeChanges")}
            </button>
            <button
              disabled={!entries.length || busy}
              onClick={() => setChanges({})}
            >
              <Undo2 size={14} />
              {t("discard")}
            </button>
          </>
        )}
      </div>
      {error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}
      {!connected ? (
        <div className="empty">{t("connectionNeeded")}</div>
      ) : busy ? (
        <div className="empty">{t("busy")}</div>
      ) : tab.mode === "structure" ? (
        <div className="grid-scroll">
          <table className="grid">
            <thead>
              <tr>
                {(
                  ["field", "type", "nullable", "primary", "default"] as const
                ).map((id) => (
                  <th key={id}>{t(id)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.name}>
                  <td>{f.name}</td>
                  <td>{f.dataType}</td>
                  <td>{t(f.nullable ? "yes" : "no")}</td>
                  <td>{f.primaryKey ? "🔑" : "–"}</td>
                  <td>{f.defaultValue ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        display && (
          <DataGrid
            key={`${page}:${version}`}
            t={t}
            result={display}
            editable={editable}
            edit={stage}
            pending={(r, c) => !!changes[`${r}:${c}`]}
          />
        )
      )}
      {connected && tab.mode === "data" && (
        <div className="status inner">
          <button
            aria-label={t("previous")}
            disabled={!pageSize || !page || busy}
            onClick={() => void navigate(() => setPage((p) => p - 1))}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            {start}–
            {Math.min(
              pageSize ? (page + 1) * pageSize : (result?.rows.length ?? 0),
              Number(total),
            )}{" "}
            / {total}
          </span>
          <button
            aria-label={t("next")}
            disabled={
              !pageSize || busy || (page + 1) * pageSize >= Number(total)
            }
            onClick={() => void navigate(() => setPage((p) => p + 1))}
          >
            <ChevronRight size={16} />
          </button>
          <span>
            {result?.truncated
              ? t("truncated")
              : entries.length
                ? `${t("pendingEdits")} ${entries.length}`
                : t(keys.length && kind === "table" ? "cellEdit" : "noKey")}
          </span>
        </div>
      )}
      {preview && (
        <div className="modal-backdrop">
          <section className="dialog" role="dialog" aria-modal="true">
            <h2>{t("sqlPreview")}</h2>
            <pre className="sql-preview">{previewSQL}</pre>
            <p>
              {t("pendingEdits")} {entries.length}
            </p>
            <div className="dialog-actions">
              <button onClick={() => setPreview(false)}>{t("cancel")}</button>
              <button
                onClick={() => {
                  setPreview(false);
                  void commitChanges();
                }}
              >
                {t("writeChanges")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

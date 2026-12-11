import { useMemo } from "react";
import { MySQL, PostgreSQL, SQLite, sql } from "@codemirror/lang-sql";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import {
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { indentMore, insertTab } from "@codemirror/commands";
import { autocompletion } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import type { Preferences } from "./preferences";
import type { DbObject, Kind } from "./api";

const dialects = { sqlite: SQLite, mysql: MySQL, postgres: PostgreSQL };

/** Share SQL behavior and appearance between the query editor and settings preview. */
export function useSqlEditor(
  text: string,
  prefs: Preferences,
  dark: boolean,
  connection?: { kind: Kind; objects: DbObject[] },
) {
  // Use UTF-8 bytes for both the threshold and extension reconfiguration.
  const large = useMemo(
    () => new Blob([text]).size > prefs.maxSqlMB * 1024 * 1024,
    [text, prefs.maxSqlMB],
  );
  return useMemo(
    () => ({
      large,
      basicSetup: {
        lineNumbers: prefs.lineNumbers,
        foldGutter: prefs.folding && !large,
        bracketMatching: prefs.brackets && !large,
        highlightSelectionMatches: prefs.brackets && !large,
        syntaxHighlighting: false,
        autocompletion: false,
        closeBrackets: prefs.brackets && !large,
      },
      extensions: [
        // Remove the language parser as well as completion for oversized documents.
        ...(!large
          ? [
              sql({
                dialect: dialects[connection?.kind ?? "sqlite"],
                schema: Object.fromEntries(
                  (connection?.objects ?? []).map((object) => [object.name, []]),
                ),
              }),
            ]
          : []),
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
        // Use the application palette without a theme's additional syntax highlighter.
        EditorView.theme(
          {
            "&": {
              backgroundColor: prefs.backgroundColor || "var(--bg)",
              color: prefs.commonColor || "var(--text)",
              fontSize: `${prefs.editorFontSize}px`,
            },
            ".cm-scroller": {
              fontFamily: prefs.editorDefaultFont
                ? "Menlo, Consolas, monospace"
                : prefs.editorFont,
            },
            ".cm-gutters": {
              backgroundColor: "var(--panel)",
              color: "var(--muted)",
              borderColor: "var(--border)",
            },
            ".cm-activeLine, .cm-activeLineGutter": {
              backgroundColor: "var(--stripe)",
            },
            ".cm-cursor, .cm-dropCursor": {
              borderLeftColor: prefs.commonColor || "var(--text)",
            },
            "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
              backgroundColor: "var(--selected)",
            },
            ".cm-tooltip": {
              backgroundColor: "var(--panel)",
              color: "var(--text)",
              borderColor: "var(--border)",
            },
            ".cm-tooltip-autocomplete ul li[aria-selected]": {
              backgroundColor: "var(--selected)",
              color: "var(--text)",
            },
          },
          { dark },
        ),
      ],
    }),
    [prefs, connection, dark, large],
  );
}

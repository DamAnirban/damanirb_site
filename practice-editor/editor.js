// Code editor for the practice pages: CodeMirror 6 with Verilog highlighting,
// bundled into one self-hosted ES module (see build.mjs).
//
//   const ed = createEditor({ parent, doc, onRun, onChange });
//   ed.getValue(); ed.setValue(text); ed.focus(); ed.gotoLine(n);
//   ed.setErrors([{ line, message, severity: 'error' | 'warning' }]);
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Prec } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language';
import { setDiagnostics, lintGutter } from '@codemirror/lint';
import { tags as t } from '@lezer/highlight';
import { verilog } from '@codemirror/legacy-modes/mode/verilog';

// Colors from the site palette (text #0e2126, primary #006078), checked for
// contrast on white.
const highlight = HighlightStyle.define([
  { tag: t.keyword, color: '#006078', fontWeight: '600' },
  { tag: [t.number, t.bool], color: '#9a3412' },
  { tag: t.string, color: '#166534' },
  { tag: t.comment, color: '#5b6b70', fontStyle: 'italic' },
  { tag: [t.meta, t.processingInstruction], color: '#7c3aed' },
  { tag: [t.typeName, t.className], color: '#0f766e' },
  { tag: t.variableName, color: '#0e2126' },
  { tag: t.operator, color: '#334155' },
]);

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '14px', backgroundColor: '#ffffff', color: '#0e2126' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', lineHeight: '1.55' },
  '.cm-gutters': { backgroundColor: '#fdf7f5', color: '#5b6b70', borderRight: '1px solid #e8dcd8' },
  '.cm-activeLine': { backgroundColor: '#00607808' },
  '.cm-activeLineGutter': { backgroundColor: '#00607814' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: '#006078' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#82bac455 !important' },
});

export function createEditor({ parent, doc = '', onRun, onChange }) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        basicSetup,
        StreamLanguage.define(verilog),
        syntaxHighlighting(highlight),
        indentUnit.of('  '),
        theme,
        lintGutter(),
        keymap.of([indentWithTab]),
        Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { onRun?.(); return true; } }])),
        EditorView.updateListener.of(u => { if (u.docChanged) onChange?.(u.state.doc.toString()); }),
        EditorView.contentAttributes.of({ 'aria-label': 'Verilog code editor' }),
      ],
    }),
  });

  const lineRange = n => {
    const doc = view.state.doc;
    const line = doc.line(Math.min(Math.max(1, n), doc.lines));
    return { from: line.from, to: line.to };
  };

  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    focus: () => view.focus(),
    gotoLine(n) {
      const { from } = lineRange(n);
      view.dispatch({ selection: { anchor: from }, scrollIntoView: true });
      view.focus();
    },
    setErrors(list) {
      view.dispatch(setDiagnostics(view.state, list.map(e => ({
        ...lineRange(e.line), severity: e.severity ?? 'error', message: e.message,
      }))));
    },
  };
}

// Code editor for the practice pages: CodeMirror 6 with Verilog highlighting,
// bundled into one self-hosted ES module (see build.mjs).
//
//   const ed = createEditor({ parent, doc, onRun, onChange, dark });
//   ed.getValue(); ed.setValue(text); ed.focus(); ed.gotoLine(n); ed.setDark(bool);
//   Several files (playground tabs), each keeping its own undo history:
//   ed.openDoc(key, text)  switch to file `key` (created with `text` the first time)
//   ed.renameDoc(old, key); ed.closeDoc(key)
//   ed.setErrors([{ line, message, severity: 'error' | 'warning' }]);
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Prec, Compartment } from '@codemirror/state';
import { indentWithTab } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting, indentUnit } from '@codemirror/language';
import { setDiagnostics, lintGutter } from '@codemirror/lint';
import { tags as t } from '@lezer/highlight';
import { verilog } from '@codemirror/legacy-modes/mode/verilog';

// Light: site palette (text #0e2126, primary #006078), checked on white.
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

const base = EditorView.theme({
  '&': { height: '100%', fontSize: '14px' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', lineHeight: '1.55' },
  '&.cm-focused': { outline: 'none' },
});

const light = EditorView.theme({
  '&': { backgroundColor: '#ffffff', color: '#0e2126' },
  '.cm-gutters': { backgroundColor: '#fdf7f5', color: '#5b6b70', borderRight: '1px solid #e8dcd8' },
  '.cm-activeLine': { backgroundColor: '#00607808' },
  '.cm-activeLineGutter': { backgroundColor: '#00607814' },
  '.cm-cursor': { borderLeftColor: '#006078' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#82bac455 !important' },
});

// Dark: deep teal-black background (matches the site's text color family),
// colors checked for contrast on #0b1a1e.
const darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#5fd4ee', fontWeight: '600' },
  { tag: [t.number, t.bool], color: '#fdba74' },
  { tag: t.string, color: '#86efac' },
  { tag: t.comment, color: '#8aa0a6', fontStyle: 'italic' },
  { tag: [t.meta, t.processingInstruction], color: '#c4b5fd' },
  { tag: [t.typeName, t.className], color: '#5eead4' },
  { tag: t.variableName, color: '#e6eef0' },
  { tag: t.operator, color: '#cbd5e1' },
]);

const dark = EditorView.theme({
  '&': { backgroundColor: '#0b1a1e', color: '#e6eef0' },
  '.cm-gutters': { backgroundColor: '#0f2227', color: '#8aa0a6', borderRight: '1px solid #21383e' },
  '.cm-activeLine': { backgroundColor: '#ffffff0a' },
  '.cm-activeLineGutter': { backgroundColor: '#ffffff12' },
  '.cm-cursor': { borderLeftColor: '#5fd4ee' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: '#82bac440 !important' },
  '.cm-tooltip': { backgroundColor: '#142a30', color: '#e6eef0', border: '1px solid #21383e' },
  '.cm-panels': { backgroundColor: '#0f2227', color: '#e6eef0' },
}, { dark: true });

const look = isDark => [isDark ? dark : light, syntaxHighlighting(isDark ? darkHighlight : highlight)];

export function createEditor({ parent, doc = '', onRun, onChange, dark: isDark = false }) {
  const theme = new Compartment();
  const extensions = [
        basicSetup,
        StreamLanguage.define(verilog),
        base,
        theme.of(look(isDark)),
        indentUnit.of('  '),
        lintGutter(),
        keymap.of([indentWithTab]),
        Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { onRun?.(); return true; } }])),
        EditorView.updateListener.of(u => { if (u.docChanged) onChange?.(u.state.doc.toString()); }),
        EditorView.contentAttributes.of({ 'aria-label': 'Verilog code editor' }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
  let dark = isDark;
  const docs = new Map(); // key -> saved EditorState
  let currentKey = null;

  const lineRange = n => {
    const doc = view.state.doc;
    const line = doc.line(Math.min(Math.max(1, n), doc.lines));
    return { from: line.from, to: line.to };
  };

  return {
    view,
    getValue: () => view.state.doc.toString(),
    setDark(on) { dark = on; view.dispatch({ effects: theme.reconfigure(look(on)) }); },
    openDoc(key, text = '') {
      if (key === currentKey) return;
      if (currentKey !== null) docs.set(currentKey, view.state);
      let state = docs.get(key) ?? EditorState.create({ doc: text, extensions });
      view.setState(state);
      view.dispatch({ effects: theme.reconfigure(look(dark)) }); // saved states keep their old theme
      currentKey = key;
    },
    renameDoc(oldKey, key) {
      if (currentKey === oldKey) currentKey = key;
      else if (docs.has(oldKey)) { docs.set(key, docs.get(oldKey)); }
      docs.delete(oldKey);
    },
    closeDoc(key) { docs.delete(key); if (currentKey === key) currentKey = null; },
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

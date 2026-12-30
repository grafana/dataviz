import {
  acceptCompletion,
  autocompletion,
  type Completion,
  type CompletionContext,
  pickedCompletion,
  startCompletion,
} from '@codemirror/autocomplete';
import { indentWithTab } from '@codemirror/commands';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter } from '@codemirror/lint';
import { Compartment } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { findNodeAtLocation, format, getLocation, parseTree } from 'jsonc-parser';

import type { GrafanaTheme2 } from '@grafana/data';

import { config } from '../examples/catalog.ts';
import type { Hint } from './schema.ts';

declare const SCHEMA: typeof import('./schema.ts').root;
const nextKey = /^\s*"/;
const emptyValue = /(?:\{\}|\[\]|"")$/;
const wordPattern = /["\w.\- ]*$/;
const quotedTail = /^[^"\n,:}\]]*"/;
const bareTail = /^[\w.-]*/;
const leadingQuote = /^"/;
const colon = /^\s*:/;

function sample(node: Hint, key: string | number | undefined, idx: number) {
  if (node.initial !== undefined) {
    return node.initial;
  }
  if (key === 'panel') {
    return config(idx).panel;
  }
  return (
    node.values?.[0] ??
    (node.items || node.type === 'array'
      ? []
      : node.props || node.type === 'object'
        ? {}
        : node.type === 'number'
          ? 0
          : '')
  );
}
// Format the touched lines in the same undo step as accepting the suggestion.
function insertFormatted(template: string): Exclude<Completion['apply'], string | undefined> {
  return (view, completion, from, to) => {
    const { state } = view;
    const sibling = nextKey.test(state.doc.sliceString(to));
    const insert = template + (sibling ? ',' : '');
    const changes = state.changes({ from, to, insert });
    const doc = changes.apply(state.doc);
    const offset = doc.lineAt(from).from;
    const length = doc.lineAt(from + insert.length).to - offset;
    const edits = format(doc.toString(), { offset, length }, { insertSpaces: true, tabSize: 2 });
    const anchor = from + template.length - (emptyValue.test(template) ? 1 : 0);
    view.dispatch(
      {
        changes,
        selection: { anchor },
        annotations: pickedCompletion.of(completion),
        userEvent: 'input.complete',
        scrollIntoView: true,
      },
      {
        sequential: true,
        changes: edits.map((edit) => ({ from: edit.offset, to: edit.offset + edit.length, insert: edit.content })),
      }
    );
  };
}

function completionTarget(c: CompletionContext, idx: number) {
  const text = c.state.doc.toString();
  const pos = c.pos;
  const loc = getLocation(text, pos);
  const path = loc.path.slice();
  const key = loc.isAtPropertyKey ? path.pop() : null;
  const tree = parseTree(text);
  if (!tree) {
    return null;
  }
  const type = findNodeAtLocation(tree, ['panel', 'type'])?.value;
  let node: Hint | undefined = Object.hasOwn(SCHEMA, type) ? SCHEMA[type] : SCHEMA[config(idx).panel.type];
  for (const part of path) {
    node = typeof part === 'number' ? node?.items : node?.props?.[part];
  }
  if (!node) {
    return null;
  }
  return { text, tree, node, path, key, property: loc.isAtPropertyKey };
}
type Target = NonNullable<ReturnType<typeof completionTarget>>;
type Add = (label: unknown, template: string, detail: string, type: string, info?: string) => void;

function completionRange(c: CompletionContext, text: string) {
  const pos = c.pos;
  const word = c.matchBefore(wordPattern);
  const quote = word?.text.indexOf('"') ?? -1;
  const from = word && quote >= 0 ? word.from + quote : pos - (word?.text.trimStart().length || 0);
  const after = text.slice(pos);
  const tail = quote >= 0 ? after.match(quotedTail)?.[0] || '' : after.match(bareTail)?.[0] || '';
  const to = pos + tail.length;

  if (!c.explicit && word?.text.endsWith('"') && word.text.indexOf('"') !== word.text.length - 1) {
    return null;
  }
  const prefix = text.slice(from, pos).replace(leadingQuote, '').toLowerCase();
  return { from, to, prefix };
}

function propertyOptions({ tree, node, path, key, text }: Target, to: number, idx: number, add: Add) {
  const parent = findNodeAtLocation(tree, path);
  const keys = parent?.children?.map((n) => n.children?.[0]?.value) || [];
  for (const [k, v] of Object.entries(node.props || {})) {
    if (keys.includes(k) && k !== key) {
      continue;
    }
    const suffix = colon.test(text.slice(to)) ? '' : `: ${JSON.stringify(sample(v, k, idx))}`;
    add(
      k,
      JSON.stringify(k) + suffix,
      v.values?.join(' | ') || v.type || (v.items ? 'array' : 'object'),
      'property',
      v.description
    );
  }
}
function valueOptions({ node, path }: Target, idx: number, add: Add) {
  const name = path.at(-1);
  let vals = node.values;
  if (name === 'unit') {
    vals = ['ms', 's', 'reqps', 'percent', 'bytes', 'Bps', 'short', 'celsius', 'none'];
  }
  for (const val of vals || []) {
    add(val, JSON.stringify(val), String(name), 'constant');
  }
  if (!vals && (node.props || node.items)) {
    add(node.items ? 'Array' : 'Object', JSON.stringify(sample(node, name, idx)), 'Insert template', 'type');
  }
}
function complete(c: CompletionContext, idx: number) {
  const target = completionTarget(c, idx);
  if (!target) {
    return null;
  }
  const range = completionRange(c, target.text);
  if (!range) {
    return null;
  }
  const { from, to, prefix } = range;
  const options: Completion[] = [];
  const add: Add = (label, template, detail, type, info) => {
    if (!(c.explicit || String(label).toLowerCase().startsWith(prefix))) {
      return;
    }
    options.push({ label: String(label), apply: insertFormatted(template), detail, type, info });
  };
  if (target.property) {
    propertyOptions(target, to, idx, add);
  } else {
    valueOptions(target, idx, add);
  }
  if (options.length === 0) {
    return null;
  }
  // Explicit completion keeps alternatives available, with prefix matches first for Tab.
  if (c.explicit && prefix) {
    const rank = (option: Completion) => (option.label.toLowerCase().startsWith(prefix) ? 0 : 1);
    options.sort((a, b) => rank(a) - rank(b));
  }
  return { from, to, options, filter: false };
}
export function createEditor(
  parent: HTMLElement,
  idx: number,
  doc: string,
  onChange: (doc: string) => void,
  onCursor: (cursor: string) => void
) {
  const editorTheme = new Compartment();
  const editor = new EditorView({
    parent,
    doc,
    extensions: [
      basicSetup,
      json(),
      editorTheme.of([]),
      linter(jsonParseLinter()),
      keymap.of([{ key: 'Tab', run: acceptCompletion }, indentWithTab, { key: 'Alt-/', run: startCompletion }]),
      autocompletion({
        override: [(context) => complete(context, idx)],
        interactionDelay: 0,
        activateOnTyping: true,
        activateOnTypingDelay: 60,
      }),
      EditorView.updateListener.of((u) => {
        const p = u.state.selection.main.head;
        const line = u.state.doc.lineAt(p);
        if (u.selectionSet || u.docChanged) {
          onCursor(`Ln ${line.number} · Col ${p - line.from + 1}`);
        }
        if (u.docChanged) {
          onChange(u.state.doc.toString());
        }
      }),
    ],
  });
  function replace(doc: string) {
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: doc },
      selection: { anchor: 0 },
      scrollIntoView: true,
    });
  }
  return {
    replace,
    text: () => editor.state.doc.toString(),
    setTheme({ colors, typography }: GrafanaTheme2) {
      const surface = { backgroundColor: colors.background.primary, color: colors.text.primary };
      const styles = EditorView.theme({
        '&': { ...surface, height: '100%', fontSize: typography.sm.fontSize },
        '.cm-gutters': { ...surface, color: colors.text.secondary },
        '.cm-scroller': { fontFamily: typography.fontFamilyMonospace, lineHeight: '1.65' },
      });
      editor.dispatch({ effects: editorTheme.reconfigure(colors.mode === 'dark' ? [styles, oneDark] : styles) });
    },
    destroy: () => editor.destroy(),
  };
}

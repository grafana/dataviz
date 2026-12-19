import { Compartment } from '@codemirror/state';
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter } from '@codemirror/lint';
import { acceptCompletion, autocompletion, pickedCompletion, startCompletion } from '@codemirror/autocomplete';
import { oneDark } from '@codemirror/theme-one-dark';
import { format, getLocation, findNodeAtLocation, parseTree } from 'jsonc-parser';
import { render, version } from '@grafana/viz-renderer/standalone';

import { cases, live, resource, snapshot } from './examples.mjs';

const $ = (id) => document.getElementById(id);
const pretty = (x) => JSON.stringify(x, null, 2);
let idx = 0,
  handle,
  context,
  timer,
  generation = 0,
  theme = 'dark',
  loading = false;
const drafts = new Map();
function sample(node, key) {
  if (node.initial !== undefined) {
    return node.initial;
  }
  if (key === 'options' && node.props && Object.keys(node.props).length === 1) {
    return { [Object.keys(node.props)[0]]: {} };
  }
  if (key === 'domain') {
    return { infer: 'shared' };
  }
  if (key === 'noValue') {
    return 'N/A';
  }
  if (key === 'mappings') {
    return [{ type: 'value', options: { 0: { text: 'Offline' } } }];
  }
  if (node.variants) {
    return {};
  }
  if (node.additional?.props?.text) {
    return { 0: { text: 'Offline' } };
  }
  if (key === 'overrides') {
    return [{ field: fieldNames()[0] || 'Search', decimals: 1 }];
  }
  if (key === 'targets') {
    return [{ refId: 'A' }];
  }
  if (key === 'spec') {
    return resource(idx).spec;
  }
  if (key === 'color' && node.props?.fixedColor) {
    return { mode: 'fixed', fixedColor: '#5794F2' };
  }
  if (key === 'fill' && node.props?.opacity) {
    return { opacity: 0.3 };
  }
  if (key === 'stroke' && node.props?.width) {
    return { width: 2 };
  }
  if (key === 'visibility') {
    return { legend: false };
  }
  if (key === 'thresholds' && node.props?.steps) {
    return {
      mode: 'absolute',
      steps: [
        { value: null, color: 'green' },
        { value: 80, color: 'red' },
      ],
    };
  }
  if (key === 'steps' && node.items?.props?.color) {
    return [{ value: null, color: 'green' }];
  }
  if (key === 'calcs') {
    return ['mean'];
  }
  if (key === 'value') {
    return 1;
  }
  return node.values?.[0] ?? (node.items ? [] : node.props ? {} : node.type === 'number' ? 0 : '');
}
const fieldNames = () =>
  context?.data.flatMap((f) => f.fields.filter((s) => s.type === 'number').map((s) => s.name)) || [];
// Format the touched lines in the same undo step as accepting the suggestion.
function insertFormatted(template) {
  return (view, completion, from, to) => {
    const { state } = view;
    const sibling = /^\s*"/.test(state.doc.sliceString(to));
    const insert = template + (sibling ? ',' : '');
    const changes = state.changes({ from, to, insert });
    const doc = changes.apply(state.doc);
    const offset = doc.lineAt(from).from;
    const length = doc.lineAt(from + insert.length).to - offset;
    const edits = format(doc.toString(), { offset, length }, { insertSpaces: true, tabSize: 2 });
    const anchor = from + template.length - (/(?:\{\}|\[\]|"")$/.test(template) ? 1 : 0);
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

function complete(c) {
  const text = c.state.doc.toString(),
    pos = c.pos;
  const loc = getLocation(text, pos);
  const path = loc.path.slice();
  const key = loc.isAtPropertyKey ? path.pop() : null;
  const tree = parseTree(text);
  const vizType = findNodeAtLocation(tree, ['spec', 'vizType'])?.value;
  let node = SCHEMA;
  for (const [index, part] of path.entries()) {
    node = typeof part === 'number' ? node?.items : (node?.props?.[part] ?? node?.additional);
    if (node?.variants) {
      const kind = findNodeAtLocation(tree, [...path.slice(0, index), 'type'])?.value;
      node = Object.hasOwn(node.variants, kind) ? node.variants[kind] : undefined;
    }
    if (node?.byType && Object.hasOwn(node.byType, vizType)) {
      node = node.byType[vizType];
    }
  }
  if (!node) {
    return null;
  }
  const word = c.matchBefore(/["\w.\- ]*$/);
  const quote = word?.text.indexOf('"') ?? -1;
  const from = quote >= 0 ? word.from + quote : pos - (word?.text.trimStart().length || 0);
  const after = text.slice(pos);
  const tail = quote >= 0 ? after.match(/^[^"\n,:}\]]*"/)?.[0] || '' : after.match(/^[\w.-]*/)?.[0] || '';
  const to = pos + tail.length;
  const options = [];
  if (!c.explicit && word?.text.endsWith('"') && word.text.indexOf('"') !== word.text.length - 1) {
    return null;
  }
  const prefix = text.slice(from, pos).replace(/^"/, '').toLowerCase();
  const add = (label, template, detail, type, info) => {
    if (!c.explicit && !String(label).toLowerCase().startsWith(prefix)) {
      return;
    }
    options.push({ label: String(label), apply: insertFormatted(template), detail, type, info });
  };
  if (loc.isAtPropertyKey) {
    const parent = findNodeAtLocation(tree, path);
    const keys = parent?.children?.map((n) => n.children?.[0]?.value) || [];
    for (const [k, v] of Object.entries(node.props || {})) {
      if (node.props.fixedColor) {
        const mode = findNodeAtLocation(tree, [...path, 'mode'])?.value;
        if (
          typeof mode === 'string' &&
          ((k === 'reverse' && !mode.startsWith('continuous-')) ||
            (k === 'assignment' && !mode.startsWith('palette-')) ||
            (k === 'gradientColorTo' && mode !== 'gradient'))
        ) {
          continue;
        }
      }
      if (keys.includes(k) && k !== key) {
        continue;
      }
      const suffix = /^\s*:/.test(text.slice(to)) ? '' : ': ' + JSON.stringify(sample(v, k));
      add(
        k,
        JSON.stringify(k) + suffix,
        k === 'task' ? 'Intent · unavailable' : v.values?.join(' | ') || v.type || (v.items ? 'array' : 'object'),
        'property',
        v.description
      );
    }
  } else {
    const name = path.at(-1);
    let vals = node.values;
    if (name === 'unit') {
      vals = ['ms', 's', 'reqps', 'percent', 'bytes', 'Bps', 'short', 'celsius', 'none'];
    }
    if (name === 'field' && path.at(-3) === 'overrides') {
      vals = fieldNames();
    }
    if ((name === 'from' || name === 'to') && path.at(-2) === 'options') {
      vals = [null, 0, 100];
    }
    if (name === 'value' && path.at(-3) === 'steps') {
      const mode = findNodeAtLocation(tree, [...path.slice(0, -3), 'mode'])?.value;
      vals = mode === 'percentage' ? [null, 0, 0.8, 1] : [null, 0, 80];
    }
    for (const val of vals || []) {
      add(val, JSON.stringify(val), name === 'task' ? 'Intent · unavailable' : String(name), 'constant');
    }
    if (!vals && (node.props || node.items)) {
      add(node.items ? 'Array' : 'Object', JSON.stringify(sample(node, name)), 'Insert template', 'type');
    }
  }
  if (!options.length) {
    return null;
  }
  // Explicit completion keeps alternatives available, with prefix matches first for Tab.
  if (c.explicit && prefix) {
    const rank = (option) => (option.label.toLowerCase().startsWith(prefix) ? 0 : 1);
    options.sort((a, b) => rank(a) - rank(b));
  }
  return { from, to, options, filter: false };
}
function message(status, error = '') {
  $('status').textContent = status;
  $('status').classList.toggle('bad', !!error);
  $('problem').hidden = !error;
  $('problem').textContent = error;
}
function fail(e) {
  message(handle ? 'Last valid preview' : 'Cannot render', e.message);
}
function draw() {
  if (loading || !context) {
    return;
  }
  clearTimeout(timer);
  try {
    const r = JSON.parse(editor.state.doc.toString());
    const c = { ...context, theme };
    if (handle) {
      handle.update(c, r);
    } else {
      handle = render($('chart'), r, c, {
        onState: (s) => {
          if (!$('problem').hidden) {
            return;
          }
          message(
            s.state === 'ready' ? '● Ready' : s.state === 'no-data' ? 'No data' : 'Error',
            s.error?.message || ''
          );
        },
      });
    }
    message(context.data.length ? '● Ready' : 'No data');
  } catch (e) {
    fail(e);
  }
}
const editorTheme = new Compartment();
const editor = new EditorView({
  parent: $('editor'),
  doc: pretty(resource(0)),
  extensions: [
    basicSetup,
    json(),
    editorTheme.of(oneDark),
    linter(jsonParseLinter()),
    keymap.of([{ key: 'Tab', run: acceptCompletion }, indentWithTab, { key: 'Alt-/', run: startCompletion }]),
    autocompletion({ override: [complete], interactionDelay: 0, activateOnTyping: true, activateOnTypingDelay: 60 }),
    EditorView.updateListener.of((u) => {
      const p = u.state.selection.main.head,
        line = u.state.doc.lineAt(p);
      $('cursor').textContent = 'Ln ' + line.number + ' · Col ' + (p - line.from + 1);
      if (u.docChanged) {
        drafts.set(idx, u.state.doc.toString());
        clearTimeout(timer);
        timer = setTimeout(draw, 180);
      }
    }),
  ],
});
function replace(doc) {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: doc },
    selection: { anchor: 0 },
    scrollIntoView: true,
  });
}
function inspect() {
  const rows = context.data.flatMap((f) =>
    f.fields
      .filter((s) => s.type === 'number')
      .map((s) => [f.refId, s.name, s.values.filter((v) => v != null).length, s.values.at(-1)?.toFixed(2) ?? '—'])
  );
  $('summary').textContent = rows.length + ' numeric fields';
  const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('info').textContent =
    (idx === live ? 'Grafana TestData · Random walk' : 'Local fixture') +
    '   /   ' +
    time(context.timeRange.from) +
    ' – ' +
    time(context.timeRange.to);
  const table = document.createElement('table');
  for (const [i, row] of [['Query', 'Field', 'Samples', 'Latest'], ...rows].entries()) {
    const tr = table.insertRow();
    for (const v of row) {
      const cell = document.createElement(i ? 'td' : 'th');
      cell.textContent = v;
      tr.append(cell);
    }
  }
  $('table').replaceChildren(table);
}
async function load(change = false) {
  const id = ++generation;
  loading = true;
  clearTimeout(timer);
  $('refresh').disabled = true;
  $('raw').disabled = true;
  if (change) {
    handle?.destroy();
    handle = null;
    context = null;
    $('info').textContent = '';
    $('table').replaceChildren();
    $('summary').textContent = '';
    replace(drafts.get(idx) ?? pretty(resource(idx)));
  }
  message('Loading…');
  try {
    let next;
    if (idx === live) {
      const res = await fetch('/live');
      if (!res.ok) {
        throw Error((await res.text()) + '. Check local Grafana or choose a local fixture.');
      }
      next = await res.json();
    } else {
      next = snapshot(idx);
    }
    if (id !== generation) {
      return;
    }
    context = next;
    inspect();
    loading = false;
    draw();
  } catch (e) {
    if (id === generation) {
      fail(e);
    }
  } finally {
    if (id === generation) {
      loading = false;
      $('refresh').disabled = false;
      $('raw').disabled = !context;
    }
  }
}
$('version').textContent = 'Renderer ' + version;
cases.forEach(([name], i) => $('case').add(new Option(name, String(i))));
$('case').onchange = () => {
  idx = Number($('case').value);
  load(true);
};
$('reset').onclick = () => replace(pretty(resource(idx)));
$('refresh').onclick = () => load();
$('theme').onclick = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  $('theme').setAttribute('aria-pressed', String(theme === 'light'));
  $('theme').title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  document.documentElement.style.colorScheme = theme;
  editor.dispatch({ effects: editorTheme.reconfigure(theme === 'dark' ? oneDark : []) });
  if (handle && context) {
    handle.update({ ...context, theme });
  }
};
$('format').onclick = () => {
  try {
    replace(pretty(JSON.parse(editor.state.doc.toString())));
  } catch (e) {
    fail(e);
  }
};
$('copy').onclick = async () => {
  await navigator.clipboard.writeText(editor.state.doc.toString());
  $('copy').textContent = 'Copied';
  setTimeout(() => ($('copy').textContent = 'Copy'), 1100);
};
$('raw').onclick = () => {
  document.querySelector('pre').textContent = pretty({ ...context, theme });
  document.querySelector('dialog').showModal();
};
$('close').onclick = () => document.querySelector('dialog').close();
window.addEventListener('pagehide', (e) => {
  if (!e.persisted) {
    handle?.destroy();
  }
});
// Load before the first canvas measurement.
await Promise.allSettled([400, 500, 600].map((weight) => document.fonts.load(weight + ' 14px Inter')));
load();

import { cases, config } from '../examples/catalog.ts';
import { readData, type Snapshot } from './snapshot.ts';

// Groups can share labels. Keep links independent of the order of the picker.
const trailingDash = /-$/;
const padding = /=+$/;
const ids = cases.map(({ kind, label }) =>
  `${kind}-${label}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(trailingDash, '')
);

export interface View {
  idx: number;
  doc?: string;
  to?: number;
  data?: Snapshot;
}

const maxUrl = 1_500_000;
const maxBytes = 16 * 1024 * 1024;
const tooLarge = 'This view is too large to share by URL.';

// Editing the panel or switching themes should not recompress an unchanged snapshot.
const encodedSnapshots = new WeakMap<Snapshot, Promise<string>>();

async function encode(data: unknown) {
  const blob = new Blob([JSON.stringify(data)]);
  if (blob.size > maxBytes) {
    throw new Error(tooLarge);
  }
  const compressed = blob.stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  if (bytes.length > maxUrl) {
    throw new Error(tooLarge);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(padding, '');
}

function decode(value: string): Promise<unknown> {
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  let size = 0;
  const bounded = stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.length;
        if (size > maxBytes) {
          throw new Error(tooLarge);
        }
        controller.enqueue(chunk);
      },
    })
  );
  return new Response(bounded).json();
}

// A single splice preserves formatting, comments and unfinished JSON without parsing the editor text.
// Guard offsets against a different version of the scenario on the receiving end.
async function revision(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest, 0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function encodeDraft(base: string, doc: string) {
  const length = Math.min(base.length, doc.length);
  let start = 0;
  let tail = 0;
  while (start < length && base[start] === doc[start]) {
    start++;
  }
  while (tail < length - start && base.at(-1 - tail) === doc.at(-1 - tail)) {
    tail++;
  }
  if (!crypto.subtle || start + tail === 0) {
    return encode(doc);
  }
  const patch = [await revision(base), start, tail, doc.slice(start, doc.length - tail)];
  const [delta, full] = await Promise.all([encode(patch), encode(doc)]);
  return full.length < delta.length ? full : delta;
}

async function decodeDraft(idx: number, encoded: string) {
  const draft = await decode(encoded);
  if (typeof draft === 'string') {
    return draft;
  }
  if (!Array.isArray(draft)) {
    throw new Error('Invalid panel edit.');
  }
  const [version, start, tail, text] = draft;
  const base = JSON.stringify(config(idx), null, 2);
  if (version !== (await revision(base))) {
    throw new Error('This link uses a different version of the scenario.');
  }
  if (
    !(Number.isInteger(start) && Number.isInteger(tail)) ||
    start < 0 ||
    tail < 0 ||
    start + tail > base.length ||
    typeof text !== 'string'
  ) {
    throw new Error('Invalid panel edit.');
  }
  return base.slice(0, start) + text + base.slice(base.length - tail);
}

export async function readView(url: URL): Promise<View> {
  if (url.href.length > maxUrl) {
    throw new Error(tooLarge);
  }
  const id = url.searchParams.get('scenario');
  const idx = id ? ids.indexOf(id) : 0;
  if (idx < 0) {
    throw new Error('Unknown scenario.');
  }
  const params = new URLSearchParams(url.hash.slice(1));
  const encoded = params.get('data');
  const edit = params.get('edit');
  const to = Number(url.searchParams.get('to'));
  return {
    idx,
    doc: edit !== null ? await decodeDraft(idx, edit) : undefined,
    to: Number.isSafeInteger(to) && to > 0 && to < 8640000000000000 ? to : undefined,
    data: encoded ? readData(await decode(encoded)) : undefined,
  };
}

export async function viewUrl(base: URL, view: View, theme: string) {
  const url = new URL(base);
  url.searchParams.set('scenario', ids[view.idx]);
  url.searchParams.set('theme', theme);
  if (view.to && !view.data) {
    url.searchParams.set('to', String(view.to));
  } else {
    url.searchParams.delete('to');
  }
  // Keep user content in the fragment, outside the HTTP request and referrer.
  const params = new URLSearchParams();
  const original = JSON.stringify(config(view.idx), null, 2);
  if (view.doc !== undefined && view.doc !== original) {
    params.set('edit', await encodeDraft(original, view.doc));
  }
  if (view.data) {
    const encoded = encodedSnapshots.get(view.data) ?? encode(view.data);
    encodedSnapshots.set(view.data, encoded);
    params.set('data', await encoded);
  }
  url.hash = params.toString();
  if (url.href.length > maxUrl) {
    throw new Error(tooLarge);
  }
  return url;
}

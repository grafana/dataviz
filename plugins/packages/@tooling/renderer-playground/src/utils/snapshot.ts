type Range = { from: number; to: number };
interface Frame {
  schema: { refId?: string; fields: Array<{ name: string; type?: string }> };
  data: { values: unknown[][] };
}
export interface Snapshot {
  range: Range;
  capturedAt: number;
  results: Record<string, { status?: number; frames?: Frame[] }>;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSnapshot(input: unknown): input is Snapshot {
  return (
    object(input) &&
    object(input.range) &&
    Number.isFinite(input.range.from) &&
    Number.isFinite(input.range.to) &&
    Number.isFinite(input.capturedAt) &&
    object(input.results) &&
    Object.values(input.results).every(
      (result) =>
        object(result) &&
        (result.frames === undefined || (Array.isArray(result.frames) && result.frames.every(isFrame)))
    )
  );
}

function isFrame(value: unknown): value is Frame {
  return (
    object(value) &&
    object(value.schema) &&
    Array.isArray(value.schema.fields) &&
    object(value.data) &&
    Array.isArray(value.data.values) &&
    (value.schema.refId === undefined || typeof value.schema.refId === 'string') &&
    value.schema.fields.every((field) => object(field) && typeof field.name === 'string') &&
    value.data.values.every(Array.isArray)
  );
}

function validateColumns(frame: Frame, index: number) {
  const { fields } = frame.schema;
  const { values } = frame.data;
  if (fields.length !== values.length || !values.every((v) => v.length === values[0].length)) {
    throw new Error(`Frame ${index + 1} needs one equal-length column per field.`);
  }
}

// Avoid formatting or mounting a textarea with tens of thousands of lines.
export function canEditSnapshot(data: Snapshot) {
  let remaining = 20000;
  for (const result of Object.values(data.results)) {
    for (const frame of result.frames ?? []) {
      for (const column of frame.data.values) {
        remaining -= column.length;
        if (remaining < 0) {
          return false;
        }
      }
    }
  }
  return true;
}

// Inspect → JSON → DataFrame JSON (from Query) exports an array without a dashboard range.
export function readData(input: unknown, fallbackRange?: Range): Snapshot {
  if (isSnapshot(input)) {
    for (const result of Object.values(input.results)) {
      result.frames?.forEach(validateColumns);
    }
    return input;
  }
  const frames: unknown[] = Array.isArray(input) ? input : [input];
  const results: Snapshot['results'] = Object.create(null);
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (const [index, frame] of frames.entries()) {
    if (!isFrame(frame)) {
      throw new Error('Paste DataFrame JSON (from Query) or a snapshot with range, capturedAt and results.');
    }
    validateColumns(frame, index);
    for (const time of timestamps(frame)) {
      from = Math.min(from, time);
      to = Math.max(to, time);
    }
    const refId = frame.schema.refId || 'A';
    results[refId] ??= { status: 200, frames: [] };
    results[refId].frames!.push(frame);
  }
  if (from === to) {
    from -= 30000;
    to += 30000;
  }
  const range = from < to ? { from, to } : fallbackRange;
  if (!range) {
    throw new Error('Supply a time range for untimed data.');
  }
  return { range, capturedAt: Date.now(), results };
}

function* timestamps(frame: Frame) {
  for (const [index, field] of frame.schema.fields.entries()) {
    if (field.type !== 'time') {
      continue;
    }
    for (const value of frame.data.values[index]) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        yield value;
      }
    }
  }
}

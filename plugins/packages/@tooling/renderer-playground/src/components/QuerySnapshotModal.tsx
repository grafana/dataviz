import { useRef, useState } from 'react';

import { Button, Field, Modal, TextArea } from '@grafana/ui';

import { pretty } from '../utils/drafts.ts';
import { canEditSnapshot, readData, type Snapshot } from '../utils/snapshot.ts';

export function QuerySnapshotModal({
  data,
  onApply,
  onDismiss,
}: {
  data: Snapshot;
  onApply: (data: Snapshot, source: string) => void;
  onDismiss: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const editable = canEditSnapshot(data);
  const [error, setError] = useState('');
  function apply() {
    try {
      const value = JSON.parse(input.current!.value);
      const next = readData(value, data.range);
      onApply(next, next === value ? 'Edited snapshot' : 'Imported frames');
      onDismiss();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Modal title="Query snapshot" isOpen onDismiss={onDismiss} initialFocus={-1}>
      <Field
        label="Data JSON"
        description={`${editable ? 'Edit the snapshot or paste replacement data.' : 'This snapshot is too large to edit. Paste replacement data instead.'} Copy JSON from Grafana’s Inspect → JSON → DataFrame JSON (from Query). Anyone with the URL can read applied data and panel edits.`}
        invalid={!!error}
        error={error}
      >
        <TextArea
          ref={input}
          id="data"
          defaultValue={editable ? pretty(data) : ''}
          spellCheck={false}
          rows={16}
          autoFocus
          onFocus={(e) => e.target.select()}
          style={{ fontFamily: 'monospace', maxHeight: '45vh' }}
        />
      </Field>
      <Modal.ButtonRow>
        <Button variant="secondary" onClick={onDismiss}>
          Cancel
        </Button>
        <Button id="apply" onClick={apply}>
          Apply data
        </Button>
      </Modal.ButtonRow>
    </Modal>
  );
}

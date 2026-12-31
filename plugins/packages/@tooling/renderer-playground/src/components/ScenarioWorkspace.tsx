import { useDeferredValue, useMemo, useState } from 'react';

import { Box, Button, Combobox, Stack, Text, TextLink } from '@grafana/ui';

import { cases, config, snapshot } from '../examples/catalog.ts';
import { useViewUrl } from '../hooks/useViewUrl.ts';
import { type Drafts, pretty } from '../utils/drafts.ts';
import type { View } from '../utils/links.ts';
import type { Snapshot } from '../utils/snapshot.ts';
import { Inspector, numericRows } from './Inspector.tsx';
import { PanelPreview } from './PanelPreview.tsx';
import { PanelSpecEditor } from './PanelSpecEditor.tsx';
import { QuerySnapshotModal } from './QuerySnapshotModal.tsx';
import { SplitPane } from './SplitPane.tsx';
import { PaneHeader, WorkspacePane } from './WorkspacePane.tsx';

const options = cases.map(({ group, label, description }, value) => ({ group, label, description, value }));

const time = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function ScenarioWorkspace({
  view,
  select,
  drafts,
}: {
  view: View;
  select: (idx: number) => void;
  drafts: Drafts;
}) {
  const { idx } = view;
  const [draft, setDoc] = useState(() => drafts.get(idx) ?? pretty(config(idx)));
  const [editing, setEditing] = useState(false);

  const doc = useDeferredValue(draft);
  const [{ data, source }, setSnapshot] = useState<{ data: Snapshot; source: string }>(() => ({
    data: view.data ?? snapshot(idx, view.to),
    source: view.data ? 'Shared snapshot' : 'Local fixture',
  }));
  // Pasted data replaces the recording.
  const recording = source === 'Local fixture' ? cases[idx].recording : undefined;
  const rows = useMemo(() => numericRows(data), [data]);
  const hasTime = Object.values(data.results).some((result) =>
    result.frames?.some((frame) => frame.schema.fields.some((field) => field.type === 'time'))
  );
  const linkError = useViewUrl(idx, doc, data, source, hasTime);
  return (
    <>
      <nav>
        <Stack alignItems="center" wrap="wrap">
          <label htmlFor="case">Scenario</label>
          <Box width="320px" maxWidth="100%">
            <Combobox
              id="case"
              options={options}
              value={options[idx]}
              onChange={(option) => {
                if (option.value !== idx) {
                  select(option.value);
                }
              }}
            />
          </Box>
          <Button variant="secondary" onClick={() => select(idx)}>
            Reset example
          </Button>
        </Stack>
      </nav>
      {linkError && (
        <Text role="alert" color="warning">
          {linkError}
        </Text>
      )}
      <Box element="main" display="flex" flex={{ xs: '0 0 auto', lg: '1 0 0' }} minHeight={{ xs: 0, lg: '446px' }}>
        <SplitPane direction="row" label="Resize editor" fraction={0.41} minimum={320} secondaryMinimum={360}>
          <PanelSpecEditor idx={idx} drafts={drafts} onChange={setDoc} />
          <SplitPane direction="column" label="Resize preview" fraction={0.69} minimum={260} secondaryMinimum={170}>
            <PanelPreview scenario={cases[idx]} replaced={source !== 'Local fixture'} doc={doc} data={data} />
            <WorkspacePane>
              <PaneHeader title={recording ? 'Plugin functions' : 'Data frames'}>
                <Button id="raw" size="sm" variant="secondary" onClick={() => setEditing(true)}>
                  Edit or paste data
                </Button>
              </PaneHeader>
              <Box paddingX={1}>
                <Text variant="bodySmall" color="secondary">
                  {recording ? (
                    <>
                      Recorded {new Date(recording.date).toLocaleString()} at commit{' '}
                      <TextLink
                        external
                        inline
                        variant="bodySmall"
                        href={`https://github.com/grafana/dataviz/commit/${recording.commit}`}
                      >
                        {recording.commit.slice(0, 9)}
                      </TextLink>
                    </>
                  ) : (
                    `${rows.length} numeric fields · ${source}`
                  )}
                  {hasTime && ` / ${time(data.range.from)} – ${time(data.range.to)}`}
                </Text>
              </Box>
              <Inspector rows={rows} recording={recording} />
            </WorkspacePane>
          </SplitPane>
        </SplitPane>
      </Box>
      {editing && (
        <QuerySnapshotModal
          data={data}
          onApply={(data, source) => setSnapshot({ data, source })}
          onDismiss={() => setEditing(false)}
        />
      )}
    </>
  );
}

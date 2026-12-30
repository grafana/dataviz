import { Box, Text } from '@grafana/ui';

import type { Example as Scenario } from '../examples/catalog.ts';
import { usePreview } from '../hooks/usePreview.ts';
import type { Snapshot } from '../utils/snapshot.ts';
import { renderColor } from '../utils/timing.ts';
import { PanelDescriptionTooltip } from './PanelDescriptionTooltip.tsx';
import { PaneHeader, WorkspacePane } from './WorkspacePane.tsx';

export function PanelPreview({
  doc,
  data,
  scenario,
  replaced,
}: {
  doc: string;
  data: Snapshot;
  scenario: Scenario;
  replaced: boolean;
}) {
  const { chart, state, timing, problem, description } = usePreview(doc, data);
  const renderMs = timing?.ms;
  const message = problem || state?.error?.message;
  const warmup = timing?.warmupMs === undefined ? '' : ` (${timing.warmupMs.toFixed(1)} ms warm-up)`;
  const ready = timing ? `Rendered in ${timing.ms.toFixed(1)} ms${warmup}` : 'Rendering…';
  const labels = { ready, 'no-data': 'No data', error: 'Error' };
  let label = state ? labels[state.state] : 'Rendering…';
  if (problem) {
    label = state ? 'Last valid preview' : 'Cannot render';
  }
  const color = state?.state === 'ready' && renderMs !== undefined ? renderColor(renderMs) : 'secondary';
  return (
    <WorkspacePane>
      <PaneHeader
        title="Preview"
        info={<PanelDescriptionTooltip description={description} scenario={scenario} replaced={replaced} />}
      >
        <Text role="status" color={message ? 'error' : color} variant="bodySmall">
          {label}
        </Text>
      </PaneHeader>
      {message && (
        <Box padding={1} role="alert">
          <Text color="error">{message}</Text>
        </Box>
      )}
      <div className="panel-body" ref={chart} />
    </WorkspacePane>
  );
}

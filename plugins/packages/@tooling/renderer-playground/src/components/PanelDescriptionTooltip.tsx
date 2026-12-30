import { IconButton, Stack, TextLink, Tooltip } from '@grafana/ui';

import { panelDescription, type Example as Scenario } from '../examples/catalog.ts';

export function PanelDescriptionTooltip({
  description,
  scenario,
  replaced,
}: {
  description: unknown;
  scenario: Scenario;
  replaced: boolean;
}) {
  if (typeof description !== 'string' || !description.trim()) {
    return null;
  }
  if (replaced && description === panelDescription(scenario)) {
    return null;
  }
  const context = replaced ? undefined : scenario.context;
  return (
    <Tooltip
      interactive
      content={
        <Stack direction="column" gap={1}>
          <div style={{ whiteSpace: 'pre-wrap' }}>{description}</div>
          {context && (
            <div>
              {context.simulated ? 'Background' : 'Source'} ·{' '}
              <TextLink external inline variant="bodySmall" href={context.href}>
                {context.source}
              </TextLink>
            </div>
          )}
        </Stack>
      }
    >
      <IconButton name="info-circle" size="md" aria-label="Panel description" />
    </Tooltip>
  );
}

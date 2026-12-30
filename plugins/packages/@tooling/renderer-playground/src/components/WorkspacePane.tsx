import type { ReactNode } from 'react';

import { Box, Stack, Text } from '@grafana/ui';

export function WorkspacePane({ children }: { children: ReactNode }) {
  return (
    <Box
      element="section"
      display="flex"
      direction="column"
      minWidth={0}
      flex={1}
      minHeight={0}
      backgroundColor="primary"
      borderStyle="solid"
      borderColor="weak"
      borderRadius="default"
    >
      {children}
    </Box>
  );
}

export function PaneHeader({ title, info, children }: { title: string; info?: ReactNode; children: ReactNode }) {
  return (
    <Box padding={1}>
      <Stack alignItems="center" wrap="wrap" justifyContent="space-between">
        <Stack alignItems="center" gap={0.5}>
          <Text weight="medium">{title}</Text>
          {info}
        </Stack>
        {children}
      </Stack>
    </Box>
  );
}

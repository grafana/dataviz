import { useMemo, useRef, useState } from 'react';

import { getThemeById } from '@grafana/data';
import { Box, Button, GlobalStyles, Stack, Text, ThemeContext } from '@grafana/ui';
import { version } from '@grafana/viz-renderer/standalone';

import { cases } from '../examples/catalog.ts';
import type { View } from '../utils/links.ts';
import { ScenarioWorkspace } from './ScenarioWorkspace.tsx';
import { ThemeIcon } from './ThemeIcon.tsx';

export function Playground({ initial }: { initial: View }) {
  const [mode, setMode] = useState(new URL(location.href).searchParams.get('theme') === 'light' ? 'light' : 'dark');
  const nextMode = mode === 'dark' ? 'light' : 'dark';
  const [view, setView] = useState(initial);
  const [resetCount, setResetCount] = useState(0);
  const [drafts] = useState(
    () => new Map<number, string>(initial.doc === undefined ? [] : [[initial.idx, initial.doc]])
  );
  const theme = useMemo(() => {
    const base = getThemeById(`visual_refresh_${mode}`);
    return { ...base, flags: { ...base.flags, visualDesignRefresh: true } };
  }, [mode]);
  const lastSelect = useRef(0);
  const [loadError, setLoadError] = useState('');
  async function select(idx: number) {
    const id = ++lastSelect.current;
    let error = '';
    try {
      await cases[idx].load?.();
    } catch {
      error = `Could not load ${cases[idx].label}. Select it again to retry.`;
    }
    // A later selection replaces this one.
    if (id !== lastSelect.current) {
      return;
    }
    setLoadError(error);
    if (error) {
      return;
    }
    if (idx === view.idx) {
      drafts.delete(idx);
      history.replaceState(null, '', location.pathname + location.search);
      setResetCount((n) => n + 1);
    }
    setView({ idx });
  }
  return (
    <ThemeContext.Provider value={theme}>
      <GlobalStyles />
      <Box display="flex" direction="column" gap={2} padding={{ xs: 1, lg: 2 }} minHeight="100dvh">
        <header>
          <Stack justifyContent="space-between" alignItems="center" wrap="wrap">
            <Stack alignItems="center">
              <img src="./logo.svg" width="34" height="34" alt="" />
              <Text element="h1" variant="h4">
                Grafana VizKit playground
              </Text>
              <Text color="secondary" variant="bodySmall">
                v1 · Renderer {version}
                {process.env.NODE_ENV === 'production' && ' (main)'}
              </Text>
            </Stack>
            <Button
              variant="secondary"
              tooltip={`Switch to ${nextMode} theme`}
              onClick={() => setMode(nextMode)}
              icon={<ThemeIcon mode={nextMode} />}
            />
          </Stack>
        </header>
        {loadError && (
          <Text role="alert" color="warning">
            {loadError}
          </Text>
        )}
        <ScenarioWorkspace key={`${view.idx}-${resetCount}`} view={view} select={select} drafts={drafts} />
      </Box>
    </ThemeContext.Provider>
  );
}

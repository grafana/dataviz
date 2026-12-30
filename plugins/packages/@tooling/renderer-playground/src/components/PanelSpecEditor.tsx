import { useLayoutEffect, useRef, useState } from 'react';

import { Box, Button, Stack, Text, useTheme2 } from '@grafana/ui';

import { createEditor } from '../editor/createEditor.ts';
import { config } from '../examples/catalog.ts';
import { type Drafts, pretty } from '../utils/drafts.ts';
import { PaneHeader, WorkspacePane } from './WorkspacePane.tsx';

export function PanelSpecEditor({
  idx,
  drafts,
  onChange,
}: {
  idx: number;
  drafts: Drafts;
  onChange: (doc: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<ReturnType<typeof createEditor>>(null);
  const theme = useTheme2();
  const [cursor, setCursor] = useState('Ln 1 · Col 1');
  const [feedback, setFeedback] = useState('');
  useLayoutEffect(() => {
    const view = createEditor(
      container.current!,
      idx,
      drafts.get(idx) ?? pretty(config(idx)),
      (text) => {
        drafts.set(idx, text);
        onChange(text);
      },
      (position) => {
        setCursor(position);
        setFeedback('');
      }
    );
    editor.current = view;
    return () => {
      view.destroy();
    };
  }, [idx, drafts, onChange]);
  useLayoutEffect(() => editor.current!.setTheme(theme), [theme]);
  function format() {
    try {
      editor.current!.replace(pretty(JSON.parse(editor.current!.text())));
    } catch {
      setFeedback('Invalid JSON');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(editor.current!.text());
      setFeedback('Copied');
    } catch {
      setFeedback('Copy failed');
    }
  }
  return (
    <WorkspacePane>
      <PaneHeader title="Panel configuration">
        <Stack>
          <Button size="sm" variant="secondary" onClick={format}>
            Format
          </Button>
          <Button size="sm" variant="secondary" onClick={copy}>
            Copy
          </Button>
        </Stack>
      </PaneHeader>
      <div className="panel-body" ref={container} />
      <Box paddingX={1} paddingY={0.5}>
        <Stack alignItems="center" justifyContent="space-between" wrap="wrap" rowGap={0.5}>
          <Stack gap={1.5}>
            <Text variant="bodySmall" color="secondary">
              <kbd>Ctrl+Space</kbd> Suggest
            </Text>
            <Text variant="bodySmall" color="secondary">
              <kbd>Tab</kbd> Accept
            </Text>
          </Stack>
          <Text variant="bodySmall" color="secondary">
            {feedback || cursor}
          </Text>
        </Stack>
      </Box>
    </WorkspacePane>
  );
}

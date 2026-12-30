import { type ReactNode, useEffect, useState } from 'react';

import { useSplitter, useTheme2 } from '@grafana/ui';

interface Props {
  direction: 'row' | 'column';
  label: string;
  fraction: number;
  minimum: number;
  secondaryMinimum: number;
  children: [ReactNode, ReactNode];
}

function readSize(key: string, fallback: number) {
  try {
    const saved = Number(localStorage.getItem(key));
    if (saved > 0 && saved < 1) {
      return saved;
    }
  } catch {
    // Storage can be unavailable in embedded browsers.
  }
  return fallback;
}

export function SplitPane({ direction, label, fraction, minimum, secondaryMinimum, children }: Props) {
  const theme = useTheme2();
  const [desktop] = useState(() => matchMedia(`(min-width: ${theme.breakpoints.values.lg}px)`));
  const [enabled, setEnabled] = useState(desktop.matches);
  useEffect(() => {
    const update = () => setEnabled(desktop.matches);
    desktop.addEventListener('change', update);
    return () => desktop.removeEventListener('change', update);
  }, [desktop]);
  const key = `vizkit.playground.split.${direction}`;
  const [initialSize, setSize] = useState(() => readSize(key, fraction));
  const { containerProps, primaryProps, secondaryProps, splitterProps } = useSplitter({
    direction,
    initialSize,
    resetSize: fraction,
    onSizeChanged(size) {
      setSize(size);
      try {
        localStorage.setItem(key, String(size));
      } catch {
        // Resizing still works without persistence.
      }
    },
  });
  const handleProps = { ...splitterProps, 'aria-label': label };
  const row = direction === 'row';
  const handle = splitterProps.style[row ? 'width' : 'height'];
  const limit = `calc(100% - ${secondaryMinimum}px - ${handle})`;
  const primary = row ? { minWidth: minimum, maxWidth: limit } : { minHeight: minimum, maxHeight: limit };
  const secondary = row ? { minWidth: secondaryMinimum } : { minHeight: secondaryMinimum };
  // Keep the editor and renderer mounted across breakpoint changes.
  const stacked = row
    ? [{ flex: '0 0 58vh' }, { flex: '0 0 710px' }]
    : [
        { flex: fraction, minHeight: minimum },
        { flex: 1 - fraction, minHeight: secondaryMinimum },
      ];
  return (
    <div {...containerProps} style={enabled ? undefined : { flexDirection: 'column', gap: theme.spacing(2) }}>
      <div {...primaryProps} style={enabled ? { ...primaryProps.style, ...primary } : stacked[0]}>
        {children[0]}
      </div>
      <div {...handleProps} style={enabled ? splitterProps.style : { display: 'none' }} />
      <div {...secondaryProps} style={enabled ? { ...secondaryProps.style, ...secondary } : stacked[1]}>
        {children[1]}
      </div>
    </div>
  );
}

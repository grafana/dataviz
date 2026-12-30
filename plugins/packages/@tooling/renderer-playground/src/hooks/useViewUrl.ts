import { useEffect, useState } from 'react';

import { useTheme2 } from '@grafana/ui';

import { viewUrl } from '../utils/links.ts';
import type { Snapshot } from '../utils/snapshot.ts';

export function useViewUrl(idx: number, doc: string, data: Snapshot, source: string, hasTime: boolean) {
  const {
    colors: { mode },
  } = useTheme2();
  const [linkError, setLinkError] = useState('');
  useEffect(() => {
    let active = true;
    const state = {
      idx,
      doc,
      to: hasTime ? data.range.to : undefined,
      data: source === 'Local fixture' ? undefined : data,
    };
    viewUrl(new URL(location.href), state, mode)
      .then((url) => {
        if (!active) {
          return;
        }
        history.replaceState(null, '', url);
        setLinkError('');
      })
      .catch(() => {
        if (!active) {
          return;
        }
        history.replaceState(null, '', location.pathname + location.search);
        setLinkError('This view could not be saved in the URL. Try a smaller snapshot.');
      });
    return () => {
      active = false;
    };
  }, [idx, doc, source, data, hasTime, mode]);
  return linkError;
}

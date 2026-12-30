import React, { type ComponentType, useEffect, useState } from 'react';
import { type AdapterProps } from '../adapter';

/**
 * A panel whose module loads at its first draw, and stays loaded. After a failed load, the next draw loads again.
 * `Loading` shows while the module loads.
 * Suspense can hold its fallback for 300 ms even when all modules are bundled locally, so this does not use it.
 */
export const readyPanel = (
  load: () => Promise<ComponentType<AdapterProps>>,
  Loading?: ComponentType<{ width: number }>
) => {
  let Panel: ComponentType<AdapterProps> | undefined;
  let loading: Promise<void> | undefined;

  const ReadyPanel = (props: AdapterProps) => {
    const [loaded, setLoaded] = useState(Panel !== undefined);
    const [failure, setFailure] = useState<{ error: unknown }>();
    useEffect(() => {
      if (loaded) {
        return;
      }
      let active = true;
      loading ??= load().then(
        (component) => {
          Panel = component;
        },
        (error) => {
          loading = undefined;
          throw error;
        }
      );
      loading.then(
        () => active && setLoaded(true),
        (error) => active && setFailure({ error })
      );
      return () => {
        active = false;
      };
    }, [loaded]);
    if (failure) {
      throw failure.error;
    }
    if (loaded && Panel) {
      return <Panel {...props} />;
    }
    return Loading ? <Loading width={props.width} /> : null;
  };
  return ReadyPanel;
};

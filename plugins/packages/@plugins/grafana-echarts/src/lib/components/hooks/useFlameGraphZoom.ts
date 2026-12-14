import { type ECElementEvent } from 'echarts/core';
import { type EChartsType } from 'lib/echarts/echarts';
import { flameGraphFrameId } from 'lib/echarts/options/flameGraph';
import { useCallback, useEffect, useState } from 'react';

export function useFlameGraphZoom(chart: EChartsType | null) {
  const [viewRoot, setViewRoot] = useState<string>();

  useEffect(() => {
    if (!chart) {
      return;
    }
    const onClick = (params: ECElementEvent) => {
      const id = flameGraphFrameId(params);
      if (id !== undefined) {
        setViewRoot(id);
      }
    };
    chart.on('click', onClick);
    return () => {
      if (!chart.isDisposed()) {
        chart.off('click', onClick);
      }
    };
  }, [chart]);

  const resetZoom = useCallback(() => setViewRoot(undefined), []);
  return { viewRoot, resetZoom };
}

import type * as core from 'echarts/core';
import type { TreemapLayoutNode } from 'echarts/types/src/chart/treemap/treemapLayout';
import type { TreeNode } from 'echarts/types/src/data/Tree';
import type { EChartsExtension } from './initializeECharts';

/** A key that this extension adds to the treemap series option. ECharts has only an action for the view root. */
export interface TreemapViewRoot {
  /** The id of the node that the view of a new option starts at. */
  viewRootId?: string;
}

/** The view root of the treemap model has no public type. */
interface TreemapModel {
  option: TreemapViewRoot;
  getViewRoot(): TreemapLayoutNode;
  resetViewRoot(root: TreeNode): void;
}

function isTreemap(model: object): model is TreemapModel {
  return 'getViewRoot' in model && 'resetViewRoot' in model;
}

/**
 * Start a treemap at `viewRootId`, and draw a view root at each depth.
 *
 * ECharts goes from the top of the tree to the view root through `viewChildren`. It sets them only for the nodes that
 * it has laid out: not below `leafDepth`, and not for a tile smaller than `visibleMin`. It finds no way to another root,
 * and the chart is then empty.
 * https://echarts.apache.org/en/option.html#series-treemap.leafDepth
 * https://github.com/apache/echarts/blob/6.1.0/src/chart/treemap/treemapLayout.ts
 */
function install(runtime: Pick<typeof core, 'use'>): void {
  // A new option makes a new tree. After its first layout, the user changes the view root.
  const started = new WeakSet<TreeNode['hostTree']>();

  runtime.use(({ registerLayout, PRIORITY }) => {
    // ECharts runs the layout of the series at `PRIORITY.VISUAL.LAYOUT`.
    registerLayout(PRIORITY.VISUAL.LAYOUT - 1, {
      seriesType: 'treemap',
      reset: (model) => {
        if (!isTreemap(model)) {
          return;
        }
        const { viewRootId } = model.option;
        const { hostTree } = model.getViewRoot();
        if (viewRootId != null && !started.has(hostTree)) {
          model.resetViewRoot(hostTree.getNodeById(viewRootId));
        }
        started.add(hostTree);
        for (let node = model.getViewRoot(); node.parentNode; node = node.parentNode) {
          node.parentNode.viewChildren = [node];
        }
      },
    });
  });
}

export const registerTreemapViewRoot: EChartsExtension = {
  id: '@grafana/treemap-view-root',
  revision: 1,
  afterUse: install,
};

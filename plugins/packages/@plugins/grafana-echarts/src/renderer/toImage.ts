// Makes the PNG of `toImage` of the handle (`renderer.90` to `renderer.93`, `renderer.95`).
// The title, the legend and the notices are DOM nodes, and the chart is a canvas. The function puts a copy of them
// into an SVG `foreignObject`, and draws that SVG on a canvas. An SVG that is an image loads nothing from the
// network, and a `data:` image obeys the default CSP of MCP Apps (`renderer.6`, `renderer.7`).
// https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/foreignObject
// https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage
import { type GrafanaTheme2 } from '@grafana/data';
import { type ChartImage } from '@grafana/viz-contract/renderer-api';
import { IMAGE_SCALE, MAX_IMAGE_SIDE_PX } from './registry';

/** The attribute of the toolbar, which the image does not show (`renderer.91`). */
export const TOOLBAR_ATTRIBUTE = 'data-viz-toolbar';

/** The rules of the document, so the copy has the styles of the chart on screen. */
function documentCss(): string {
  return Array.from(document.styleSheets, (sheet) => {
    try {
      return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    } catch {
      // The rules of a style sheet of another origin are not readable.
      return '';
    }
  }).join('\n');
}

/**
 * The image of `view`, the root element of the Renderer, without its toolbar. `message` is the message of a refresh
 * that failed. The chart shows it in the toolbar, so the image shows it above the chart (`renderer.91`).
 */
export async function toImage(view: HTMLElement, theme: GrafanaTheme2, message?: string): Promise<ChartImage> {
  // `renderer.93`: the size on screen of the title and the chart, in CSS pixels.
  const width = view.clientWidth;
  const height = view.clientHeight - (view.querySelector<HTMLElement>(`[${TOOLBAR_ATTRIBUTE}]`)?.offsetHeight ?? 0);
  const scale = Math.min(IMAGE_SCALE, MAX_IMAGE_SIDE_PX / Math.max(width, height));

  const copy = view.cloneNode(true);
  if (!(copy instanceof HTMLElement)) {
    throw new Error('toImage: no copy of the chart');
  }
  copy.querySelector(`[${TOOLBAR_ATTRIBUTE}]`)?.remove();
  copy.style.height = `${height}px`;
  // A copy of a canvas is empty, so an image of the canvas replaces it.
  // shortcut: the chart is as sharp as its canvas on screen (the pixel ratio of the device), upgrade to the
  // `getDataURL` of ECharts with `pixelRatio` when a screen with a ratio below `imageScale` must give a sharp chart.
  const canvases = view.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((canvas, index) => {
    const img = document.createElement('img');
    img.src = canvases[index].toDataURL();
    img.style.cssText = canvas.style.cssText;
    canvas.replaceWith(img);
  });
  if (message) {
    const line = document.createElement('div');
    line.textContent = message;
    line.style.cssText = `position:absolute;top:0;left:0;right:0;text-align:center;color:${theme.colors.warning.text};background:${theme.colors.background.primary}`;
    copy.lastElementChild?.append(line);
  }
  const style = document.createElement('style');
  style.textContent = documentCss();
  copy.prepend(style);

  // `XMLSerializer` gives the XHTML that a `foreignObject` needs.
  // https://developer.mozilla.org/en-US/docs/Web/API/XMLSerializer
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(copy)}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const canvas = document.createElement('canvas');
  // `renderer.93`: not the pixel ratio of the device. With the largest scale that fits, a side can be a part of a
  // pixel shorter than `maxImageSidePx`.
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('toImage: no 2d context');
  }
  // `renderer.92`: not transparent, also where the copy draws nothing.
  context.fillStyle = theme.colors.background.primary;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  // `renderer.90`: base64 with no data URL prefix.
  return { data: canvas.toDataURL('image/png').split(',')[1], width: canvas.width, height: canvas.height };
}

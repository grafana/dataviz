// Makes the PNG of `toImage` of the handle (`renderer.90` to `renderer.93`, `renderer.95`).
// The title, the legend and the notices are DOM nodes, and the chart is a canvas. The function puts a copy of them
// into an SVG `foreignObject`, and draws that SVG on a canvas. An SVG that is an image loads nothing from the
// network, and a `data:` image obeys the default CSP of MCP Apps (`renderer.6`, `renderer.7`).
// https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/foreignObject
// https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/drawImage
import { type GrafanaTheme2 } from '@grafana/data';
import { type ChartImage } from '@grafana/viz-contract/renderer-api';
import { getInstanceByDom } from 'lib/echarts/echarts';
import { IMAGE_SCALE, MAX_IMAGE_SIDE_PX } from './registry';

/** The attribute of the toolbar, which the image does not show (`renderer.91`). */
export const TOOLBAR_ATTRIBUTE = 'data-viz-toolbar';

/** The characters that XML 1.0 does not allow. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are what the expression removes.
const XML_ILLEGAL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;

/**
 * One half of a surrogate pair without the other half, for example in a series name that a data source cut in the
 * middle of an emoji. `encodeURIComponent` throws a `URIError` for it.
 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/encodeURIComponent
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Makes text that an SVG image can contain: removes the characters that XML 1.0 does not allow, and replaces each
 * lone surrogate with U+FFFD, as `String.prototype.toWellFormed` does.
 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/toWellFormed
 */
export function toXmlText(text: string): string {
  return text.replace(XML_ILLEGAL, '').replace(LONE_SURROGATE, '\uFFFD');
}

/** https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-width */
const NO_SCROLLBARS = '\n* { scrollbar-width: none !important; }';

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
 * The box that a sticky element stays in: its nearest ancestor with an `overflow` that can scroll. If no box in
 * `view` can scroll, it is `view`.
 * https://developer.mozilla.org/en-US/docs/Web/CSS/position#sticky
 */
function scrollBox(element: Element, view: Element): Element {
  const box = element.parentElement ?? view;
  return box === view || /auto|hidden|scroll/.test(getComputedStyle(box).overflow) ? box : scrollBox(box, view);
}

/**
 * The image of `view`, the root element of the Renderer, without its toolbar. `message` is the message of a refresh
 * that failed. The chart shows it in the toolbar, so the image shows it above the chart (`renderer.91`).
 */
export async function toImage(view: HTMLElement, theme: GrafanaTheme2, message?: string): Promise<ChartImage> {
  // `renderer.93`: the size on screen of the title and the chart, in CSS pixels.
  const width = view.clientWidth;
  const height = view.clientHeight - (view.querySelector<HTMLElement>(`[${TOOLBAR_ATTRIBUTE}]`)?.offsetHeight ?? 0);
  // `renderer.90`: an element with no size has no PNG.
  if (width <= 0 || height <= 0) {
    throw new Error('toImage: the chart has no size');
  }
  const scale = Math.min(IMAGE_SCALE, MAX_IMAGE_SIDE_PX / Math.max(width, height));

  const copy = view.cloneNode(true);
  if (!(copy instanceof HTMLElement)) {
    throw new Error('toImage: no copy of the chart');
  }
  // A scrollbar in an image can have a width that it does not have on screen, and then the text wraps at another
  // place. Thus the copy has no scrollbars (`NO_SCROLLBARS`), and gets the space that a scrollbar has on screen.
  const originals = view.querySelectorAll('*');
  copy.querySelectorAll('*').forEach((element, index) => {
    const original = originals[index];
    if (!(original instanceof HTMLElement && element instanceof HTMLElement) || original.clientWidth === 0) {
      return;
    }
    const { borderLeftWidth, borderRightWidth, left, paddingRight, position, top } = getComputedStyle(original);
    const scrollbar =
      original.offsetWidth - original.clientWidth - parseFloat(borderLeftWidth) - parseFloat(borderRightWidth);
    if (scrollbar > 0) {
      element.style.paddingRight = `${parseFloat(paddingRight) + scrollbar}px`;
    }
    // A copy has no scroll position. The content of a box that the user scrolled, for example a legend, moves by the
    // scroll, so the image shows the part that the user sees.
    // https://developer.mozilla.org/en-US/docs/Web/CSS/translate
    if (original.scrollTop !== 0 || original.scrollLeft !== 0) {
      for (const child of element.children) {
        if (child instanceof HTMLElement) {
          child.style.translate = `${-original.scrollLeft}px ${-original.scrollTop}px`;
        }
      }
    }
    // The browser also uses the scroll to place a sticky element, for example the header of a table legend. Thus `top`
    // and `left` get the scroll, and the header is where the user sees it, also when the end of the table moves it up.
    if (position === 'sticky') {
      const { scrollLeft, scrollTop } = scrollBox(original, view);
      element.style.top = top === 'auto' ? top : `calc(${top} + ${scrollTop}px)`;
      element.style.left = left === 'auto' ? left : `calc(${left} + ${scrollLeft}px)`;
    }
  });
  // A copy of a canvas is empty, so an image of the canvas replaces it. ECharts draws its chart again at `scale`,
  // so the chart is sharp on a screen with a lower pixel ratio. That image has all the canvas layers of the chart,
  // so only the first canvas of a chart gets it. A second copy on top makes each transparent color stronger.
  // https://echarts.apache.org/en/api.html#echartsInstance.getDataURL
  const canvases = view.querySelectorAll('canvas');
  const drawn = new Set<HTMLElement>();
  copy.querySelectorAll('canvas').forEach((canvas, index) => {
    const host = canvases[index].closest<HTMLElement>('[_echarts_instance_]');
    if (host && drawn.has(host)) {
      canvas.remove();
      return;
    }
    const chart = host ? getInstanceByDom(host) : undefined;
    if (host && chart) {
      drawn.add(host);
    }
    const img = document.createElement('img');
    img.src = chart ? chart.getDataURL({ type: 'png', pixelRatio: scale }) : canvases[index].toDataURL();
    img.style.cssText = canvas.style.cssText;
    canvas.replaceWith(img);
  });
  // After the canvas loop, so a canvas of the App in the toolbar does not shift the pairs.
  copy.querySelector(`[${TOOLBAR_ATTRIBUTE}]`)?.remove();
  copy.style.height = `${height}px`;
  if (message) {
    const line = document.createElement('div');
    line.textContent = message;
    line.style.cssText = `position:absolute;top:0;left:0;right:0;text-align:center;color:${theme.colors.warning.text};background:${theme.colors.background.primary}`;
    copy.lastElementChild?.append(line);
  }
  const style = document.createElement('style');
  style.textContent = documentCss() + NO_SCROLLBARS;
  copy.prepend(style);
  // The rules of the document for `html` and `body` apply only to elements with these names, so the copy goes into
  // an empty copy of each. They get no space of their own.
  const body = document.body.cloneNode(false);
  const html = document.documentElement.cloneNode(false);
  body.appendChild(copy);
  html.appendChild(body);
  for (const wrapper of [html, body]) {
    if (wrapper instanceof HTMLElement) {
      wrapper.style.cssText += ';display:block;margin:0;padding:0;border:0;width:auto;height:auto;overflow:visible';
    }
  }
  // The root of the image is the `svg` element, so a `rem` length reads its font size.
  const rootFontSize = getComputedStyle(document.documentElement).fontSize;

  // `XMLSerializer` gives the XHTML that a `foreignObject` needs. It keeps the control characters that XML does not
  // allow, for example in a label of a data source, and the image does not decode with one. It also keeps lone
  // surrogates, and `encodeURIComponent` throws for one.
  // https://developer.mozilla.org/en-US/docs/Web/API/XMLSerializer https://www.w3.org/TR/xml/#charsets
  const xhtml = toXmlText(new XMLSerializer().serializeToString(html));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="font-size:${rootFontSize}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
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

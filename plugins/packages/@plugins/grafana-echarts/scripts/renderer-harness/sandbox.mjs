/**
 * The CSP that a Host MUST use when the resource declares no `ui.csp` ("Restrictive Default"), plus the directives
 * that the Sandbox adds (`object-src`, `frame-src`, `base-uri`).
 * https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx
 */
export const MCP_APPS_DEFAULT_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self' data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

/** The probes run first: CSP violations, errors, and a `localStorage` read (`renderer.8`). */
export const PROBES = `
const post = (message) => parent.postMessage(message, '*');
addEventListener('securitypolicyviolation', (e) =>
  post({ type: 'csp', directive: e.effectiveDirective, blocked: e.blockedURI, sample: e.sample }));
addEventListener('error', (e) => post({ type: 'error', message: String(e.message) }));
addEventListener('unhandledrejection', (e) => post({ type: 'error', message: String(e.reason) }));
try { localStorage.getItem('probe'); post({ type: 'storage', readable: true }); }
catch (e) { post({ type: 'storage', readable: false, name: e.name }); }
`;

/**
 * Code in a `<script>` element: a `</script` in it would end the element. The escapes are legal in a JS string and in
 * a regular expression with no `u` or `v` flag, which is where the App bundle has them. With `u` or `v`, `\/` is legal
 * but `\!` is not: `/<\!--/u` throws "Invalid escape". If the bundle gets one, the App script does not parse, and the
 * `error` probe (which runs first, in its own script) reports the `SyntaxError`, so the sandbox tests fail.
 */
const scriptText = (text) => text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/** JSON in a `<script>` element. `<` replaces each `<`, because `\!` is not a JSON escape. */
const scriptJson = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/** Build the inner document used by the preview and sandbox tests. */
export function sandboxDocument(spec, bundle, { size = { width: 640, height: 400 }, ...options } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${MCP_APPS_DEFAULT_CSP}">
<style>html,body{margin:0}#root{width:${size.width}px;height:${size.height}px}</style></head>
<body><div id="root"></div>
<script>${scriptText(PROBES)}</script>
<script type="application/json" id="viz-spec">${scriptJson(spec)}</script>
<script type="application/json" id="harness-options">${scriptJson(options)}</script>
<script>${scriptText(bundle)}</script></body></html>`;
}

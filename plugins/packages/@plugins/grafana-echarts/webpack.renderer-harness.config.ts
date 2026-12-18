// Webpack config of the test App of the Renderer sandbox test (`scripts/renderer-harness/app.mjs`). Not shipped.
// It stands in for the App build of mcp-grafana, which uses Vite and `vite-plugin-singlefile`, not webpack, and does not
// bundle the Renderer yet. It bundles the contract peers with the built Renderer, as `delivery.1` says. The minified
// output of the real App build can differ: escaping, CSS injection, and the `eval` check of `@grafana/data`.
import fs from 'fs';
import path from 'path';
import webpack, { type Configuration } from 'webpack';

/**
 * The folder of the `react-inlinesvg` that `@grafana/ui` imports. pnpm puts the dependencies of `@grafana/ui` in the
 * `node_modules` folder above its real folder.
 */
const uiInlineSvgDir = () =>
  path.join(fs.realpathSync(path.dirname(require.resolve('@grafana/ui/package.json'))), '..', '..', 'react-inlinesvg');

const config = (): Configuration => ({
  mode: 'production',
  // `table`: the test App of the TableNG sandbox check, with no Renderer.
  entry: {
    app: path.resolve(process.cwd(), 'scripts/renderer-harness/app.mjs'),
    table: path.resolve(process.cwd(), 'scripts/renderer-harness/table.mjs'),
  },
  target: 'web',
  plugins: [
    // The Renderer and its App have no `@grafana/runtime` module. The build fails if a test App or a peer
    // imports it, for example a new version of TableNG. https://webpack.js.org/plugins/normal-module-replacement-plugin/
    new webpack.NormalModuleReplacementPlugin(/^@grafana\/runtime(\/|$)/, (resource) => {
      throw new Error(`${resource.context} imports ${resource.request}`);
    }),
    new webpack.NormalModuleReplacementPlugin(/^\.\/fonts\.mjs$/, (resource) => {
      if (resource.context.endsWith('themes/GlobalStyles')) {
        resource.request = path.resolve(process.cwd(), 'scripts/renderer-harness/fonts.mjs');
      }
    }),
    // TableNG imports the cell inspector, which imports the Monaco code editor: 3.5 MB in a one-file App, and it does
    // not work in the sandbox. https://github.com/grafana/dataviz/issues/831
    new webpack.NormalModuleReplacementPlugin(/\/Monaco\/CodeEditor\.mjs$/, (resource) => {
      resource.request = path.resolve(process.cwd(), 'scripts/renderer-harness/codeEditor.mjs');
    }),
    // The build fails if a chunk has a Monaco module. A minified bundle keeps no module path, so a test cannot find one
    // in its text. `modules` of a concatenated module has the modules that webpack merged into it.
    // https://webpack.js.org/api/compilation-hooks/#afterseal
    (compiler) =>
      compiler.hooks.thisCompilation.tap('NoMonaco', (compilation) =>
        compilation.hooks.afterSeal.tap('NoMonaco', () => {
          for (const chunk of compilation.chunks) {
            const monaco = [...compilation.chunkGraph.getChunkModulesIterable(chunk)]
              .flatMap((module) => (module as { modules?: webpack.Module[] }).modules ?? [module])
              .map((module) => module.nameForCondition() ?? '')
              .filter((file) => /[\\/]node_modules[\\/]@?monaco-editor[\\/]/.test(file));
            if (monaco.length > 0) {
              compilation.errors.push(
                new webpack.WebpackError(`${chunk.name} has ${monaco.length} Monaco modules. The first: ${monaco[0]}`)
              );
            }
          }
        })
      ),
  ],
  module: {
    rules: [
      // `@grafana/ui` imports CSS. `style-loader` adds it as `<style>`, which `style-src 'unsafe-inline'` allows.
      { test: /\.css$/, use: ['style-loader', 'css-loader'] },
      // The `.mjs` files of TableNG in `@grafana/ui` import `ol/format/WKT` and `prismjs/components/prism-json` with no
      // file extension. https://webpack.js.org/configuration/module/#resolvefullyspecified
      { test: /\.mjs$/, resolve: { fullySpecified: false } },
      // `@grafana/table` is a workspace package that exports its TypeScript source.
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: { loader: 'swc-loader', options: { jsc: { parser: { syntax: 'typescript' } } } },
      },
    ],
  },
  output: {
    path: path.resolve(process.cwd(), 'dist-renderer-harness'),
    filename: '[name].js',
    publicPath: '',
    asyncChunks: false,
    clean: true,
  },
  optimization: { splitChunks: false },
  performance: { hints: false },
  resolve: {
    extensions: ['.js', '.mjs', '.ts'],
    // The App fills the icon cache of the `react-inlinesvg` that its `@grafana/ui` imports (`renderer.15`). This
    // package has no dependency on it. The alias pins that copy for `react-inlinesvg` only, so the harness cannot fill
    // the cache of a second copy. A folder alias reads `module` of its package.json, the file that `exports` gives to
    // the `import` of `@grafana/ui`. https://webpack.js.org/configuration/resolve/#resolvealias
    alias: { 'react-inlinesvg$': uiInlineSvgDir() },
  },
});

export default config;

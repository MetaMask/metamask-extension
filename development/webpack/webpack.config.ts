/**
 * @file The main webpack configuration file for the browser extension.
 */

import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { argv, exit } from 'node:process';
import webpackApi from 'webpack';
import type {
  Chunk,
  Configuration,
  WebpackPluginInstance,
  MemoryCacheOptions,
  FileCacheOptions,
} from 'webpack';
import CopyPlugin from 'copy-webpack-plugin';
import HtmlBundlerPlugin from 'html-bundler-webpack-plugin';
import postcss, { type AcceptedPlugin } from 'postcss';
import rtlCss from 'postcss-rtlcss';
import autoprefixer from 'autoprefixer';
import * as sassEmbedded from 'sass-embedded';
import tailwindcss from 'tailwindcss';
import {
  projectRoot,
  resolvePackage,
  webpackFile,
} from '../lib/build-paths.ts';
import { discardFontFace } from '../postcss-plugins/discard-font-face.js';
import { loadBuildTypesConfig } from '../lib/build-type.ts';
import {
  getMinimizers,
  JAVASCRIPT_FILE_RE,
  NODE_MODULES_RE,
  TYPESCRIPT_FILE_RE,
  UI_COMPONENT_RE,
  SNOW_MODULE_RE,
  TREZOR_MODULE_RE,
  UI_DIR_PREFIXES,
} from './utils/helpers.ts';
import { transformManifest } from './utils/plugins/ManifestPlugin/helpers.ts';
import { parseArgv, getDryRunMessage } from './utils/cli.ts';
import { getSwcLoader } from './utils/loaders/getSwcLoader.ts';
import { getVariables } from './utils/config.ts';
import { getReactCompilerLoader } from './utils/loaders/reactCompilerLoader.ts';
import { getThreadLoader } from './utils/loaders/threadLoader.ts';
import { ManifestPlugin } from './utils/plugins/ManifestPlugin/index.ts';
import { getLatestCommit } from './utils/git.ts';
import { MODES } from './utils/constants.ts';
import {
  getDevServerOptions,
  injectEntryScripts,
} from './utils/dev-server/index.ts';
import { BACKGROUND_CLIENT_ENTRY_NAME } from './utils/dev-server/protocol.ts';
import { BUNDLE_SIZE_SUMMARY_FILE } from './utils/plugins/ManifestPlugin/stats.ts';
import { getDefaultZipMtime } from './utils/plugins/ManifestPlugin/zip-mtime.ts';

const { HotModuleReplacementPlugin, ProvidePlugin, ProgressPlugin } =
  webpackApi;

const buildTypes = loadBuildTypesConfig();
const { args, cacheKey, features } = parseArgv(argv.slice(2), buildTypes);
if (args.dryRun) {
  console.error(getDryRunMessage(args, features));
  exit(0);
}

const context = join(projectRoot, 'app');
const nodeModules = join(projectRoot, 'node_modules');
const root = join(context, '..');
const isDevelopment = args.mode === MODES.DEVELOPMENT;
const isDevelopmentWatchMode = isDevelopment && args.watch;
const MANIFEST_VERSION = args.manifestVersion;
const browsersListPath = join(root, '.browserslistrc');
// read .browserslist now to stop it from searching for the file over and over
const browsersListQuery = readFileSync(browsersListPath, 'utf8');
const { variables, safeVariables, version, buildEnvVarDeclarations } =
  getVariables(args, buildTypes);
const webAccessibleResources =
  args.devtool === 'source-map'
    ? ['scripts/inpage.js.map', 'scripts/contentscript.js.map']
    : [];

// Keep widget.css outside HtmlBundler. Its CSS @import is not resolved
// correctly there, which leaves design-token variables undefined in dist
// builds. This transform preserves the previous working bundle behavior.
async function buildCashtagWidgetCss(content: Buffer | string, from: string) {
  const tokens = readFileSync(
    join(nodeModules, '@metamask/design-tokens/dist/styles.css'),
    'utf8',
  );
  const source = content
    .toString()
    .replace(
      /@import\s+['"]@metamask\/design-tokens\/styles\.css['"];?\s*/u,
      '',
    );
  const cssPlugins: AcceptedPlugin[] = [
    tailwindcss() as unknown as AcceptedPlugin,
    autoprefixer({
      overrideBrowserslist: browsersListQuery,
    }) as unknown as AcceptedPlugin,
  ];
  const result = await postcss(cssPlugins).process(source, { from });
  return `${tokens}\n${result.css}`;
}

// #region cache
// Invalidates the build cache when the listed files change.
// `webpackFile` tracks this config in both the native and compiled trees
// as `buildDependencies`.
// Modules loaded with `await import()` are not recorded as
// `require` children, so `getPlugins` appends the optional
// plugins it loads to keep their own dependencies tracked.
const cacheBuildDependencies: string[] = args.cache
  ? [
      webpackFile('webpack.config'),
      ...[join(root, '.metamaskprodrc'), join(root, '.metamaskrc')].filter(
        existsSync,
      ),
      join(root, 'builds.yml'),
      browsersListPath,
    ]
  : [];
/**
 * Tracks a lazily imported module as a cache build dependency, as a `require`
 * of the same module would have done.
 *
 * @param id - The module specifier passed to `import()`.
 */
function trackBuildDependency(id: string) {
  if (!args.cache) {
    return;
  }
  const path = resolvePackage(id);
  if (!cacheBuildDependencies.includes(path)) {
    cacheBuildDependencies.push(path);
  }
}
const cache = args.cache
  ? ({
      type: 'filesystem',
      name: `MetaMask—${args.mode}`,
      version: cacheKey,
      idleTimeout: 0,
      idleTimeoutForInitialStore: 0,
      idleTimeoutAfterLargeChanges: 0,
      // small performance gain by increase memory generations
      maxMemoryGenerations: Infinity,
      // Disable allowCollectingMemory because it can slow the build by 10%!
      allowCollectingMemory: false,
      buildDependencies: {
        defaultConfig: [webpackFile('webpack.config')],
        config: cacheBuildDependencies,
      },
    } as const satisfies FileCacheOptions)
  : ({ type: 'memory' } as const satisfies MemoryCacheOptions);
// #endregion cache

// #region plugins
const commitHash = isDevelopment ? getLatestCommit().hash() : null;

const manifestPlugin = new ManifestPlugin({
  html: [
    { directory: join('html', 'ui'), category: 'ui' },
    { directory: join('html', 'background'), category: 'background' },
    { directory: join('html', 'other'), category: 'other' },
  ],
  web_accessible_resources: webAccessibleResources,
  manifest_version: MANIFEST_VERSION,
  description: commitHash
    ? `${args.type} build for ${args.mode} from git id: ${commitHash.substring(0, 8)}`
    : null,
  version: version.version,
  versionName: version.versionName,
  browsers: args.browser,
  transform: transformManifest(
    args,
    isDevelopment,
    variables.get('MANIFEST_OVERRIDES') as string | undefined,
  ),
  zip: args.zip,
  ...(args.zip
    ? {
        zipOptions: {
          outFilePath: `../builds/metamask-[browser]-${version.versionName}.zip`, // relative to output.path
          mtime: getDefaultZipMtime(),
          excludeExtensions: ['.map'],
          // `level: 9` is the highest; it may increase build time by ~5% over level 1
          level: 9,
        },
      }
    : {}),
  buildType: args.type,
  // We want to set a build ID for test builds to make it easier for tooling to
  // know if the build contents have changed. Can be useful during testing or
  // development.
  setBuildId: args.test,
  stats: args.stats
    ? {
        outFile: BUNDLE_SIZE_SUMMARY_FILE,
        debug: true,
      }
    : false,
});

const basePlugins: WebpackPluginInstance[] = [
  manifestPlugin,
  // HtmlBundlerPlugin treats HTML files as entry points
  new HtmlBundlerPlugin({
    preprocessorOptions: { useWith: false },
    minify: args.minify,
    test: /\.html$/u, // default is eta/html, we only want html
    data: { isTest: args.test },
    // In watch mode, inject the dev-only background client into the relevant HTML page.
    beforeEmit: (content, entry, compilation) => {
      if (!args.watch) {
        return content;
      }
      // The MV2 (Firefox) background page gets the background client,
      // which triggers `chrome.runtime.reload()` only when a background or
      // content-script bundle changes. (On MV3 the client is bundled into the
      // service worker instead, since it loads a single JS file.)
      if (MANIFEST_VERSION === 2 && entry.name === 'background') {
        return injectEntryScripts(
          content,
          compilation,
          BACKGROUND_CLIENT_ENTRY_NAME,
        );
      }
      return content;
    },
    preload: [
      {
        attributes: { as: 'font', crossorigin: true },
        // preload our own fonts, as other fonts use fallback formats we don't
        // want to preload
        test: /fonts\/\.(?:woff2)$/u,
      },
    ],
  }),
  // use ProvidePlugin to polyfill *global* node variables
  new ProvidePlugin({
    // Make a global `Buffer` variable that points to the `buffer` package.
    Buffer: ['buffer', 'Buffer'],
    // Make a global `process` variable that points to the `process` package.
    process: 'process/browser.js',
    // polyfill usages of `setImmediate`, ideally this would be automatically
    // handled by `swcLoader`'s `env.usage = 'entry'` option, but that setting
    // results in a compilation error: `Module parse failed: 'import' and
    // 'export' may appear only with 'sourceType: module' (2:0)`. I spent a few
    // hours trying to figure it out but couldn't. So, this is the workaround.
    // Note: we should probably remove usages of `setImmediate` from our
    // codebase so we don't have to polyfill it.
    setImmediate: 'core-js-pure/actual/set-immediate.js',
  }),
  new CopyPlugin({
    patterns: [
      {
        from: join(context, '_locales'),
        to: '_locales',
        transform: (content, absoluteFrom) => {
          if (basename(absoluteFrom) !== 'messages.json') {
            return content;
          }

          const messages = JSON.parse(content.toString('utf8')) as Record<
            string,
            { description?: string }
          >;
          for (const entry of Object.values(messages)) {
            delete entry.description;
          }
          return `${JSON.stringify(messages, null, 2)}\n`;
        },
      },
      // misc images
      // TODO: fix overlap between this folder and automatically bundled assets
      { from: join(context, 'images'), to: 'images' },
      // TODO: find alternative way to handle cashtag widget styles
      {
        from: join(context, 'scripts/cashtag/widget/widget.css'),
        to: 'scripts/cashtag/widget/widget.css',
        transform: async (content, absoluteFrom) =>
          buildCashtagWidgetCss(content, absoluteFrom),
      },
      // TODO: automatically bundle build-type specific images
      ...(args.type === 'flask'
        ? [
            {
              from: join(context, 'build-types', 'flask', 'images'),
              to: 'images',
              force: true,
            },
          ]
        : []),
      ...(args.type === 'beta'
        ? [
            {
              from: join(context, 'build-types', 'beta', 'images'),
              to: 'images',
              force: true,
            },
          ]
        : []),
      // snaps MV3 needs the offscreen document
      ...(MANIFEST_VERSION === 3
        ? [
            {
              from: join(
                nodeModules,
                '@metamask/snaps-execution-environments',
                'dist/webpack/iframe/index.html',
              ),
              to: 'snaps/index.html',
            },
            {
              from: join(
                nodeModules,
                '@metamask/snaps-execution-environments',
                'dist/webpack/iframe/bundle.js',
              ),
              to: 'snaps/bundle.js',
            },
          ]
        : []),
    ],
  }),
];
// TODO: Replace this wrapper with top-level await once the tooling runs
// as ESM under LavaMoat.
/** Loads optional plugins in configuration order. */
async function getPlugins() {
  const plugins = [...basePlugins];
  // MV2 requires self-injection
  if (MANIFEST_VERSION === 2) {
    const { SelfInjectPlugin } =
      await import('./utils/plugins/SelfInjectPlugin/index.ts');
    trackBuildDependency(webpackFile('utils/plugins/SelfInjectPlugin/index'));
    plugins.push(new SelfInjectPlugin({ test: /^scripts\/inpage\.js$/u }));
  }
  if (args.lavamoat) {
    const { lavamoatPlugin, lavamoatUnsafeLayerPlugin } =
      await import('./utils/plugins/LavamoatPlugin/index.ts');
    trackBuildDependency(webpackFile('utils/plugins/LavamoatPlugin/index'));
    plugins.push(
      lavamoatPlugin(args, manifestPlugin),
      lavamoatUnsafeLayerPlugin,
    );
  }
  if (args.progress) {
    plugins.push(new ProgressPlugin());
  }
  if (args.reactCompilerVerbose) {
    const { ReactCompilerPlugin } =
      await import('./utils/plugins/ReactCompilerPlugin/index.ts');
    trackBuildDependency(
      webpackFile('utils/plugins/ReactCompilerPlugin/index'),
    );
    plugins.push(new ReactCompilerPlugin());
  }

  if (isDevelopmentWatchMode) {
    const { default: ReactRefreshWebpackPlugin } =
      await import('@pmmmwh/react-refresh-webpack-plugin');
    plugins.push(
      new HotModuleReplacementPlugin(),
      new ReactRefreshWebpackPlugin({
        include: UI_DIR_PREFIXES,
        overlay: false,
        runtimeEntry: false,
      }),
    );
  }

  if (args.bundleAnalyzer) {
    const { default: analyzer } = await import('webpack-bundle-analyzer');
    const { BundleAnalyzerPlugin } = analyzer;
    plugins.push(
      new BundleAnalyzerPlugin({ analyzerMode: 'static', openAnalyzer: false }),
    );
  }
  return plugins;
}

// #endregion plugins

const swcConfig = { browsersListQuery, isDevelopment, refresh: false };
// SWC enables TSX from the filename. Default to plain TypeScript for .mts.
const tsLoader = getSwcLoader('typescript', false, safeVariables, swcConfig);
const jsxLoader = getSwcLoader('ecmascript', true, safeVariables, swcConfig);

const swcReactRefreshConfig = { ...swcConfig, refresh: true };
const reactRefreshTsLoader = getSwcLoader(
  'typescript',
  false,
  safeVariables,
  swcReactRefreshConfig,
);
const reactRefreshJsxLoader = getSwcLoader(
  'ecmascript',
  true,
  safeVariables,
  swcReactRefreshConfig,
);

// Inline public flags in .js/.mjs dependencies: IN_TEST controls E2E polling,
// NODE_ENV removes runtime reads before policy generation, and DEBUG sets the
// `debug` namespaces. DEBUG is only defined in dev and test builds.
const npmEnvs = {
  // TODO: Remove vendor IN_TEST inlining once the Core changes are released and
  // adopted in Extension (explicit test polling and gas-estimation mocks):
  // https://github.com/MetaMask/core/pull/10831
  // https://github.com/MetaMask/metamask-extension/pull/47090
  IN_TEST: safeVariables.IN_TEST,
  NODE_ENV: safeVariables.NODE_ENV,
  // DEBUG is undefined in production builds, and SWC rejects undefined values.
  ...(safeVariables.DEBUG === undefined ? {} : { DEBUG: safeVariables.DEBUG }),
};
const npmLoader = getSwcLoader('ecmascript', false, npmEnvs, swcConfig);
const cjsLoader = getSwcLoader('ecmascript', false, {}, swcConfig, 'commonjs');

const isChunkableInitial = (chunk: Chunk) =>
  manifestPlugin.canBeChunked(chunk) && chunk.canBeInitial();
const isChunkableAsync = (chunk: Chunk) =>
  manifestPlugin.canBeChunked(chunk) && !chunk.canBeInitial();
const vendorNames = new Map<string, string>();

const threadLoader = getThreadLoader(args);
const reactCompiler = getReactCompilerLoader({
  target: '18',
  verbose: args.reactCompilerVerbose,
  debug: args.reactCompilerDebug,
});

const config = {
  // All entries are added dynamically by ManifestPlugin
  // an empty entry object prevents webpack's default entry.
  entry: {},
  cache,
  context,
  mode: args.mode,
  stats: 'none',
  name: `MetaMask – ${args.mode}`,
  // use the `.browserlistrc` file directly to avoid browserslist searching
  target: `browserslist:${browsersListPath}:defaults`,
  // TODO: look into using SourceMapDevToolPlugin and its exclude option to speed up the build
  // TODO: put source maps in an upper level directory (like the gulp build does now)
  // see: https://webpack.js.org/plugins/source-map-dev-tool-plugin/#host-source-maps-externally
  devtool: args.devtool === 'none' ? false : args.devtool,
  output: {
    wasmLoading: 'fetch',
    // At some point we added the contenthash to filenames. People do this for cache
    // busting in production, but as an extension, that is not relevant for us.
    // Primarily, we are concerned here with making builds go faster, and it's not
    // clear how including the contenthash furthers that goal.
    // Eventually, we discovered that including the contenthash in the filenames
    // breaks watched builds, because the filenames used by the background service
    // worker for importScripts() somehow become out of sync with the files on
    // disk on rebuilds.
    // Although we aren't certain why we enabled content hashes in the first place,
    // for now we only disable them in watched builds, and leave resolution of what
    // to do for production builds to the future.
    filename: args.watch ? '[name].js' : '[name].[contenthash].js',
    path: join(context, '..', 'dist'),
    // Clean the output directory before emit, so that only the latest build
    // files remain. Nearly 0 performance penalty for this clean up step.
    clean: true,
    // relative to HTML page. This value is essentially prepended to asset URLs
    // in the output HTML, i.e., `<script src="<publicPath><resourcePath>">`.
    publicPath: '',
    // disabling pathinfo makes reading the bundle harder, but reduces build
    // time by 500ms+
    pathinfo: false,
  },
  resolve: {
    // Disable symlinks for performance; saves about .5 seconds off full build
    symlinks: false,
    // Extensions added to the request when trying to find the file. The most
    // common extensions should be first to improve resolution performance.
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
    // Keep optional developer-tool grants in generated policies for builds that
    // enable them; normal builds exclude the installed packages by alias.
    alias: {
      // #region conditionally remove developer tooling
      // remove remote-redux-devtools unless METAMASK_REACT_REDUX_DEVTOOLS is enabled
      'remote-redux-devtools':
        args.generatePolicy || variables.get('METAMASK_REACT_REDUX_DEVTOOLS')
          ? resolvePackage('remote-redux-devtools')
          : false,
      // #endregion conditionally remove developer tooling
    },
    // use `fallback` to redirect module requests when normal resolving fails,
    // good for polyfill-ing built-in node modules that aren't available in
    // the browser. The browser will first attempt to load these modules, if
    // it fails it will load the fallback.
    fallback: {
      // #region node polyfills
      crypto: resolvePackage('crypto-browserify'),
      fs: false,
      http: resolvePackage('stream-http'),
      https: resolvePackage('https-browserify'),
      path: resolvePackage('path-browserify'),
      stream: resolvePackage('stream-browserify'),
      vm: false,
      zlib: false,
      // #endregion node polyfills
    },
  },
  // note: loaders in a `use` array are applied in *reverse* order, i.e., bottom
  // to top, (or right to left depending on the current formatting of the file)
  module: {
    noParse: [
      // don't parse lodash, as it's large, already minified, and doesn't need
      // to be transformed
      /^lodash$/u,
    ],
    rules: [
      // json
      { test: /\.json$/u, type: 'json' },
      // treats JSON and compressed JSON files loaded via `new URL('./file.json(?:\.gz)', import.meta.url)` as assets.
      {
        test: /\.json(?:\.gz)?$/u,
        dependency: 'url',
        type: 'asset/resource',
      },
      // Source preprocessing (enforce: 'pre' ensures these run before normal
      // loaders; options must be JSON-serializable for thread-loader compatibility)
      args.validateEnv && {
        test: /\.(?:[jt]s|m[jt]s|[jt]sx)$/u,
        exclude: NODE_MODULES_RE,
        enforce: 'pre' as const,
        use: {
          loader: webpackFile('utils/loaders/envValidationLoader'),
          options: { declarations: [...buildEnvVarDeclarations] },
        },
      },
      // thread-loader pool for UI component files (must appear before SWC rules)
      threadLoader && {
        test: UI_COMPONENT_RE,
        include: UI_DIR_PREFIXES,
        use: threadLoader,
      },
      // own typescript, and own typescript with jsx
      ...(isDevelopmentWatchMode
        ? [
            {
              test: TYPESCRIPT_FILE_RE,
              include: UI_DIR_PREFIXES,
              use: reactRefreshTsLoader,
            },
            {
              test: TYPESCRIPT_FILE_RE,
              exclude: [NODE_MODULES_RE, ...UI_DIR_PREFIXES],
              use: tsLoader,
            },
          ]
        : [
            {
              test: TYPESCRIPT_FILE_RE,
              exclude: NODE_MODULES_RE,
              use: tsLoader,
            },
          ]),
      // own javascript, and own javascript with jsx
      ...(isDevelopmentWatchMode
        ? [
            {
              test: JAVASCRIPT_FILE_RE,
              include: UI_DIR_PREFIXES,
              use: reactRefreshJsxLoader,
            },
            {
              test: JAVASCRIPT_FILE_RE,
              exclude: [NODE_MODULES_RE, ...UI_DIR_PREFIXES],
              use: jsxLoader,
            },
          ]
        : [
            {
              test: JAVASCRIPT_FILE_RE,
              exclude: NODE_MODULES_RE,
              use: jsxLoader,
            },
          ]),
      // React Compiler for UI component files (must appear after SWC rules)
      { test: UI_COMPONENT_RE, include: UI_DIR_PREFIXES, use: reactCompiler },
      // vendor javascript. We must transform all npm modules to ensure browser
      // compatibility.
      {
        oneOf: [
          {
            test: /\.m?js$/u,
            include: NODE_MODULES_RE,
            exclude: [
              // security team requires that we never process `@lavamoat/snow/**.*`
              SNOW_MODULE_RE,

              // these trezor libraries are .js files with CJS exports, they
              // must be processed with the CJS loader
              TREZOR_MODULE_RE,
            ],
            use: npmLoader,
          },
          {
            test: /\.c?js$/u,
            include: NODE_MODULES_RE,
            exclude: [
              // security team requires that we never process `@lavamoat/snow/**.*`
              SNOW_MODULE_RE,
            ],
            use: cjsLoader,
          },
        ],
      },
      // css, sass/scss
      {
        test: /\.(css|sass|scss)$/u,
        use: [
          // Resolves CSS `@import` and `url()` paths and loads the files.
          'css-loader',
          {
            loader: 'postcss-loader',
            options: {
              postcssOptions: {
                config: false,
                plugins: [
                  tailwindcss(),
                  autoprefixer({ overrideBrowserslist: browsersListQuery }),
                  rtlCss({ processEnv: false }),
                  discardFontFace(['woff2']), // keep woff2 fonts
                ],
              },
            },
          },
          // Compiles Sass to CSS
          {
            loader: 'sass-loader',
            options: {
              // Use 'sass-embedded', as it is usually faster than 'sass'
              implementation: sassEmbedded,
              api: 'modern-compiler',
              // Disable Webpack's Sass importer because Sass's native
              // importer keeps stylesheet resolution independent of Webpack
              // and is faster for our current import graph. All current
              // non-relative imports resolve through the loadPaths below.
              webpackImporter: false,
              sassOptions: {
                // We don't need to specify the charset because the HTML
                // already does and browsers use the HTML's charset for CSS.
                // Additionally, webpack + sass can cause problems with the
                // charset placement, as described here:
                // https://github.com/webpack-contrib/css-loader/issues/1212
                charset: false,
                quietDeps: true,
                // TODO: Remove after https://github.com/MetaMask/metamask-extension/issues/44725
                silenceDeprecations: ['import'],
                // The order of loadPaths is important; prefer our own
                // folders over `node_modules`
                loadPaths: [
                  // enables aliases to `@use design - system`,
                  // `@use utilities`, etc.
                  join(context, '../ui/css'),
                  join(context, '../node_modules'),
                ],
              },
            },
          },
        ],
      },
      // images, fonts, wasm, riv etc.
      {
        test: /\.(?:png|jpe?g|ico|webp|svg|gif|woff2|wasm|riv)$/u,
        type: 'asset/resource',
        generator: { filename: 'assets/[name].[contenthash][ext]' },
      },
    ],
  },
  node: {
    // eventually we should avoid any code that uses node globals `__dirname`
    // and `__filename``. But for now, just warn about their use.
    __dirname: 'warn-mock',
    __filename: 'warn-mock',
    // Hopefully in the the future we won't need to polyfill node `global`, as
    // a browser version, `globalThis`, already exists and we should use it
    // instead.
    global: true,
  },
  optimization: {
    // only enable sideEffects, providedExports, removeAvailableModules, and
    // usedExports for production, as these options slow down the build
    sideEffects: !isDevelopment,
    providedExports: !isDevelopment,
    removeAvailableModules: !isDevelopment,
    usedExports: !isDevelopment,
    // 'deterministic' results in faster recompilations in cases where a child
    // chunk changes, but the parent chunk does not.
    moduleIds: 'deterministic',
    chunkIds: 'deterministic',
    minimize: args.minify,
    // Make most chunks share a single runtime file, which contains the
    // webpack "runtime". The exception is @lavamoat/snow and all scripts
    // found in the extension manifest; these scripts must be self-contained
    // and cannot share code with other scripts - as the browser extension
    // platform is responsible for loading them and splitting these files
    // would require updating the manifest to include the other chunks.
    runtimeChunk: {
      // casting to string as webpack's types are wrong, `false` is allowed, and
      // is actually the default value.
      name: (chunk) =>
        (manifestPlugin.canBeChunked(chunk) ? 'runtime' : false) as string,
    },
    splitChunks: {
      // Impose a 4MB JS file size limit due to Firefox limitations
      // https://github.com/mozilla/addons-linter/issues/4942
      maxSize: 1 << 22,
      minSize: 1,
      // Optimize duplication and caching by splitting chunks by shared
      // modules and cache group.
      cacheGroups: {
        js: {
          // only our own ts/mts/tsx/js/mjs/jsx files (NOT in node_modules)
          test: /^(?!.*[\\/]node_modules[\\/]).+\.(?:m?[tj]s|[tj]sx?)?$/u,
          name: 'js',
          chunks: isChunkableInitial,
        },
        vendor: {
          // js/mjs files in node_modules or subdirectories of node_modules
          test: /[\\/]node_modules[\\/].*?\.m?js$/u,
          name: (_module, chunks) => {
            const key = JSON.stringify(
              chunks.map((chunk) => chunk.name ?? chunk.id).sort(),
            );
            let name = vendorNames.get(key);
            if (name === undefined) {
              const hash = webpackApi.util
                .createHash('sha256')
                .update(key)
                .digest('hex')
                .slice(0, 16);
              name = `vendor-${hash}`;
              vendorNames.set(key, name);
            }
            return name;
          },
          chunks: isChunkableInitial,
        },
        asyncJs: {
          // only our own ts/mts/tsx/js/mjs/jsx files (NOT in node_modules)
          test: /^(?!.*[\\/]node_modules[\\/]).+\.(?:m?[tj]s|[tj]sx?)?$/u,
          chunks: isChunkableAsync,
          // Avoid minChunks: 1: it creates extra single-use async chunks
          // without reducing the initial entrypoint payload.
          minChunks: 2,
        },
      },
    },
  },
  // don't warn about large JS assets, unless they are going to be too big for Firefox
  performance: { maxAssetSize: 1 << 22 },
  watch: args.watch,
  devServer: getDevServerOptions({
    uiClientRule: {
      include: join(context, 'scripts/load/ui.ts'),
    },
  }),
  watchOptions: {
    aggregateTimeout: 5, // ms
    ignored: NODE_MODULES_RE, // avoid `fs.inotify.max_user_watches` issues
  },
  ignoreWarnings: [
    /the following module ids can't be controlled by policy and must be ignored at runtime/u,
  ],
} as const satisfies Configuration;

// TODO: Replace this wrapper with top-level await once the tooling runs
// as ESM under LavaMoat.
/** Finishes the configuration after loading optional dependencies. */
export default async function createConfig() {
  return {
    ...config,
    plugins: await getPlugins(),
    optimization: {
      ...config.optimization,
      ...(args.minify ? { minimizer: await getMinimizers() } : {}),
    },
  };
}

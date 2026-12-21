// Bundle editor.js into public/practice/vendor/editor-<version>.js.
// Bump EDITOR_VERSION when the output changes (the file name is the cache key)
// and update the import in public/practice/index.html.
import { build } from 'esbuild';
const EDITOR_VERSION = 'v2';
await build({
  entryPoints: ['editor.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  legalComments: 'eof',
  outfile: `../public/practice/vendor/editor-${EDITOR_VERSION}.js`,
  logLevel: 'info',
});

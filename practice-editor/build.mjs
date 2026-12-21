// Bundle editor.js into public/practice/vendor/editor-<version>.js.
// Bump EDITOR_VERSION when the output changes (the file name is the cache key)
// and update the import in public/practice/index.html.
import { build } from 'esbuild';
const EDITOR_VERSION = 'v3';
await build({
  entryPoints: ['editor.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  legalComments: 'eof',
  // CodeMirror and Lezer are MIT-licensed: keep their notice with the bundle.
  banner: { js: `/*! Bundles CodeMirror 6 and Lezer (https://codemirror.net), MIT License.
Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others.
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
Full list of third-party software on this site: https://anirbandam.com/licenses */` },
  outfile: `../public/practice/vendor/editor-${EDITOR_VERSION}.js`,
  logLevel: 'info',
});

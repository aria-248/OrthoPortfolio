/// <reference types="vitest" />
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

/** Writes the file list and a fresh version into sw.js, so each release is noticed and works offline. */
function serviceWorker(): Plugin {
  let out = 'dist';
  return {
    name: 'op-service-worker',
    apply: 'build',
    configResolved: (c) => void (out = c.build.outDir),
    closeBundle() {
      const list = (dir: string): string[] => readdirSync(path.join(out, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? list(path.join(dir, f.name)) : [path.join(dir, f.name).split(path.sep).join('/')]));
      if (!existsSync(path.join(out, 'sw.js'))) return;
      const files = list('').filter((f) => f !== 'sw.js' && f !== 'index.html' && !f.endsWith('.map'));
      const hash = createHash('sha256');
      for (const f of [...files, 'index.html']) hash.update(f).update(readFileSync(path.join(out, f)));
      const sw = readFileSync(path.join(out, 'sw.js'), 'utf8');
      writeFileSync(path.join(out, 'sw.js'), sw.replace(/^const BUILD = .*$/m, `const BUILD = ${JSON.stringify({ version: hash.digest('hex').slice(0, 12), files })};`));
    },
  };
}

/**
 * What the hosted page may load and where it may send data: itself and Google's script service, nothing else.
 * Set VITE_TRANSCRIBE_ORIGIN (for example https://speech.example.org) when building if you run your own server.
 */
function contentPolicy(): Plugin {
  const extra = process.env.VITE_TRANSCRIBE_ORIGIN ? ` ${process.env.VITE_TRANSCRIBE_ORIGIN}` : '';
  const local = process.env.VITE_E2E ? ' http://localhost:4175' : '';
  const csp = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' blob: data: https://script.google.com https://script.googleusercontent.com${extra}${local}; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'`;
  return { name: 'op-csp', apply: 'build', transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`) };
}

/** One self-contained page: no install files, start-up script and icon inlined. */
function singlePage(): Plugin {
  return {
    name: 'op-single',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '')
          .replace('./icon.svg', 'data:image/svg+xml,' + encodeURIComponent(readFileSync('public/icon.svg', 'utf8')))
          .replace('<script src="./boot.js"></script>', `<script>${readFileSync('public/boot.js', 'utf8')}</script>`),
    },
  };
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './', // works at any address, including username.github.io/anything/
    plugins: [react(), ...(single ? [singlePage(), viteSingleFile()] : [contentPolicy(), serviceWorker()])],
    esbuild: { charset: 'ascii' }, // some hosts refuse the odd characters in the PDF library's tables
    define: { __SINGLE__: JSON.stringify(single) },
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    build: { outDir: single ? 'dist-single' : 'dist', copyPublicDir: !single, chunkSizeWarningLimit: 2500, target: ['es2021', 'safari15', 'chrome100', 'firefox100'] },
    test: { environment: 'jsdom', globals: true, setupFiles: ['tests/unit/setup.ts'], include: ['tests/unit/**/*.test.ts'] },
  };
});

// Runs after `expo export`: makes the site work on GitHub Pages and offline.
import { copyFile, writeFile } from 'node:fs/promises';
import { generateSW } from 'workbox-build';

const base = '/vocab-trainer/';

// GitHub Pages shows 404.html for addresses such as /deck, so let the app open there.
await copyFile('dist/index.html', 'dist/404.html');
// Without this, GitHub Pages skips folders that start with an underscore.
await writeFile('dist/.nojekyll', '');

const { count, size, warnings } = await generateSW({
  globDirectory: 'dist',
  globPatterns: ['**/*.{html,js,css,json,png,ico,ttf,woff2}'],
  globIgnores: ['404.html', 'metadata.json'],
  swDest: 'dist/sw.js',
  modifyURLPrefix: { '': base },
  navigateFallback: `${base}index.html`,
  maximumFileSizeToCacheInBytes: 8_000_000,
  // Hashed file names never change, so they don't need a second check.
  dontCacheBustURLsMatching: /_expo\/static\//,
  // A new version is ready the next time the app opens. Words aren't in this
  // cache, so updates never touch them.
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  sourcemap: false,
  inlineWorkboxRuntime: true,
});
warnings.forEach((warning) => console.warn(warning));
console.log(`Offline copy: ${count} files, ${Math.round(size / 1024)} KB`);

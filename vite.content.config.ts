import { defineConfig } from 'vite';

// The content extractor is injected on user action via chrome.scripting
// (ARCHITECTURE §6.4), so it is NOT declared in manifest.content_scripts.
// It is built as a standalone IIFE bundle into dist/content/extractor.js
// after the main CRXJS build (npm run build runs both steps).
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/content/extractor.ts',
      formats: ['iife'],
      name: 'PvlExtractor',
      fileName: () => 'content/extractor.js',
    },
  },
});

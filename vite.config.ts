import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    // The sign-in and sync functions run on Vercel; locally `npm run dev:api` stands in for them.
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        // The proxy changes the Host header, so drop Origin or the same-origin check would refuse every write.
        configure: (proxy) => proxy.on('proxyReq', (request) => request.removeHeader('origin')),
      },
    },
    host: true,
    port: 3000,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      output: {
        // Lesson text is static data that changes far less often than UI code, so give it its own
        // cacheable chunk, and keep React out of the app chunk.
        manualChunks(id) {
          if (id.includes('node_modules')) return 'vendor';
          if (id.includes('/src/content/')) return 'content';
        },
      },
    },
  },
});

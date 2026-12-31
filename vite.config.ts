import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const stripVconsoleInProdPlugin = {
  name: 'strip-vconsole-in-prod',
  apply: 'build' as const,
  resolveId(id: string) {
    if (id === 'vconsole') {
      return '\0virtual:empty-vconsole';
    }
    return null;
  },
  load(id: string) {
    if (id === '\0virtual:empty-vconsole') {
      return 'export default function VConsole() {}';
    }
    return null;
  },
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    stripVconsoleInProdPlugin,
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
      manifest: {
        id: '/',
        name: 'SambaVault Media & Metadata',
        short_name: 'SambaVault',
        description:
          'Cross-platform media metadata manager, player, and Samba (SMB) network share hub with embedded SQLite library tracking.',
        theme_color: '#020617',
        background_color: '#020617',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        // Avoid calling import.meta.hot.send() in middleware mode when HMR WebSocket is disabled.
        enabled: process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true',
        type: 'module',
      },
    }),
  ],
  build: {
    outDir: 'dist-frontend',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-is|use-sync-external-store)[\\/]/,
              priority: 100,
            },
            {
              name: 'vendor-charts',
              test: /[\\/]node_modules[\\/](recharts|victory-vendor|d3-[^\\/]+|d3)[\\/]/,
              priority: 50,
            },
            {
              name: 'vendor-virtual',
              test: /[\\/]node_modules[\\/]react-window[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-firebase',
              test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-hls',
              test: /[\\/]node_modules[\\/]hls\.js[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-jszip',
              test: /[\\/]node_modules[\\/](jszip|pako|lie|readable-stream|setimmediate)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-motion',
              test: /[\\/]node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-icons',
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
              priority: 40,
            },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    entries: ['index.html'],
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    watch: {
      ignored: [
        '**/dist-frontend/**',
        '**/dist/**',
        '**/src-tauri/**',
        '**/samba_share/**',
        '**/tests/**',
        '**/.openqodex/**',
        '**/sambavault.db*',
      ],
    },
  },
});

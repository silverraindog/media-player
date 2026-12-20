import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
  plugins: [tailwindcss(), react(), stripVconsoleInProdPlugin],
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

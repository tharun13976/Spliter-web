import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
// https://vitejs.dev/config/
export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icons/*'],
            manifest: false, // manifest.webmanifest is hand-authored in public/
            workbox: {
                // Never cache POST API replies in the service worker (AGENT_BUILD_SPEC.md §3.3).
                navigateFallbackDenylist: [/^\/api\//],
            },
        }),
    ],
    resolve: {
        alias: {
            '@': path.resolve(__dirname, 'src'),
        },
    },
    server: {
        port: 5173,
    },
});

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'BAQUIANO - Caminos escolares rurales',
        short_name: 'BAQUIANO',
        description:
          'Informacion comunitaria sobre caminos escolares rurales. Ningun camino esta verificado en campo.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b1220',
        theme_color: '#0b1220',
        icons: [
          {
            src: 'icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: 'icons/icon-maskable.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: [
          '**/*.{js,css,html,svg,webmanifest}',
          'data/territorial/barrios-veredas.json',
        ],
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // Teselas de OpenStreetMap: NUNCA se almacenan en cache.
            // La politica de uso del servidor publico de OSM prohibe el
            // almacenamiento masivo y el uso de sus teselas como capa offline.
            // NetworkOnly no escribe en ninguna cache, por lo que las opciones
            // de expiracion son inertes: se declaran solo para dejar explicito
            // que no debe guardarse nada.
            urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i,
            handler: 'NetworkOnly',
            options: {
              cacheName: 'osm-tiles',
              expiration: {
                maxEntries: 0,
                maxAgeSeconds: 0,
              },
            },
          },
          {
            // El paquete de datos es grande: se cachea en el primer uso,
            // no se precachea con el shell de la aplicacion.
            urlPattern: /\/data\/.*\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'baquiano-data-v1',
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true, port: 5173 },
})

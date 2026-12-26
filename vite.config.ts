import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['fonts/*.woff2'],
      manifest: {
        name: 'House Dengeal',
        short_name: 'Dengeal',
        description: 'Household management for families',
        theme_color: '#101112',
        background_color: '#101112',
        display: 'standalone',
        start_url: '/',
      },
    }),
  ],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: {
    rollupOptions: {
      output: {
        // Charts are heavy and only the dashboard needs them.
        manualChunks: { charts: ['recharts'], supabase: ['@supabase/supabase-js'] },
      },
    },
  },
})

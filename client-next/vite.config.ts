import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|react-router-dom)[\\/]/,
              priority: 10,
            },
            {
              name: 'clerk-vendor',
              test: /node_modules[\\/]@clerk[\\/]/,
              priority: 9,
            },
            {
              name: 'charts-vendor',
              test: /node_modules[\\/](recharts|d3-[^\\/]+)[\\/]/,
              priority: 8,
            },
            {
              name: 'query-vendor',
              test: /node_modules[\\/]@tanstack[\\/]/,
              priority: 7,
            },
            {
              name: 'realtime-vendor',
              test: /node_modules[\\/](socket\.io-client|engine\.io-client|@socket\.io)[\\/]/,
              priority: 6,
            },
            {
              name: 'sentry-vendor',
              test: /node_modules[\\/]@sentry[\\/]/,
              priority: 5,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              maxSize: 450 * 1024,
              priority: 1,
            },
          ],
        },
      },
    },
  },
})

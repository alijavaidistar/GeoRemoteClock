import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const demoProxy = {
  '/v1/': 'http://127.0.0.1:8080',
  '/google.firestore.v1.Firestore/': 'http://127.0.0.1:8080',
  '/identitytoolkit.googleapis.com/': 'http://127.0.0.1:9099',
  '/securetoken.googleapis.com/': 'http://127.0.0.1:9099',
  '/emulator/': 'http://127.0.0.1:9099'
};

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { chunkSizeWarningLimit: 800 },
  server: {
    host: mode === 'emulator' ? '0.0.0.0' : 'localhost',
    port: Number(process.env.PORT) || 5180,
    strictPort: true,
    proxy: mode === 'emulator' ? demoProxy : undefined
  },
  test: {
    projects: [
      { test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.js'] } },
      {
        test: {
          name: 'rules',
          environment: 'node',
          include: ['tests/rules/**/*.test.js'],
          testTimeout: 20000
        }
      }
    ]
  }
}));

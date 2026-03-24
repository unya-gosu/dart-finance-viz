import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/** local-api 기본 포트( scripts/local-api.mjs 와 동일 ). 3000은 vercel dev 와 충돌하기 쉬움 */
const DEFAULT_LOCAL_API_PORT = '3040';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiPort = env.LOCAL_API_PORT || DEFAULT_LOCAL_API_PORT;

  const apiProxy = {
    '/api': {
      target: `http://127.0.0.1:${apiPort}`,
      changeOrigin: true,
    },
  };

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: apiProxy,
    },
    preview: {
      proxy: apiProxy,
    },
  };
});

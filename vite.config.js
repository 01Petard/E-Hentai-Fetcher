// [INPUT]: 接收 Vite 的开发、预览与构建请求。
// [OUTPUT]: 构建页面入口，并转发代理请求。
// [POS]: 本地服务的页面和 API 配置。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './server/api.js';

function localApi() {
  function serveLocalRequest(request, response, next) {
    if (['GET', 'HEAD'].includes(request.method)) {
      request.url = request.url.replace(/^\/debug(?=\?|$)/, '/debug.html');
    }
    if (!handleApiRequest(request, response)) next();
  }

  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(serveLocalRequest);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveLocalRequest);
    },
  };
}

export default defineConfig({
  plugins: [vue(), localApi()],
  build: { rollupOptions: { input: {
    main: fileURLToPath(new URL('./index.html', import.meta.url)),
    debug: fileURLToPath(new URL('./debug.html', import.meta.url)),
  } } },
  server: { host: '127.0.0.1', port: 8765, strictPort: true },
  preview: { host: '127.0.0.1', port: 8765, strictPort: true },
});

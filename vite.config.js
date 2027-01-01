// [INPUT]: 接收 Vite 的开发、预览与构建请求。
// [OUTPUT]: 构建统一 Vue 入口，并转发代理请求。
// [POS]: 本地服务的页面和 API 配置，开发与预览服务监听局域网接口。
// [PROTOCOL]: Update this header on change, then check AGENTS.md

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { handleApiRequest } from './server/api.js';

function localApi() {
  function serveLocalRequest(request, response, next) {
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
  server: { host: '0.0.0.0', port: 8765, strictPort: true },
  preview: { host: '0.0.0.0', port: 8765, strictPort: true },
});

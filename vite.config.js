import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // 降语法目标兼容微信 WKWebView / X5 旧内核（?.、?? 等会被转译）
    target: 'es2018',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});

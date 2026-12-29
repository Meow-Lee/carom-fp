import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** GitHub Pages는 보안 헤더를 붙일 수 없어 같은 정책을 화면 파일에도 적는다. 개발 중에는 Vite가 넣는 코드를 막으므로 빌드할 때만 한다. */
const policy: Plugin = {
  name: 'policy',
  apply: 'build',
  transformIndexHtml() {
    const headers = readFileSync('public/_headers', 'utf8'), value = (name: string) => headers.match(new RegExp(`^ +${name}: (.+?)\\r?$`, 'mi'))![1]!;
    // frame-ancestors는 <meta>에서 쓸 수 없다
    const csp = value('Content-Security-Policy').split('; ').filter(d => !d.startsWith('frame-ancestors')).join('; ');
    return [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: value('Referrer-Policy') }, injectTo: 'head-prepend' },
    ];
  },
};

export default defineConfig({
  // 주소 아래 어느 폴더에 올려도 열리게 한다
  base: './',
  plugins: [react(), policy],
  server: { port: 5290, strictPort: true },
  test: { include: ['test/**/*.test.ts'] },
});

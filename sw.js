/* 自己聊 · service worker
   两件事：1) 把程序本体缓存下来，断网也能开
          2) 接住系统"分享到"过来的图片/文字，转交给页面 */
const VER   = 'v1';
const SHELL = 'shell-' + VER;
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    // 逐个添加：某个文件缺失时不至于整体安装失败
    await Promise.all(FILES.map(f => c.add(f).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('shell-') && n !== SHELL).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // ── 系统分享：POST 到 ./share ──
  if (req.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const inbox = await caches.open('inbox');
        let i = Date.now();
        for (const f of form.getAll('media')) {
          if (f && f.size) {
            await inbox.put('/inbox/' + (i++), new Response(f, { headers: { 'content-type': f.type || 'image/jpeg' } }));
          }
        }
        const text = [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join('\n').trim();
        if (text) {
          await inbox.put('/inbox/' + (i++), new Response(text, { headers: { 'content-type': 'text/plain' } }));
        }
      } catch (err) { /* 分享失败也照常打开应用 */ }
      return Response.redirect('./?share=1', 303);
    })());
    return;
  }

  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // ── 其余走缓存优先：本地应用不需要联网 ──
  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok) (await caches.open(SHELL)).put(req, res.clone());
      return res;
    } catch (err) {
      const shell = await caches.match('./index.html');
      return shell || new Response('离线中，且本地没有缓存到这个文件。', { status: 503 });
    }
  })());
});

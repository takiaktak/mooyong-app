/* หมูหยอง offline shell: app files from cache, data always fresh when online
   เก็บเฉพาะไฟล์สาธารณะของเว็บ ห้ามเก็บคำตอบจาก Supabase / relay (มีข้อมูลสมาชิก และราคาต้องสดเสมอ) */
const C = 'mooapp-v9';
const SHELL = ['./', 'index.html', 'app.css?v=9', 'app.js?v=11', 'store.js?v=8', 'store-supabase.js?v=8', 'config.js?v=8', 'icon.svg', 'manifest.webmanifest'];
const LIBS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
/* key ที่ใช้เก็บ: JSON รายวันตัด ?h= / ?t= ออก จะได้ทับไฟล์เดิม ไม่สะสม; null = ไม่เก็บ */
function cacheKey(url) {
  const u = new URL(url);
  if (u.origin !== location.origin) return LIBS.includes(u.hostname) ? url : null;
  return u.pathname.endsWith('.json') ? u.origin + u.pathname : url;
}
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mooapp-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const key = cacheKey(e.request.url);
  if (!key) return;   // ปล่อยให้เบราว์เซอร์ดึงเอง
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok || r.type === 'opaque') { const copy = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(key, copy))); }
    return r;
  }).catch(() => caches.match(key).then(r => r || Response.error())));
});

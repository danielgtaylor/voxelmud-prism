// Only the optional hosted edition registers a service worker. Keep the
// offline cache scoped to this installation and the fixed app assets.
const base = self.registration.scope
const prefix = 'voxelmud-prism-' + base + '@'
const version = prefix + '__RELEASE__'
const urls = ['index.html', 'manifest.webmanifest', 'prism.png'].map((file) => new URL(file, base).href)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })))),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.hash = ''
  const key = url.href === base ? urls[0] : url.href
  if (urls.includes(key))
    event.respondWith(
      (async () => {
        const hit = await caches.match(key, { cacheName: version })
        return hit ?? fetch(event.request)
      })(),
    )
})

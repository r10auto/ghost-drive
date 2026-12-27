/* Ghost Drive service worker: app shell と同一オリジンのアセットをキャッシュし、
   オフラインでも画面が開くようにする。地図タイル等のクロスオリジンは素通しする。 */
const CACHE_NAME = 'ghost-drive-v1'
const SCOPE_URL = self.registration.scope

async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME)
  const shellUrls = [
    SCOPE_URL,
    new URL('manifest.webmanifest', SCOPE_URL).href,
    new URL('icons/icon-192.svg', SCOPE_URL).href,
    new URL('icons/icon-512.svg', SCOPE_URL).href,
    new URL('icons/icon-maskable.svg', SCOPE_URL).href,
  ]
  // index.html が参照するハッシュ付きアセットも初回インストール時に拾う
  try {
    const response = await fetch(SCOPE_URL)
    if (response.ok) {
      await cache.put(SCOPE_URL, response.clone())
      const html = await response.text()
      const assetPattern = /(?:src|href)="([^"]+)"/g
      let match
      while ((match = assetPattern.exec(html)) !== null) {
        const url = new URL(match[1], SCOPE_URL)
        if (url.origin === self.location.origin) shellUrls.push(url.href)
      }
    }
  } catch {
    // オフライン等で取得できなくてもインストール自体は失敗させない
  }
  await Promise.allSettled(shellUrls.map((url) => cache.add(url)))
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheAppShell().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // 地図タイルなどクロスオリジンはキャッシュせず通常どおり取得する（失敗しても画面は壊れない）
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // 画面遷移は network-first、オフライン時はキャッシュした app shell を返す
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(SCOPE_URL, copy))
          return response
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME)
          return (await cache.match(SCOPE_URL)) || (await cache.match(request))
        }),
    )
    return
  }

  // 同一オリジンのアセットは cache-first で返しつつ裏で更新する（stale-while-revalidate）
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request)
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone())
          return response
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})

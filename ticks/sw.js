const CACHE_NAME = 'ticketmaster-cache-v3';
const ASSETS_CACHE = 'ticketmaster-assets-v3';
const IMAGES_CACHE = 'ticketmaster-images-v3';

const urlsToCache = [
  '/',
  '/splash.html',
  '/index.html',
  '/home.html',
  '/for-you.html',
  '/my-events.html',
  '/sell.html',
  '/account.html',
  '/ticket-details.html',
  '/qr-code.html'
];

const assetsToCache = [
  '/assets/ticketmaster-5-logo-black-and-white2.png',
  '/assets/icon.png',
  '/assets/icon-512.png',
  '/assets/Averta-Demo-Regular.woff2',
  '/manifest.json',
  '/swiper-bundle.min.js',
  '/banner-handler.js'
];

// Cache all icon images from both locations
const imagesToCache = [
  '/assets/barcode_tm.png',
  '/assets/delete-key.png',
  '/assets/location-bg.png',
  '/assets/mybarcode.png',
  '/assets/sim-card.png',
  '/assets/t-icon.png',
  '/assets/apple-wallet-logo.webp',
  '/assets/icon tm.webp',
  '/public/assets/account_grey.png',
  '/public/assets/account-blue.png',
  '/public/assets/discover_blue.png',
  '/public/assets/discover_grey.png',
  '/public/assets/for_you_grey.png',
  '/public/assets/grey_event.png',
  '/public/assets/sell_blue.png',
  '/public/assets/sell_grey.png',
  '/public/assets/heart.png',
  '/public/assets/events.png'
];

// Helper function to handle network requests with timeout
function timeoutFetch(request, timeout = 5000) {
  return Promise.race([
    fetch(request),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timeout')), timeout)
    )
  ]);
}

// Install event handler
self.addEventListener('install', event => {
  event.waitUntil(
    Promise.all([
      // Cache main pages
      caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache)),
      // Cache assets
      caches.open(ASSETS_CACHE).then(cache => cache.addAll(assetsToCache)),
      // Cache images - use addAll with error handling
      caches.open(IMAGES_CACHE).then(cache => {
        return Promise.allSettled(
          imagesToCache.map(url => cache.add(url))
        );
      })
    ]).then(() => self.skipWaiting())
  );
});

// Activate event handler
self.addEventListener('activate', event => {
  event.waitUntil(
    Promise.all([
      // Remove old caches
      caches.keys().then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(cacheName => 
              cacheName !== CACHE_NAME && 
              cacheName !== ASSETS_CACHE && 
              cacheName !== IMAGES_CACHE)
            .map(cacheName => caches.delete(cacheName))
        );
      }),
      // Take control of all clients
      self.clients.claim()
    ])
  );
});

// Fetch event handler with improved caching strategy
self.addEventListener('fetch', event => {
  // Parse the request URL
  const requestUrl = new URL(event.request.url);
  const pathname = requestUrl.pathname;

  // Aggressively cache images AND fonts - cache first, then network
  if (pathname.match(/\.(png|jpg|jpeg|gif|webp|svg|woff2|woff|ttf)$/i)) {
    event.respondWith(
      caches.match(event.request)
        .then(response => {
          // If cached, return immediately
          if (response) return response;
          
          // If not cached, fetch and cache for future use
          return timeoutFetch(event.request, 3000)
            .then(response => {
              if (!response || response.status !== 200) {
                return response;
              }
              // Cache the response for future offline use
              const responseClone = response.clone();
              caches.open(IMAGES_CACHE)
                .then(cache => cache.put(event.request, responseClone))
                .catch(() => {}); // Silently fail if cache write fails
              return response;
            })
            .catch(() => {
              // Network failed, try to serve from cache or fallback
              return caches.match(event.request)
                .then(cachedResponse => {
                  if (cachedResponse) return cachedResponse;
                  // Return a 1x1 transparent PNG as fallback for images only
                  if (pathname.match(/\.(png|jpg|jpeg|gif|webp|svg)$/i)) {
                    return new Response(
                      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]),
                      { headers: { 'Content-Type': 'image/png' } }
                    );
                  }
                  throw new Error('Font not available offline');
                });
            });
        })
    );
    return;
  }

  // Handle assets (JS, CSS, etc.) - cache first
  if (assetsToCache.some(asset => pathname.endsWith(asset))) {
    event.respondWith(
      caches.match(event.request)
        .then(response => response || fetch(event.request))
        .catch(() => {
          throw new Error('Asset not found');
        })
    );
    return;
  }

  // For HTML pages, try network first, then cache
  if (urlsToCache.includes(pathname) || event.request.mode === 'navigate') {
    event.respondWith(
      timeoutFetch(event.request)
        .then(response => {
          // Clone the response before caching
          const responseClone = response.clone();
          caches.open(CACHE_NAME)
            .then(cache => cache.put(event.request, responseClone));
          return response;
        })
        .catch(() => {
          // If network fails, try cache
          return caches.match(event.request)
            .then(response => {
              if (response) return response;
              // If no cache, return splash screen for navigation requests
              if (event.request.mode === 'navigate') {
                return caches.match('/splash.html');
              }
              throw new Error('No cached response found');
            });
        })
    );
    return;
  }

  // Default fetch behavior for other requests - cache first
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        if (response) return response;
        return timeoutFetch(event.request, 3000)
          .then(response => {
            // Cache successful responses
            if (response && response.status === 200) {
              const responseClone = response.clone();
              caches.open(ASSETS_CACHE)
                .then(cache => cache.put(event.request, responseClone))
                .catch(() => {});
            }
            return response;
          })
          .catch(() => {
            // Return cached version or error
            return caches.match(event.request)
              .then(cachedResponse => cachedResponse || new Response('Offline - content not available', { status: 503 }));
          });
      })
  );
});
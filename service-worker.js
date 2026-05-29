const CACHE_NAME = 'todo-list-v1';
const OFFLINE_QUEUE_KEY = 'offlineQueue';

// Core assets cached on install — must all exist at deploy time
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './config.js',
  './manifest.json',
];

// Icons cached lazily on first fetch — user generates these separately
const LAZY_ASSETS = [
  './icon-192.png',
  './icon-512.png',
];

// Install: cache core assets; icons cached lazily so missing PNGs don't break install
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

// Activate: remove old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: cache-first for static assets, network-first for Apps Script API
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Apps Script requests: network-first, queue on failure
  if (url.hostname === 'script.google.com') {
    if (event.request.method === 'POST') {
      event.respondWith(networkWithOfflineQueue(event.request));
    } else {
      event.respondWith(networkFirst(event.request));
    }
    return;
  }

  // Static assets: cache-first
  event.respondWith(cacheFirst(event.request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline — asset not cached', { status: 503 });
  }
}

async function networkFirst(request) {
  try {
    return await fetch(request);
  } catch {
    return new Response(JSON.stringify({ error: 'offline' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// POST requests that fail offline are stored in IndexedDB and replayed on sync
async function networkWithOfflineQueue(request) {
  try {
    const response = await fetch(request.clone());
    return response;
  } catch {
    // Clone body before storing — Request body can only be read once
    const body = await request.clone().text();
    await enqueueOfflineAction(body);
    return new Response(JSON.stringify({ queued: true, offline: true }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// IndexedDB helpers for offline queue
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('todo-offline', 1);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore('queue', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = () => reject(req.error);
  });
}

async function enqueueOfflineAction(body) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite');
    tx.objectStore('queue').add({ body, timestamp: Date.now() });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function dequeueAllOfflineActions() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite');
    const store = tx.objectStore('queue');
    const all = [];
    store.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) { all.push(cursor.value); cursor.delete(); cursor.continue(); }
      else resolve(all);
    };
    tx.onerror = () => reject(tx.error);
  });
}

// Background sync: replay queued POSTs when back online
self.addEventListener('sync', (event) => {
  if (event.tag === 'offline-queue') {
    event.waitUntil(replayOfflineQueue());
  }
});

// Also replay on fetch if sync API unavailable (iOS)
self.addEventListener('message', (event) => {
  if (event.data === 'replayOfflineQueue') {
    replayOfflineQueue();
  }
});

async function replayOfflineQueue() {
  const actions = await dequeueAllOfflineActions();
  // Notify clients of queue size so app can show a status message
  const clients = await self.clients.matchAll();
  clients.forEach((c) => c.postMessage({ type: 'syncStart', count: actions.length }));

  let successCount = 0;
  for (const action of actions) {
    try {
      // APPS_SCRIPT_URL is embedded by the app when it registers the SW;
      // the SW reads it from its own IDB config store.
      const url = await getAppsScriptUrl();
      if (!url) continue;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: action.body
      });
      if (res.ok) successCount++;
      else await enqueueOfflineAction(action.body); // re-queue on server error
    } catch {
      await enqueueOfflineAction(action.body); // re-queue on network error
    }
  }

  clients.forEach((c) =>
    c.postMessage({ type: 'syncComplete', success: successCount, total: actions.length })
  );
}

// Store the Apps Script URL from the main app so the SW can replay queued POSTs
function openConfigDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('todo-config', 1);
    req.onupgradeneeded = (e) => {
      e.target.result.createObjectStore('config', { keyPath: 'key' });
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAppsScriptUrl() {
  const db = await openConfigDB();
  return new Promise((resolve) => {
    const tx = db.transaction('config', 'readonly');
    const req = tx.objectStore('config').get('appsScriptUrl');
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => resolve(null);
  });
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'setAppsScriptUrl') {
    openConfigDB().then((db) => {
      const tx = db.transaction('config', 'readwrite');
      tx.objectStore('config').put({ key: 'appsScriptUrl', value: event.data.url });
    });
  }
});

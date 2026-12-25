var CACHE_NAME = "city-traffic-v1";
var SHELL = [
  "/static/css/styles.css",
  "/static/js/app.js",
  "/static/js/traffic.js",
  "/static/js/admin.js",
  "/static/manifest.webmanifest",
  "/static/icon.svg",
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    return cache.addAll(SHELL);
  }).then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE_NAME;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") {
    return;
  }
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }
  if (
    request.mode === "navigate" ||
    url.pathname.indexOf("/api/") === 0 ||
    url.pathname.indexOf("/ws/") === 0 ||
    url.pathname.indexOf("/auth/") === 0
  ) {
    event.respondWith(fetch(request));
    return;
  }
  event.respondWith(
    fetch(request).then(function (response) {
      if (response.ok) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(request, copy);
        });
      }
      return response;
    }).catch(function () {
      return caches.match(request);
    })
  );
});

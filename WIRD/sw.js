"use strict";

const CACHE_NAME = "wird-cache-v4";

const FILES_TO_CACHE = [
  "./",
  "./css/style.css",
  "./js/script.js",
  "./manifest.json",
  "./data/azkar.json",
  "./data/duas.json",
  "./data/quran.json",
  "./images/WIRD.jpeg"
];

const QURAN_API = "https://api.alquran.cloud";

async function cleanResponse(response) {
  if (!response.redirected) return response;

  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  });
}

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      for (const file of FILES_TO_CACHE) {
        try {
          const response = await fetch(file);

          if (response.ok) {
            await cache.put(file, await cleanResponse(response));
          }
        } catch (error) {
          console.error("Cache error:", file, error);
        }
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name =>
            name.startsWith("wird-cache-") &&
            name !== CACHE_NAME
          )
          .map(name => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  const isQuranAPI = url.origin === QURAN_API;

  if (
    url.origin !== self.location.origin &&
    !isQuranAPI
  ) {
    return;
  }

  const isHome =
    request.mode === "navigate" &&
    url.origin === self.location.origin &&
    (url.pathname === "/" || url.pathname === "/index.html");

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      const cachedResponse = await cache.match(isHome ? "./" : request);

      if (isQuranAPI) {
        try {
          const response = await fetch(request);

          if (response.ok) {
            await cache.put(request, response.clone());
          }

          return response;
        } catch (error) {
          if (cachedResponse) return cachedResponse;

          return new Response(
            JSON.stringify({
              code: 503,
              status: "ERROR",
              message: "أنت غير متصل بالإنترنت"
            }),
            {
              status: 503,
              headers: {
                "Content-Type": "application/json"
              }
            }
          );
        }
      }

      if (cachedResponse) return cachedResponse;

      try {
        const response = await fetch(isHome ? "./" : request);
        const cleaned = await cleanResponse(response);

        if (cleaned.ok) {
          await cache.put(isHome ? "./" : request, cleaned.clone());
        }

        return cleaned;
      } catch (error) {
        if (request.mode === "navigate") {
          return (
            await cache.match("./")
          ) || new Response("أنت غير متصل بالإنترنت", {
            status: 503
          });
        }

        return new Response("أنت غير متصل بالإنترنت", {
          status: 503
        });
      }
    })()
  );
});
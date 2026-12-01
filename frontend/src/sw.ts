const CACHE_NAME = "mjengosmart-v1";
const OFFLINE_URL = "/offline.html";

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/favicon.svg",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/logo.svg",
  "/logo-horizontal-white.svg",
  "/logo-symbol.svg",
  "/logo-symbol-white.svg",
  "/site.webmanifest",
];

interface ExtendableEvent {
  waitUntil(promise: Promise<any>): void;
}

interface FetchEvent {
  readonly request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

const sw = self as any;

sw.addEventListener("install", (event: ExtendableEvent) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
});

sw.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)),
      );
    }),
  );
});

sw.addEventListener("fetch", (event: FetchEvent) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== "GET") {
    return;
  }

  if (url.origin === self.location.origin && SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached: Response | undefined) => cached || fetch(request)),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached: Response | undefined) => {
      if (cached) {
        return cached;
      }
      return fetch(request).catch(() => {
        if (request.mode === "navigate") {
          return caches.match(OFFLINE_URL) as Promise<Response>;
        }
        throw new Error("Offline and not cached");
      });
    }),
  );
});

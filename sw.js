// ShalomVS Offline-First Service Worker (v2)
const CACHE_NAME = "shalomvs-offline-v2";

const PRECACHE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.json",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./src/app.js",
  "./src/audio/audioEngine.js",
  "./src/audio/metronome.js",
  "./src/audio/voiceCountIn.js",
  "./src/audio/bpmDetector.js",
  "./src/ui/waveform.js",
  "./assets/voice/pt/1.wav",
  "./assets/voice/pt/2.wav",
  "./assets/voice/pt/3.wav",
  "./assets/voice/pt/4.wav",
  "./assets/voice/pt/5.wav",
  "./assets/voice/pt/6.wav",
  "./assets/voice/pt/7.wav",
  "./assets/voice/pt/8.wav",
  "./assets/voice/pt/intro.wav",
  "./assets/voice/pt/verso.wav",
  "./assets/voice/pt/ponte.wav",
  "./assets/voice/pt/solo.wav",
  "./assets/voice/pt/final.wav",
  "./assets/voice/en/1.wav",
  "./assets/voice/en/2.wav",
  "./assets/voice/en/3.wav",
  "./assets/voice/en/4.wav",
  "./assets/voice/en/5.wav",
  "./assets/voice/en/6.wav",
  "./assets/voice/en/7.wav",
  "./assets/voice/en/8.wav",
  "./assets/voice/en/intro.wav",
  "./assets/voice/en/verso.wav",
  "./assets/voice/en/ponte.wav",
  "./assets/voice/en/solo.wav",
  "./assets/voice/en/final.wav",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => {
          if (event.request.mode === "navigate") {
            return caches.match("./index.html");
          }
          return new Response("Offline", { status: 503 });
        });
    })
  );
});

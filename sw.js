// Keeps a copy of the site on the device, so that it opens without a connection. The weather data is not here: js/store.js keeps that.
// A page always gets all its files from one copy. After each visit the copy is compared with the site, and a new one is used from the next page on.
const FILES = [
  "index.html", "shore.html", "method.html", "install.html", "style.css", "manifest.webmanifest",
  "icons/icon.svg", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  "js/bands.js", "js/breeze.js", "js/chain.js", "js/check.js", "js/crests.js", "js/days.js", "js/dial.js", "js/help.js", "js/islands.js", "js/moments.js", "js/normal.js", "js/normals.js", "js/offshore.js", "js/origins.js", "js/outlook.js", "js/pacific.js", "js/page.js", "js/parse.js", "js/readings.js", "js/route.js", "js/settings.js", "js/shores.js", "js/storms.js",
  "js/sources.js", "js/store.js", "js/sun.js", "js/swells.js", "js/theme.js", "js/travel.js", "js/trend.js", "js/units.js", "js/views.js", "js/water.js", "js/waves.js"
];
// Photos and their sizes in bytes. A photo is downloaded once, and again only when its size here changes.
const PHOTOS = {
  "photos/oahu.webp": 139340, "photos/north-land.webp": 121752, "photos/south-land.webp": 207602, "photos/west-land.webp": 210904, "photos/east-land.webp": 206900,
  "photos/pacific-land.svg": 14883
};
const COPY = /^copy (\d+)$/, PHOTO_CACHE = "photos", COMPLETE = "complete";
const CHECK_MS = 10 * 60 * 1000, SETTLE_MS = 5000;
const ROOT = new URL("./", location).href;

const photoKey = name => `${ROOT}${name}?bytes=${PHOTOS[name]}`;
const nameOf = url => url.startsWith(ROOT) ? url.slice(ROOT.length).replace(/[?#].*/, "") || "index.html" : null;

/** The complete copies, newest first. A copy is incomplete when the browser stopped this worker while it saved the files. */
async function copies() {
  const names = (await caches.keys()).filter(name => COPY.test(name)).sort((a, b) => COPY.exec(b)[1] - COPY.exec(a)[1]);
  const complete = await Promise.all(names.map(async name => (await caches.open(name)).match(ROOT + COMPLETE)));
  return names.filter((_, i) => complete[i]);
}

async function download() {
  return Promise.all(FILES.map(async name => {
    const reply = await fetch(ROOT + name, { cache: "no-cache" });
    if (!reply.ok || reply.redirected) throw new Error(`${name}: ${reply.status}`);
    const text = await reply.clone().text(), type = reply.headers.get("content-type");
    // With the server's own headers, the browser could reuse a file from memory for 10 minutes and mix it with a newer copy.
    return { name, text, reply: new Response(await reply.blob(), { headers: { "content-type": type, "cache-control": "no-cache" } }) };
  }));
}

async function sameAs(copy, files) {
  if (!copy) return false;
  const cache = await caches.open(copy);
  const same = await Promise.all(files.map(async ({ name, text }) => await (await cache.match(ROOT + name))?.text() === text));
  return same.every(Boolean);
}

async function savePhotos() {
  const cache = await caches.open(PHOTO_CACHE), wanted = Object.keys(PHOTOS).map(photoKey);
  await Promise.allSettled(Object.keys(PHOTOS).map(async name => {
    if (await cache.match(photoKey(name))) return;
    const reply = await fetch(ROOT + name, { cache: "no-cache" });
    if (reply.ok && (await reply.clone().blob()).size === PHOTOS[name]) await cache.put(photoKey(name), reply);
  }));
  for (const { url } of await cache.keys()) if (!wanted.includes(url)) await cache.delete(url);
}

async function update() {
  const [newest] = await copies();
  let files = await download();
  if (!await sameAs(newest, files)) {
    if (newest) {
      // For a moment after a deploy the server can send a mix of old and new files.
      await new Promise(resolve => setTimeout(resolve, SETTLE_MS));
      const again = await download();
      if (again.some(({ text }, i) => text !== files[i].text)) throw new Error("the site is changing");
      files = again;
    }
    const name = `copy ${Date.now()}`, cache = await caches.open(name);
    await Promise.all(files.map(file => cache.put(ROOT + file.name, file.reply)));
    await cache.put(ROOT + COMPLETE, new Response(""));
    // An open page can still need the copy that it started with.
    for (const old of await caches.keys()) if (COPY.test(old) && old !== name && old !== newest) await caches.delete(old);
    if (newest) for (const client of await self.clients.matchAll({ includeUncontrolled: true })) client.postMessage("new version");
  }
  await savePhotos();
}

let checking = null, checkedAt = 0;
function check() {
  if (Date.now() - checkedAt < CHECK_MS) return checking;
  checkedAt = Date.now();
  return checking = update().catch(error => { checkedAt = 0; console.warn("copy", error); });
}

const copyOfPage = new Map();
async function answer({ request, clientId, resultingClientId }, name) {
  try {
    if (PHOTOS[name]) {
      const photo = await (await caches.open(PHOTO_CACHE)).match(photoKey(name));
      if (photo) return photo;
    } else {
      const copy = request.mode !== "navigate" && copyOfPage.get(clientId) || (await copies())[0];
      if (request.mode === "navigate") copyOfPage.set(resultingClientId, copy);
      const file = copy && await (await caches.open(copy)).match(ROOT + name);
      if (file) return file;
    }
  } catch (error) {
    console.warn("copy", error);
  }
  return fetch(request);
}

addEventListener("install", event => { skipWaiting(); event.waitUntil(update()); });
addEventListener("message", event => { if (event.data === "check") event.waitUntil(check()); });
addEventListener("fetch", event => {
  const name = nameOf(event.request.url);
  if (event.request.method !== "GET" || !(FILES.includes(name) || PHOTOS[name])) return;
  event.respondWith(answer(event, name));
  // Not left to the page, so that a page with a fault can still get the version that fixes it.
  if (event.request.mode === "navigate") event.waitUntil(check());
});

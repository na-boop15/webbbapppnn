"use strict";
const pendingFiles = new Map(),
  sizes = new Map(),
  archives = new Map();
let library,
  activeVol,
  offline = false;
const storage = new Promise((resolve, reject) => {
  const r = indexedDB.open("raum-reader", 1);
  r.onupgradeneeded = () => {
    for (const k of ["files", "sizes", "thumb"]) r.result.createObjectStore(k);
  };
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    library = r.result;
    const q = library.transaction("sizes").objectStore("sizes").openCursor();
    q.onerror = () => reject(q.error);
    q.onsuccess = () => {
      const c = q.result;
      if (c) {
        sizes.set(c.key, c.value);
        c.continue();
      } else resolve();
    };
  };
});
function getBlob(id, store = "files") {
  return new Promise((resolve, reject) => {
    const q = library.transaction(store).objectStore(store).get(id);
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
function persistFile(id, file) {
  return new Promise((resolve, reject) => {
    const tx = library.transaction(["files", "sizes"], "readwrite");
    tx.oncomplete = () => {
      sizes.set(id, file.size);
      resolve();
    };
    tx.onabort = () => reject(tx.error);
    tx.objectStore("files").put(file.slice(0, file.size, file.type), id);
    tx.objectStore("sizes").put(file.size, id);
  });
}
async function archive(id) {
  if (!archives.has(id)) {
    if (archives.size >= 3) archives.delete(archives.keys().next().value);
    archives.set(id, getBlob(id).then(openArchive));
  }
  try {
    return await archives.get(id);
  } catch (e) {
    archives.delete(id);
    throw e;
  }
}
async function volumeArchive(id, v) {
  const key = id + ":" + v;
  if (activeVol?.key !== key) {
    const promise = archive(id)
      .then((a) => a.member(a.names[v], true))
      .then(openArchive);
    activeVol = { key, promise };
  }
  return activeVol.promise;
}
async function mediaBlob(id, name) {
  if (!name) return getBlob(id);
  const match = name.match(/^@raum\/(\d+)\/(.*)$/s);
  return match
    ? (await volumeArchive(id, +match[1])).member(match[2])
    : (await archive(id)).member(name);
}
async function localRead(path) {
  const { id, name, mode, v } = parseMedia(path);
  if (mode === "volume")
    return Response.json((await volumeArchive(id, v)).names);
  const blob = await mediaBlob(id, name);
  if (!blob || blob.size > 64000000) throw Error("파일이 없거나 너무 커요.");
  return new Response(blob);
}
function parseMedia(path) {
  const q = new URLSearchParams(path);
  return {
    id: q.get("id"),
    name: q.get("n"),
    mode: q.get("mode"),
    v: +q.get("v"),
  };
}
async function makeSmall(blob) {
  const im = new Image(),
    src = URL.createObjectURL(blob);
  try {
    im.src = src;
    await im.decode();
    const k = Math.min(1, 320 / im.width, 500 / im.height),
      c = document.createElement("canvas");
    c.width = Math.max(1, im.width * k);
    c.height = Math.max(1, im.height * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return await new Promise((r) =>
      c.toBlob((b) => r(b || blob), "image/jpeg", 0.83),
    );
  } finally {
    URL.revokeObjectURL(src);
  }
}
async function resolvePicture(path) {
  let { id, name, mode } = parseMedia(path);
  if (mode === "cover") {
    const a = await archive(id),
      first = volumesIn(a.names)[0];
    if (!first) throw Error();
    const inner = await openArchive(await a.member(first.path, true));
    return makeSmall(await inner.member(imageList(inner.names)[0]));
  }
  const blob = await mediaBlob(id, name);
  if (!blob) throw Error();
  return mode === "small" ? makeSmall(blob) : blob;
}
let queue = Promise.resolve();
function thumbnail(path) {
  const task = queue.then(async () => {
    const saved = await getBlob(path, "thumb");
    if (saved) return saved;
    const result = await resolvePicture(path);
    try {
      library
        .transaction("thumb", "readwrite")
        .objectStore("thumb")
        .put(result, path);
    } catch {}
    return result;
  });
  queue = task.catch(() => {});
  return task;
}
function showImage(el, path, thumb = false) {
  if (path === "default.png" || el._loaded) return;
  el._loaded = (async () => {
    try {
      const blob = await (thumb ? thumbnail(path) : resolvePicture(path));
      const src = URL.createObjectURL(blob);
      try {
        el.src = src;
        await el.decode();
      } finally {
        URL.revokeObjectURL(src);
      }
    } catch {
      if (!el.isConnected) return;
      if (thumb) {
        el.src = "default.png";
        const control=el.parentElement?.querySelector(".addArt");
        if(control)control.hidden=false;
      }
      else {
        el.alt = "그림을 불러올 수 없어요.";
        msg("이미지를 열 수 없어요.");
      }
    }
  })();
}
const visiblePictures = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries)
      if (isIntersecting) {
        visiblePictures.unobserve(target);
        showImage(target, target.dataset.picture, true);
      }
  },
  { rootMargin: "200px" },
);
new MutationObserver((changes) => {
  for (const c of changes)
    for (const [nodes, add] of [
      [c.addedNodes, true],
      [c.removedNodes, false],
    ])
      for (const n of nodes)
        if (n.nodeType === 1) {
          const imgs = n.matches("img[data-picture]")
            ? [n]
            : n.querySelectorAll("img[data-picture]");
          for (const im of imgs)
            if (add) {
              if (im.hasAttribute("loading")) visiblePictures.observe(im);
              else showImage(im, im.dataset.picture);
            } else visiblePictures.unobserve(im);
        }
}).observe(document.body, { childList: true, subtree: true });
const Native = {
  load() {
    return localStorage.getItem("raum13");
  },
  save(json) {
    try {
      localStorage.setItem("raum13", json);
      return true;
    } catch {
      return false;
    }
  },
  size(id) {
    return sizes.get(id) ?? -1;
  },
  keys() {},
  ready() {},
  battery() {
    return "";
  },
  exit() {
    go(0);
  },
  releaseVolume() {
    activeVol = null;
  },
  clear() {
    library.transaction("thumb", "readwrite").objectStore("thumb").clear();
  },
  remove(id) {
    archives.delete(id);
    sizes.delete(id);
    const t = library.transaction(["files", "sizes", "thumb"], "readwrite");
    for (const n of ["files", "sizes"]) t.objectStore(n).delete(id);
    t.objectStore("thumb").delete(
      IDBKeyRange.bound("id=" + id + "&", "id=" + id + "&\uffff"),
    );
  },
  async importFile(id) {
    try {
      await persistFile(id, pendingFiles.get(id));
      imported(id, true);
    } catch {
      imported(id, false);
    } finally {
      pendingFiles.delete(id);
    }
  },
  pick(kind) {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = kind === "book";
    el.onchange = async () => {
      const files = [...el.files];
      el.remove();
      if (!files.length) return;
      if (kind === "restore") {
        try {
          if (files[0].size > 5000000) throw Error();
          const data = JSON.parse(await files[0].text());
          if (!Array.isArray(data.records)) throw Error();
          let count = 0;
          for (const b of books) {
            const item = data.records.find(
              (x) => x.name === b.name && x.bytes === sizes.get(b.id),
            );
            if (!item) continue;
            for (const k of ["part", "frac", "pct", "last"])
              if (Number.isFinite(item[k])) b[k] = item[k];
            if (typeof item.volume === "string") b.volume = item.volume;
            for (const k of ["marks", "notes"])
              if (Array.isArray(item[k]))
                b[k] = item[k].filter(
                  (m) =>
                    typeof m.text === "string" &&
                    Number.isFinite(m.part) &&
                    Number.isFinite(m.frac),
                );
            count++;
          }
          put();
          hide();
          draw();
          msg(count + "권의 독서 기록을 불러왔어요.");
        } catch {
          msg("라움 독서 기록 파일을 확인해 주세요.");
        }
        return;
      }
      pendingFiles.clear();
      offer(
        files.map((f) => {
          const id = crypto.randomUUID();
          pendingFiles.set(id, f);
          return { id, name: f.name, bytes: f.size };
        }),
        kind,
      );
    };
    el.hidden = true;
    el.id = "filePicker";
    document.getElementById("filePicker")?.remove();
    document.body.append(el);
    el.click();
  },
  backup() {
    const records = books.map(
      ({ id, name, part, frac, pct, last, volume, marks, notes }) => ({
        name,
        part,
        frac,
        pct,
        last,
        volume,
        marks,
        notes,
        bytes: sizes.get(id),
      }),
    );
    const a = document.createElement("a");
    a.download = "Raum-records.json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ records })], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) put();
});
window.addEventListener("pagehide", () => put());
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => (offline = true))
    .catch(() => {});

"use strict";
let chapters = [],
  pics = [],
  lines = [],
  part = 0,
  frac = 0,
  root,
  view,
  comic = false,
  scale = 1,
  loaded = false,
  stamp = 0;
const faces = new Map();
async function ensureFont(id) {
  if (!uuid(id))
    return ["Pret", "serif", "sans-serif"].includes(id) ? id : "Pret";
  if (!faces.has(id))
    faces.set(
      id,
      (async () => {
        const family = "RaumFont" + id.replace(/-/g, "");
        const r = await localRead(url(id) + "&mode=font");
        if (!r.ok) throw Error("font");
        const data = await r.arrayBuffer();
        const face = new FontFace(family, data);
        await face.load();
        document.fonts.add(face);
        return family;
      })(),
    );
  try {
    return await faces.get(id);
  } catch (e) {
    faces.delete(id);
    throw e;
  }
}
let volumes = [],
  volumeNo = -1;
function checkedList(list) {
  if (!Array.isArray(list))
    throw Error(list.error || "ZIP 목록을 읽지 못했어요.");
  return list;
}
function volumesIn(list) {
  return list
    .map((path, index) => ({
      path,
      index,
      title: path
        .split("/")
        .pop()
        .replace(/\.(zip|cbz)$/i, ""),
    }))
    .filter(
      (x) =>
        !/(^|\/)(__MACOSX|\.)/.test(x.path) && /\.(zip|cbz)$/i.test(x.path),
    )
    .sort((a, b) => natural(a.path, b.path));
}
function chooseVolume() {
  modal(
    "권 목록",
    volumes
      .map((v, i) =>
        btn(
          (cur.readVolumes?.includes(v.path)?"✓ ":"")+esc(v.title),
          "hide();switchVolume(" + i + ")",
          "wide " + (i === volumeNo ? "on" : ""),
        ),
      )
      .join(""),
  );
}
async function switchVolume(i, page = 0, pos = 0) {
  const b = cur,
    v = volumes[i];
  if (!b || !v) return;
  record();
  loaded = false;
  renderID++;
  const token = ++opening;
  reader.hidden = false;
  reader.style.background = "white";
  reader.style.color = "#24211e";
  reader.innerHTML =
    '<div class="empty"><b>' +
    esc(v.title) +
    " 여는 중…</b><p>" +
    btn("서재로 돌아가기", "leave()", "line") +
    "</p></div>";
  try {
    const r = await localRead(url(b.id) + "&mode=volume&v=" + v.index);
    if (!r.ok) throw Error("이 권을 열 수 없어요.");
    const list = checkedList(await r.json());
    if (token !== opening) return;
    const a = imageList(list);
    if (!a.length)
      throw Error(
        volumesIn(list).length
          ? "압축 파일이 한 단계 더 들어 있어요."
          : "이 권에서 읽을 이미지를 찾지 못했어요.",
      );
    volumeNo = i;
    b.volume = v.path;
    pics = a.map((n) => "@raum/" + v.index + "/" + n);
    await show(page < 0 ? pics.length - 1 : page, pos);
  } catch (e) {
    if (token !== opening) return;
    reader.innerHTML =
      '<div class="empty"><b>' +
      esc(v.title) +
      "</b><p>" +
      esc(e.message) +
      "</p>" +
      btn("권 목록", "chooseVolume()", "line") +
      btn("서재로 돌아가기", "leave()", "line") +
      "</div>";
  }
}
const names = async (b) => (await archive(b.id)).names,
  imageList = (list) =>
    list
      .filter(
        (x) =>
          !/(^|\/)(__MACOSX|\.)/.test(x) &&
          /\.(webp|jpe?g|jfif|gif|png|bmp)$/i.test(x),
      )
      .sort(natural);
const pathof = (from, ref) => {
  try {
    return decodeURIComponent(
      new URL(
        ref,
        "https://x/" + from.split("/").map(encodeURIComponent).join("/"),
      ).pathname.slice(1),
    );
  } catch (e) {
    return ref;
  }
};
async function content(b, n = "") {
  const r = await localRead(url(b.id, n));
  if (!r.ok) throw Error("파일을 열 수 없어요.");
  const buf = await r.arrayBuffer();
  try {
    return new TextDecoder((b.type === "TXT" && s.chars) || "utf-8", {
      fatal: true,
    }).decode(buf);
  } catch (e) {
    return new TextDecoder("euc-kr").decode(buf);
  }
}
const xml = (t) => new DOMParser().parseFromString(t, "application/xml");
const all = (d, t) => Array.from(d.getElementsByTagNameNS("*", t)),
  attr = (e, k) => (e && e.getAttribute(k)) || "";
async function epub(b, meta) {
  const container = xml(await content(b, "META-INF/container.xml"));
  const op = attr(all(container, "rootfile")[0], "full-path");
  if (!op) throw Error("EPUB 목차 경로를 읽지 못했어요.");
  const doc = xml(await content(b, op)),
    get = (t) => (all(doc, t)[0] || {}).textContent;
  const manifest = all(doc, "item"),
    byId = (id) => manifest.find((i) => attr(i, "id") === id),
    src = (i) => pathof(op, attr(i, "href"));
  if (meta) {
    b.title = get("title") || b.title;
    b.author = get("creator") || b.author;
    const cov =
      manifest.find((i) => attr(i, "properties").includes("cover-image")) ||
      byId(
        attr(
          all(doc, "meta").find((i) => attr(i, "name") === "cover"),
          "content",
        ),
      ) ||
      manifest.find((i) => /cover.*\.(jpe?g|png|webp)$/i.test(src(i)));
    if (cov) b.img = src(cov);
    return;
  }
  const items = all(doc, "itemref")
    .map((i) => byId(attr(i, "idref")))
    .filter((i) => i && !attr(i, "properties").includes("nav"));
  const toc =
    manifest.find((i) => attr(i, "properties").includes("nav")) ||
    manifest.find((i) => src(i).endsWith(".ncx"));
  const titles = new Map();
  if (toc)
    try {
      let path = src(toc),
        d = xml(await content(b, path));
      for (let a of all(d, "a").concat(all(d, "content"))) {
        const file = pathof(path, attr(a, "href") || attr(a, "src")),
          t =
            (a.localName === "a"
              ? a.textContent
              : (all(a.parentNode, "text")[0] || {}).textContent) || "";
        if (!titles.has(file)) titles.set(file, t.trim());
      }
    } catch (e) {}
  return items.map((x, i) => ({
    path: src(x),
    title: titles.get(src(x)) || "제 " + (i + 1) + "장",
  }));
}
const pattern =
  /^(?:프롤로그|에필로그|후일담|작가\s*후기|완결\s*후기|특별\s*외전|외전|번외|EP(?:isode)?\.?\s*\d+|#\s*\d+|[<〈\[(「【]?\s*(?:\d+\s*권\s*)?제?\s*\d{1,5}\s*[화장회편][>〉\])」】]?(?=\s|$|[.,!?:~(·-])|\d+[.)]\s*(?:외전|번외))/i;

let opening = 0;
const yieldUI = () => new Promise((r) => setTimeout(r, 0));
async function txt(b) {
  const turn = opening;
  const check = () => {
    if (turn !== opening || cur !== b) throw Error("취소됨");
  };
  let r = await localRead(url(b.id) + "&mode=text");
  if (!r.ok)
    throw Error("TXT를 열 수 없어요. 연결과 파일 크기를 확인해 주세요.");
  const buf = await r.arrayBuffer();
  check();
  const raw = new Uint8Array(buf);
  let encoding =
    s.chars ||
    (raw[0] === 255 && raw[1] === 254
      ? "utf-16le"
      : raw[0] === 254 && raw[1] === 255
        ? "utf-16be"
        : "utf-8");
  async function scan(enc, strict) {
    const decoder = new TextDecoder(enc, { fatal: strict });
    const ch = [],
      rows = [];
    let tail = "",
      total = 0,
      base = "처음부터",
      count = 1,
      clock = performance.now();
    function line(l) {
      let t = l.trim();
      let heading =
        t.length > 0 &&
        t.length < 100 &&
        (pattern.test(t) || (s.nums && /^\d{1,5}$/.test(t)));
      if (heading) {
        base = t;
        count = 1;
        total = 0;
        ch.push({ title: t, index: rows.length });
      } else if (!ch.length) {
        if (!t) return;
        ch.push({ title: base, index: 0, start: true });
      } else if (
        total >= 14000 ||
        rows.length - ch[ch.length - 1].index >= 450
      ) {
        count++;
        total = 0;
        ch.push({
          title: base + " · " + count,
          index: rows.length,
          start: true,
        });
      }
      rows.push(l);
      total += l.length + 1;
    }
    for (let i = 0; i < raw.length; i += 131072) {
      const end = Math.min(i + 131072, raw.length);
      const text =
        tail +
        decoder.decode(raw.subarray(i, end), { stream: end !== raw.length });
      const parts = text.split(/\r\n|\n|\r/);
      tail = parts.pop();
      if (end < raw.length && text.endsWith("\r")) {
        tail = parts.pop() + "\r";
      }
      if (end === raw.length) {
        parts.push(tail);
        tail = "";
      }
      if (tail.length > 16384) {
        parts.push(tail);
        tail = "";
      }
      for (let str of parts) {
        while (str.length > 16384) {
          let cut = 16384;
          if (/[\uD800-\uDBFF]/.test(str[cut - 1])) cut--;
          line(str.slice(0, cut));
          str = str.slice(cut);
        }
        line(str);
      }
      if (performance.now() - clock > 23) {
        if ($("loading"))
          $("loading").textContent =
            "목차 확인 중 · " + Math.floor((end * 100) / raw.length) + "%";
        await yieldUI();
        check();
        clock = performance.now();
      }
    }
    check();
    lines = rows;
    return ch;
  }
  try {
    return await scan(encoding, !s.chars && encoding === "utf-8");
  } catch (e) {
    check();
    if (!(e instanceof TypeError) || s.chars) throw e;
    return scan("euc-kr", false);
  }
}
function bodyTxt(i, plain = false) {
  let c = chapters[i],
    a = lines.slice(
      c.index + (c.start ? 0 : 1),
      chapters[i + 1] ? chapters[i + 1].index : undefined,
    );
  if (plain) return a.join("\n");
  let blank = false;
  return (
    (c.start ? "" : "<h3>" + esc(c.title) + "</h3>") +
    a
      .map((l) => {
        let t = esc(l.trim());
        if (!t) {
          if (blank && s.blank) return "";
          blank = true;
          return "<br>";
        }
        blank = false;
        if (s.markers && /^(\*\s*){3,}$/.test(t)) return "<h4>" + t + "</h4>";
        if (s.brackets) t = t.replace(/\([^()]+\)/g, "<small>$&</small>");
        return "<p>" + t + "</p>";
      })
      .join("")
  );
}
const styleBooks = new WeakMap();
function localStyle(text) {
  return text
    .replace(/@charset\s+[^;]*;/gi, "")
    .replace(/@font-face\s*\{[^}]*\}/gi, "")
    .replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, "none")
    .replace(/:root\b/g, "html")
    .replace(/:host(?:-context)?\b/g, ".raum-disabled");
}
async function bookStyles(book, path, text, seen) {
  const found =
    /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s;)]+))\s*\)?\s*([^;]*);/gi;
  let merged = "",
    end = 0,
    m;
  text = text.replace(/\/\*[\s\S]*?\*\//g, "");
  while ((m = found.exec(text))) {
    merged += text.slice(end, m.index);
    end = found.lastIndex;
    const ref = m[1] || m[2] || m[3];
    if (!/^(?:[a-z]+:|\/\/)/i.test(ref)) {
      const sub = await readStyle(book, pathof(path, ref), seen);
      merged += m[4].trim() ? "@media " + m[4] + "{" + sub + "}" : sub;
    }
  }
  return merged + text.slice(end);
}
async function readStyle(book, path, seen) {
  if (seen.has(path) || seen.size >= 32) return "";
  let cache = styleBooks.get(book);
  if (!cache) styleBooks.set(book, (cache = new Map()));
  if (!cache.has(path))
    cache.set(
      path,
      content(book, path).catch(() => ""),
    );
  return bookStyles(
    book,
    path,
    await cache.get(path),
    new Set([...seen, path]),
  );
}
function markup(text) {
  // XHTML self-closing script, title and container tags must not consume the remaining document.
  const d = xml(text);
  if (
    d.documentElement?.localName === "html" &&
    d.body &&
    !d.getElementsByTagName("parsererror").length
  )
    return d;
  return new DOMParser().parseFromString(
    text.replace(
      /<(script|span|div|p|a|section|style)\b([^<>]*?)\s*\/>/gi,
      "<$1$2></$1>",
    ),
    "text/html",
  );
}
async function renderEpub(c, target) {
  const b = cur,
    d = markup(await content(b, c.path)),
    original = s.css !== 2;
  let style = "";
  if (original) {
    for (const el of d.querySelectorAll("style,link")) {
      if (el.localName === "style")
        style +=
          "\n" + (await bookStyles(b, c.path, el.textContent, new Set()));
      else if (
        /\bstylesheet\b/i.test(el.getAttribute("rel") || "") &&
        el.getAttribute("href")
      ) {
        style +=
          "\n" +
          (await readStyle(
            b,
            pathof(c.path, el.getAttribute("href")),
            new Set(),
          ));
      }
    }
  }
  function attrs(el, n) {
    for (const a of n.attributes || [])
      if (
        /^(?:id|class|lang|dir|title|colspan|rowspan|data-[\w-]+)$/.test(a.name)
      )
        el.setAttribute(a.name, a.value);
    if (original) el.style.cssText = localStyle(n.getAttribute("style") || "");
    return el;
  }
  function copy(n) {
    if (n.nodeType === 3 || n.nodeType === 4)
      return document.createTextNode(n.data);
    if (
      n.nodeType !== 1 ||
      /^(script|iframe|style|form|link|object|embed|video|audio|template|meta|base|noscript|head)$/i.test(
        n.localName,
      )
    )
      return document.createTextNode("");
    let tag = n.localName.toLowerCase();
    if (tag === "img" || tag === "image") {
      const img = attrs(new Image(), n),
        ref =
          n.getAttribute("src") ||
          n.getAttribute("href") ||
          n.getAttribute("xlink:href");
      img.alt = n.getAttribute("alt") || "";
      if (ref) {
        if (/^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(ref))
          img.src = ref;
        else {
          showImage(img, url(b.id, pathof(c.path, ref)));
        }
      }
      return img;
    }
    const el = attrs(
      document.createElement(
        /^(body|article|section|aside|main|header|footer|h[1-6]|p|br|div|span|em|i|b|u|del|sup|sub|small|table|tr|td|th|tbody|thead|tfoot|blockquote|hr|ruby|rt|rp|ol|ul|li|dl|dt|dd|strong|figure|figcaption|pre|code|a|mark|center|address|q|cite|s|ins|wbr)$/.test(
          tag,
        )
          ? tag
          : "span",
      ),
      n,
    );
    if (tag === "a") {
      const ref = n.getAttribute("href");
      if (ref)
        el.onclick = (e) => {
          e.stopPropagation();
          const i = chapters.findIndex((x) => x.path === pathof(c.path, ref));
          if (i >= 0) show(i, 0, ref.split("#")[1]);
        };
    }
    for (const child of n.childNodes) el.appendChild(copy(child));
    return el;
  }
  const css = document.createElement("style");
  css.textContent =
    "html,body{display:block;margin:0;padding:0}" + localStyle(style);
  target.appendChild(css);
  const html = attrs(document.createElement("html"), d.documentElement);
  const body = copy(d.body);
  body.classList.add("epbody");
  html.appendChild(body);
  target.appendChild(html);
}
// Repair foregrounds that are indistinguishable from the reader theme, leaving styled boxes intact.
function readable(target) {
  const rgb = (c) => c.match(/[\d.]+/g)?.map(Number);
  const base = rgb(getComputedStyle(reader).backgroundColor);
  const light = (a) => 0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2];
  if (!base) return;
  const backgrounds = new Map();
  function bg(el) {
    if (!el) return base;
    if (backgrounds.has(el)) return backgrounds.get(el);
    const css = getComputedStyle(el),
      col = rgb(css.backgroundColor);
    const val =
      css.backgroundImage !== "none"
        ? null
        : col && col[3] !== 0
          ? col
          : bg(el.parentElement);
    backgrounds.set(el, val);
    return val;
  }
  for (const el of target.querySelectorAll("body,body *")) {
    if (
      !Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.data.trim())
    )
      continue;
    const cs = getComputedStyle(el),
      color = rgb(cs.color),
      back = bg(el);
    if (
      back &&
      color &&
      color[3] !== 0 &&
      Math.abs(light(color) - light(back)) < 35
    ) {
      el.style.setProperty(
        "color",
        light(back) > 135 ? "#222" : "#f7f7f7",
        "important",
      );
    }
  }
}
// Each spine item owns a shadow tree so its CSS and fragment IDs stay local.
async function beginFlow(v, seq, index, position, anchor, fam, original) {
  const vertical = !!s.scroll,
    axis = vertical ? "scrollTop" : "scrollLeft",
    extent = vertical ? "clientHeight" : "clientWidth";
  const valid = () => seq === renderID && view === v;
  const start = (h) => (vertical ? h.offsetTop : h.offsetLeft);
  const size = (h) => (vertical ? h.offsetHeight : h.offsetWidth);
  const page = v[extent],
    last = chapters.length - 1;
  v.style.overflowAnchor = "none";
  v.style.columnWidth = "auto";
  v.style.display = vertical ? "block" : "flex";
  v.style.alignItems = "flex-start";
  if (!vertical) v.style.height = v.clientHeight + "px";
  if (!page) return;

  async function add(n, before = false) {
    const h = document.createElement("div"),
      paper = document.createElement("div");
    h.chapter = n;
    h.style.cssText =
      "flex:none;display:flow-root;box-sizing:border-box;min-height:1px;width:" +
      v.clientWidth +
      "px";
    paper.style.cssText =
      "display:flow-root;overflow-wrap:anywhere;width:" + v.clientWidth + "px;";
    if (!vertical)
      paper.style.cssText +=
        "height:" +
        v.clientHeight +
        "px;column-fill:auto;column-gap:0;column-width:" +
        v.clientWidth +
        "px;";
    h.appendChild(paper);
    const target = paper.attachShadow({ mode: "open" });
    h.chapterRoot = target;

    try {
      if (cur.type === "TXT") target.innerHTML = bodyTxt(n);
      else await renderEpub(chapters[n], target);
    } catch (e) {
      target.textContent =
        "본문을 불러올 수 없어요. 목차에서 다른 장을 선택해 주세요.";
    }
    if (seq !== renderID) return;
    let css = document.createElement("style");
    css.textContent =
      "img{max-width:100%;max-height:" +
      v.clientHeight +
      "px;object-fit:contain}*{overflow-wrap:anywhere}" +
      (cur.type === "TXT" || s.css === 2
        ? "p{margin:0 0 " +
          s.para +
          "em;text-indent:" +
          s.indent +
          "em}h3,h4{color:" +
          s.accent +
          ";text-align:center;margin:2em 0 3em}h3{font-size:1.5em}small{font-size:85%;color:#777}"
        : "");
    if (original) {
      // Leave native book spacing alone unless the reader explicitly changed that property.
      const set = (el, k, val) => el.style.setProperty(k, val, "important");
      if (s.css === 1) {
        target
          .querySelectorAll(".epbody,p,li,blockquote,p span,p a")
          .forEach((el) => set(el, "font-family", fam + ",sans-serif"));
      }
      target.querySelectorAll("p").forEach((el) => {
        if (s.ep_lh != null) set(el, "line-height", s.ep_lh);
        if (s.ep_space != null) set(el, "letter-spacing", s.ep_space + "px");
        if (s.ep_indent != null) set(el, "text-indent", s.ep_indent + "em");
        if (s.ep_para != null) {
          set(el, "margin-top", "0");
          set(el, "margin-bottom", s.ep_para + "em");
        }
      });
    }
    css.textContent +=
      "html,body{height:auto!important;max-height:none!important;overflow:visible!important;max-width:100%!important;width:auto!important;position:static!important}html,body,body *{box-sizing:border-box;max-width:100%}body{column-count:auto!important;column-width:auto!important}img{max-width:100%!important;object-fit:contain}pre{white-space:pre-wrap}table{max-width:100%;overflow-wrap:anywhere}body>div,body>section,body>article{max-height:none;overflow:visible}body>:first-child{break-before:auto!important;page-break-before:auto!important}";
    target.appendChild(css);
    await Promise.all(Array.from(target.querySelectorAll("img")).map(imgReady));

    if (seq !== renderID) return;

    if (!valid()) return;
    const old = v.firstElementChild,
      prior = old ? start(old) : 0;
    if (before) v.prepend(h);
    else v.appendChild(h);
    if (original) readable(target);
    if (!vertical) {
      const pages = Math.max(1, Math.ceil((paper.scrollWidth - 1) / page));
      h.style.width = pages * page + "px";
    }
    if (before && old) v[axis] += start(old) - prior;
    return h;
  }
  const initial = await add(index);
  if (!valid()) return;
  root = initial.chapterRoot;
  const spot = anchor && root.getElementById(anchor);
  let offset = position * Math.max(0, size(initial) - (vertical ? 1 : page));
  if (spot) {
    const box = spot.getBoundingClientRect(),
      outer = v.getBoundingClientRect();
    offset = vertical ? box.top - outer.top : box.left - outer.left;
  }
  if (!vertical) offset = page * Math.round(offset / page);
  v.locate = () => {
    let h = v.firstElementChild;
    while (h.nextElementSibling && start(h.nextElementSibling) <= v[axis] + 0.5)
      h = h.nextElementSibling;
    v.endReached =
      vertical &&
      v.lastElementChild.chapter === last &&
      v.scrollTop + v.clientHeight >= v.scrollHeight - 1;
    if (v.endReached && (v.scrollTop > 0 || index === last))
      h = v.lastElementChild;
    part = h.chapter;
    root = h.chapterRoot;
    const distance = Math.max(1, size(h) - (vertical ? 1 : page));
    frac =
      v.endReached && h.chapter === last
        ? 1
        : Math.min(1, Math.max(0, (v[axis] - start(h)) / distance));
    v.localPage = 1 + Math.round((v[axis] - start(h)) / page);
    v.localTotal = Math.max(1, Math.round(size(h) / page));
  };
  let working = false;
  async function fill() {
    if (working || !valid()) return;
    working = true;
    try {
      for (let count = 0; valid() && count < 12; count++) {
        const first = v.firstElementChild,
          end = v.lastElementChild;
        if (end.chapter < last && start(end) + size(end) - v[axis] < page * 2.5)
          await add(end.chapter + 1);
        else if (first.chapter > 0 && v[axis] < page * 1.2)
          await add(first.chapter - 1, true);
        else break;
      }
      if (!valid()) return;
      while (v.childElementCount > 9) {
        const a = v.firstElementChild,
          z = v.lastElementChild;
        if (start(a) + size(a) < v[axis] - page * 2) {
          const x = v[axis] - size(a);
          a.remove();
          v[axis] = x;
        } else if (start(z) > v[axis] + page * 4) z.remove();
        else break;
      }
    } finally {
      working = false;
    }
  }
  v.fill = fill;
  if (vertical && index < last && size(initial) - offset < page) {
    while (
      valid() &&
      v.lastElementChild.chapter < last &&
      v.scrollHeight < offset + page + 1 &&
      v.childElementCount < 12
    )
      await add(v.lastElementChild.chapter + 1);
  }
  if (!valid()) return;
  v[axis] = offset;
  v.onscroll = () => {
    if (valid() && loaded) {
      record();
      fill();
    }
  };
  fill();
}
function pos() {
  return { part, frac };
}
function scrollMode() {
  return comic ? cur.web : s.scroll;
}
function area() {
  return scrollMode()
    ? view.scrollHeight - view.clientHeight
    : view.scrollWidth - view.clientWidth;
}
function band(prefix) {
  let total = Math.max(1, Math.round(view.scrollWidth / view.clientWidth)),
    now = 1 + Math.round(view.scrollLeft / view.clientWidth);
  const labels = {
    "책 제목": cur.title,
    회차: chapters[part].title,
    시계: new Date().toTimeString().slice(0, 5),
    배터리: N.battery() + "%",
    쪽수: s.scroll
      ? part + 1 + " / " + chapters.length + " 장"
      : (view.localPage || now) + " / " + (view.localTotal || total) + " 쪽",
    진행률: cur.pct + "%",
  };
  return ["L", "C", "R"]
    .map((x) => "<span>" + esc(labels[s[prefix + x]]) + "</span>")
    .join("");
}
function record() {
  if (!cur || !loaded) return;
  if (!comic && view.locate) view.locate();
  cur.part = part;
  cur.frac = frac;
  let len = comic ? pics.length : chapters.length;
  cur.pct = Math.min(
    100,
    Math.max(
      1,
      Math.round(
        (100 *
          (part +
            (comic && !cur.web
              ? 1
              : !comic && !s.scroll && view.localTotal === 1
                ? 1
                : frac))) /
          len,
      ),
    ),
  );
  if(comic && volumes.length && volumes[volumeNo] && (
    cur.web ? (+view.firstChild.lastChild.dataset.index===len-1 && view.scrollTop+view.clientHeight>=view.scrollHeight-2)
    : part+((cur.double&&(!cur.solo||part!==0))?2:1)>=len)){
    cur.readVolumes ||= [];
    if(!cur.readVolumes.includes(volumes[volumeNo].path))cur.readVolumes.push(volumes[volumeNo].path);
  }
  if (volumes.length)
    cur.pct = Math.max(
      1,
      Math.min(
        volumeNo === volumes.length - 1 ? 100 : 99,
        Math.round((volumeNo * 100 + cur.pct) / volumes.length),
      ),
    );
  if (!comic) {
    if ($("band")) $("band").innerHTML = band("bot");
    if ($("upper")) $("upper").innerHTML = band("top");
  }
  clearTimeout(stamp);
  stamp = setTimeout(put, 350);
}
async function read(id) {
  if (cur) leave();
  let b = book(id);
  let token = ++opening;
  if (N.size(id) < 0) {
    details(id);
    msg("파일 앱에서 책을 다시 추가해 주세요.");
    return;
  }
  clearTimeout(timer);
  $("toast").hidden = true;
  cur = b;
  if (b.type === "TXT") {
    reader.hidden = false;
    reader.style.background = "white";
    reader.style.color = "#24211e";
    reader.innerHTML =
      '<div class="empty"><b id="loading">TXT 읽는 중…</b><p>' +
      btn("서재로 돌아가기", "leave()", "line") +
      "</p></div>";
    await yieldUI();
    if (token !== opening) return;
  }
  comic = b.type === "ZIP";
  b.last = Date.now();
  scale = 1;
  if (comic)
    for (let k of ["web", "rtl", "double", "fit", "trim", "solo", "nextVol"])
      if (b[k] == null) b[k] = s[k];
  try {
    if (comic) {
      const list = await names(b);
      if (token !== opening) return;
      volumes = orderedParts(b,list);
      b.volCount=volumes.length;
      if (volumes.length) {
        if (b.nextVol == null) b.nextVol = true;
        app.hidden = true;
        syncKeys();
        const i = volumes.findIndex((v) => v.path === b.volume);
        return switchVolume(
          Math.max(0, i),
          i < 0 ? 0 : b.part || 0,
          i < 0 ? 0 : b.frac || 0,
        );
      }
      pics = imageList(list);
      if (!pics.length)
        throw Error("읽을 이미지가 없어요. ZIP 형식을 확인해 주세요.");
    } else {
      let list = b.type === "TXT" ? await txt(b) : await epub(b, false);
      if (token !== opening) return;
      chapters = list;
      if (!chapters.length) throw Error("읽을 본문이 없어요.");
    }
    app.hidden = true;
    reader.hidden = false;
    syncKeys();
    await show(b.part || 0, b.frac || 0);
  } catch (e) {
    if (token !== opening) return;
    leave();
    msg(e.message || "파일을 열 수 없어요.");
  }
}
function leave() {
  opening++;
  renderID++;
  record();
  put();
  if (volumes.length && cur && N.releaseVolume) N.releaseVolume(cur.id);
  volumes = [];
  volumeNo = -1;
  cur = null;
  loaded = false;
  finishLight();
  reader.classList.remove("paging");
  reader.hidden = true;
  if(lightBridge)lightBridge.set(-1);
  reader.innerHTML = "";
  app.hidden = false;
  root = null;
  view = null;
  lines = [];
  chapters = [];
  pics = [];
  syncKeys();
  draw();
}
function toggleTools() {
  let t = $("tools");
  t.hidden = !t.hidden;
  if (t.hidden) return;
  let max = (comic ? pics : chapters).length - 1;
  t.innerHTML =
    "<header>" +
    btn(ico("뒤로"), "leave()") +
    '<span class="grow">' +
    esc(volumes.length ? volumes[volumeNo].title : "") +
    "</span>" +
    (volumes.length ? btn("권 목록", "chooseVolume()") : "") +
    (comic ? "" : btn(ico("검색"), "searchPanel()")) +
    btn("☆", "mark(false)") +
    '</header><div class="bottom"><div class="bar">' +
    btn("‹", "jump(-1)") +
    "<input type=range min=0 max=" +
    max +
    " value=" +
    part +
    ' class="grow" onchange="show(+this.value,0)"><small>' +
    (part + 1) +
    " / " +
    (max + 1) +
    "</small>" +
    btn("›", "jump(1)") +
    '</div><div class="bar">' +
    btn(comic ? "미리보기" : "목차", "toc()") +
    btn("책갈피", "records(false)") +
    (comic ? btn("표지","currentArt()") : btn("노트", "records(true)") + btn("글꼴", "options(0)")) +
    btn("설정", "options(1)") +
    "</div></div>";
}
const lightBridge = window.RaumLight;
let lightDrag, lightTimer;
function lightLevel() {
  return Math.min(100,Math.max(4,s.lightLevel == null ?
    (lightBridge ? lightBridge.current() : 100) : s.lightLevel));
}
function paintLight(showValue=false) {
  const enabled = !reader.hidden && s.edgeLight && s.lightLevel != null;
  const level = enabled ? lightLevel() : -1;
  if (lightBridge) lightBridge.set(level);
  let shade=$("lightShade");
  if(!shade){
    shade=document.createElement("div");
    shade.id="lightShade";
    shade.style.cssText="position:absolute;inset:0;pointer-events:none;z-index:2";
    reader.appendChild(shade);
  }
  shade.hidden=!!lightBridge || level<0 || level===100;
  shade.style.backgroundColor="rgba(0,0,0,"+(.84*(1-Math.max(0,level)/100))+")";
  if (!showValue) return;
  let badge=$("lightBadge");
  if(!badge){
    badge=document.createElement("div");
    badge.id="lightBadge";
    badge.style.cssText="position:absolute;left:50%;top:40%;transform:translateX(-50%);padding:10px 16px;font:600 16px Pret,sans-serif;background:rgba(0,0,0,.73);color:white;border:0;border-radius:12px;pointer-events:none;z-index:4";
    reader.appendChild(badge);
  }
  badge.textContent="☀  "+level+"%";
  clearTimeout(lightTimer);
}
function finishLight(e){
  const drag=lightDrag;
  lightDrag=null;
  if(!drag || !drag.active)return;
  if(e){
    e.stopImmediatePropagation();
    if(e.cancelable)e.preventDefault();
  }
  lightTimer=setTimeout(()=>{const b=$("lightBadge");if(b)b.remove();},550);
  put();
}
reader.addEventListener("touchstart",e=>{
  finishLight();
  if(!s.edgeLight || !loaded || !layer.hidden || !$("tools") || !$("tools").hidden ||
     e.touches.length!==1 || scale>1 || (window.visualViewport && visualViewport.scale>1.02))return;
  const t=e.touches[0];
  if (!cur || !view || scrollMode() ||
      (comic && cur.fit && view.scrollHeight>view.clientHeight+2)) return;
  lightDrag={x:t.clientX,y:t.clientY,id:t.identifier};
},{capture:true,passive:true});
reader.addEventListener("touchmove",e=>{
  const d=lightDrag;
  if(!d)return;
  const t=e.touches[0];
  if(!cur || scrollMode() || e.touches.length!==1 || t.identifier!==d.id){finishLight();return;}
  const dx=Math.abs(t.clientX-d.x), dy=d.y-t.clientY;
  if(!d.active){
    // Cancel Safari's pull gesture on the first vertical movement.
    if(e.cancelable && Math.abs(dy)>dx)e.preventDefault();
    if(dx>5 && dx>=Math.abs(dy)){lightDrag=null;return;}
    if(Math.abs(dy)<6 || Math.abs(dy)<dx*1.25)return;
    d.active=true;
    d.base=lightLevel();
  }
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation();
  const raw=d.base+dy*150/innerHeight;
  const value=Math.min(100,Math.max(4,Math.round(raw)));
  if(raw>100 || raw<4){d.base=value;d.y=t.clientY;}
  if(value!==s.lightLevel || !$("lightBadge")){
    s.lightLevel=value;
    paintLight(true);
  }
},{capture:true,passive:false});
reader.addEventListener("touchend",finishLight,{capture:true,passive:false});
reader.addEventListener("touchcancel",()=>finishLight(),true);

async function show(i, p = 0, anchor) {
  if (!cur) return;
  finishLight();
  const seq = ++renderID;
  loaded = false;
  part = Math.max(0, Math.min(i, (comic ? pics : chapters).length - 1));
  frac = p;
  reader.style.background = comic ? "#fff" : s.theme;
  reader.style.color = s.ink;
  reader.innerHTML =
    (!comic && s.showTop
      ? '<div id=upper class="band" style="top:6px"><span></span><span></span><span>' +
        esc(chapters[part].title) +
        "</span></div>"
      : "") +
    "<div id=paper></div>" +
    (!comic && s.showBottom
      ? '<div class="band" style="bottom:6px" id=band></div>'
      : "") +
    "<div id=tools hidden></div>";
  paintLight();
  view = $("paper");
  let v = view;
  reader.classList.toggle("paging", !scrollMode() && scale===1 && !(comic && cur.fit));
  let x0, y0, when;
  let bottomAtStart = false;
  v.ontouchstart = (e) => {
    bottomAtStart =
      comic && cur.web && v.scrollHeight - v.clientHeight - v.scrollTop < 3;
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
    when = Date.now();
  };
  v.ontouchend = (e) => {
    if (e.changedTouches.length !== 1 || e.touches.length || scale > 1) return;
    let dx = e.changedTouches[0].clientX - x0,
      dy = e.changedTouches[0].clientY - y0;
    if (
      comic &&
      cur.web &&
      dy < -35 &&
      Math.abs(dy) > Math.abs(dx) &&
      bottomAtStart &&
      v.scrollTop + v.clientHeight >= v.scrollHeight - 3 &&
      +v.firstChild.lastChild.dataset.index === pics.length - 1
    ) {
      move(1);
      return;
    }
    if (
      !scrollMode() &&
      Math.abs(dx) > 48 &&
      Math.abs(dx) > Math.abs(dy) * 1.5
    ) {
      if (e.cancelable) e.preventDefault();
      move(dx > 0 ? -1 : 1);
    }
  };
  v.onclick = (e) => {
    if (Date.now() - when > 500 && e.detail && when && Date.now() - when < 1500)
      return;
    if (!window.getSelection().isCollapsed) return;
    const x = e.clientX / innerWidth;
    if (!$("tools").hidden || (x > 0.33 && x < 0.67) || scale > 1)
      toggleTools();
    else move((x > 0.5 ? 1 : -1) * (s.mirror ? -1 : 1));
  };
  v.onscroll = () => {
    if (seq === renderID) record();
  };
  if (comic) {
    v.className = "comic";
    if (cur.web) {
      let col = document.createElement("div");
      v.appendChild(col);
      for (
        let j = Math.max(0, part - 1);
        j < Math.min(pics.length, part + 3);
        j++
      ) {
        let im = new Image();
        im.style.width = "100%";
        im.dataset.index = j;
        showImage(im, url(cur.id, pics[j]) + "&mode=page");
        col.appendChild(im);
      }
      let list = Array.from(col.children);
      await Promise.all(list.map(imgReady));
      if (seq !== renderID) return;
      let current = list.find((x) => +x.dataset.index === part);
      v.scrollTop = current.offsetTop + p * current.offsetHeight;
      v.style.overflowAnchor = "none";
      let previousY = v.scrollTop;
      v.onscroll = () => {
        if (!loaded || seq !== renderID) return;
        const forward = v.scrollTop > previousY + 0.1;
        previousY = v.scrollTop;
        let item =
          Array.from(col.children)
            .reverse()
            .find((x) => x.offsetTop <= v.scrollTop + 2) || col.firstChild;
        part = +item.dataset.index;
        frac = Math.max(
          0,
          (v.scrollTop - item.offsetTop) / Math.max(1, item.offsetHeight),
        );
        record();
        if (
          forward &&
          cur.nextVol !== false &&
          (volumeNo + 1 < volumes.length || cur.series) &&
          +col.lastChild.dataset.index === pics.length - 1 &&
          col.lastChild.complete &&
          col.lastChild.naturalWidth &&
          v.scrollTop + v.clientHeight >= v.scrollHeight - 1
        ) {
          return jump(pics.length);
        }
        let end = +col.lastChild.dataset.index,
          first = +col.firstChild.dataset.index;
        if (
          v.scrollHeight - v.scrollTop < 2 * v.clientHeight &&
          end + 1 < pics.length
        ) {
          let im = new Image();
          im.style.width = "100%";
          im.dataset.index = end + 1;
          showImage(im, url(cur.id, pics[end + 1]) + "&mode=page");
          col.appendChild(im);
          im.onload = () => {
            while (
              col.children.length > 6 &&
              +col.firstChild.dataset.index < part - 1
            ) {
              let h = col.firstChild.offsetHeight;
              col.firstChild.remove();
              v.scrollTop -= h;
            }
          };
        } else if (v.scrollTop < 100 && first > 0) {
          let im = new Image();
          im.style.width = "100%";
          im.dataset.index = first - 1;
          showImage(im, url(cur.id, pics[first - 1]) + "&mode=page");
          col.prepend(im);
          im.onload = () => {
            v.scrollTop += im.offsetHeight;
            if (col.children.length > 6) col.lastChild.remove();
          };
        }
      };
    } else {
      let two =
        cur.double && (!cur.solo || part !== 0) && part + 1 < pics.length;
      v.innerHTML =
        '<div style="display:flex;flex-direction:' +
        (cur.rtl ? "row-reverse" : "row") +
        ";width:" +
        100 * scale +
        "%;height:" +
        100 * scale +
        '%">' +
        pics
          .slice(part, part + (two ? 2 : 1))
          .map(
            (n) =>
              '<img style="width:' +
              (two ? 50 : 100) +
              "%;" +
              (cur.fit
                ? "height:auto;align-self:flex-start"
                : "height:100%;object-fit:contain") +
              '" data-picture="' +
              esc(url(cur.id, n) + "&mode=" + (cur.trim ? "trim" : "page")) +
              '">',
          )
          .join("") +
        "</div>";
      let timerClick;
      const oneClick = v.onclick;
      v.onclick = (e) => {
        clearTimeout(timerClick);
        timerClick = setTimeout(() => {
          if (v === view && cur) oneClick(e);
        }, 235);
      };
      v.ondblclick = () => {
        clearTimeout(timerClick);
        scale = scale === 1 ? 2 : 1;
        show(part);
      };
    }
  } else {
    let scroll = s.scroll;
    v.className = scroll ? "scroll" : "";
    v.style.cssText =
      "top:calc(" +
      s.vertical +
      "% + " +
      (s.showTop ? 20 : 0) +
      "px);bottom:calc(" +
      s.vertical +
      "% + " +
      (s.showBottom ? 20 : 0) +
      "px);left:" +
      s.margin +
      "%;right:" +
      s.margin +
      "%;font-size:" +
      s.size +
      "px;line-height:" +
      s.lh +
      ";letter-spacing:" +
      s.space +
      "px;" +
      (scroll
        ? ""
        : "column-fill:auto;column-gap:0;column-width:" +
          Math.round(innerWidth * (1 - (2 * s.margin) / 100)) +
          "px;");
    v.style.columnWidth = scroll ? "auto" : v.clientWidth + "px";
    const original = cur.type === "EPUB" && s.css !== 2;
    if (original) {
      v.style.lineHeight = s.ep_lh == null ? "normal" : s.ep_lh;
      v.style.letterSpacing = s.ep_space == null ? "normal" : s.ep_space + "px";
    }
    let fam = "Pret";
    try {
      fam = await ensureFont(s.font);
    } catch (e) {
      if (seq === renderID) msg("글꼴을 읽을 수 없어 프리텐다드로 표시해요.");
    }
    if (seq !== renderID) return;
    v.style.fontFamily = fam + ",sans-serif";
    v.style.fontWeight = s.weight;
    if (document.fonts)
      await document.fonts
        .load(s.weight + " " + s.size + "px " + fam, "한글")
        .catch(() => {});
    if (seq !== renderID) return;
    await beginFlow(v, seq, part, p, anchor, fam, original);
    if (seq !== renderID) return;
  }
  loaded = true;
  record();
}
function imgReady(x) {
  if (x._loaded) return x._loaded;
  return x.complete
    ? Promise.resolve()
    : new Promise((r) => {
        x.onload = x.onerror = r;
      });
}
function jump(d) {
  if (part + d < 0) {
    if (volumeNo > 0) return switchVolume(volumeNo - 1, -1);
    msg("처음이에요.");
    return;
  }
  if (part + d >= (comic ? pics : chapters).length) {
    if (volumeNo + 1 < volumes.length) {
      if (cur.nextVol === false) return chooseVolume();
      return switchVolume(volumeNo + 1);
    }
    cur.done = true;
    cur.pct = 100;
    put();
    if (comic && cur.nextVol !== false && cur.series) {
      let a = books
          .filter(
            (b) => !b.trash && b.type === "ZIP" && b.series === cur.series,
          )
          .sort(compareBook),
        b = a[a.indexOf(cur) + 1];
      if (b) {
        read(b.id);
        return;
      }
    }
    msg("마지막이에요.");
    return;
  }
  show(part + d, 0);
}
function move(d, key = false) {
  if (!loaded) return;
  if (comic && cur.rtl && !key && !cur.web) d = -d;
  if (!$("tools").hidden) $("tools").hidden = true;
  let scroll = scrollMode() || (comic && cur.fit),
    k = scroll ? "scrollTop" : "scrollLeft",
    step = scroll ? (view.clientHeight * s.scrollStep) / 100 : view.clientWidth;
  if (
    (!comic || cur.web || cur.fit) &&
    (d > 0
      ? view[k] < (scroll ? view.scrollHeight - view.clientHeight : area()) - 2
      : view[k] > 1)
  ) {
    view[k] += step * d;
    if (view.fill) view.fill();
    record();
    return;
  }
  if (comic && cur.web) {
    if (d > 0 && +view.firstChild.lastChild.dataset.index === pics.length - 1) {
      return jump(pics.length);
    }
    if (d < 0 && +view.firstChild.firstChild.dataset.index === 0) {
      return jump(-pics.length);
    }
  }
  if (comic) {
    let delta =
      cur.double &&
      !cur.web &&
      !(cur.solo && (part === 0 || (part === 1 && d < 0)))
        ? 2
        : 1;
    jump(d * delta);
  } else if (d < 0 && part) return show(part - 1, 1);
  else if (d > 0 && view.lastElementChild.chapter < chapters.length - 1)
    return show(view.lastElementChild.chapter + 1, 0);
  else return jump(d > 0 ? chapters.length : -chapters.length);
}

function toc() {
  let a = comic ? pics : chapters;
  modal(
    comic ? "페이지 미리보기" : "목차",
    '<input class=wide placeholder="번호 또는 제목 검색" oninput="tocList(this.value)"><div id=list></div>',
  );
  tocList("");
}
function tocList(q) {
  let a = comic ? pics : chapters;
  $("list").innerHTML =
    '<div class="' +
    (comic ? "grid" : "") +
    '">' +
    a
      .map((c, i) => {
        let label = comic
          ? String(i + 1)
          : (cur.edits && cur.edits[i]) || c.title;
        if (q && !label.includes(q)) return "";
        return comic
          ? btn(
              '<div class=cover><img loading=lazy data-picture="' +
                esc(url(cur.id, c) + "&mode=small") +
                '"></div>' +
                (i + 1),
              "hide();show(" + i + ")",
              i === part ? "on" : "",
            )
          : '<div class="row ' +
              (i === part ? "on" : "") +
              '">' +
              btn(esc(label), "hide();show(" + i + ")", "grow") +
              (cur.type === "TXT" ? btn("✎", "renameChapter(" + i + ")") : "") +
              "</div>";
      })
      .join("") +
    "</div>";
  if (!q && $("list").querySelector(".on"))
    $("list").querySelector(".on").scrollIntoView({ block: "center" });
}
function renameChapter(i) {
  let v = prompt("목차 이름", chapters[i].title);
  if (v) {
    cur.edits = cur.edits || {};
    cur.edits[i] = v;
    put();
    tocList("");
  }
}
function mark(note) {
  let text = note
    ? prompt("독서 노트")
    : comic
      ? (volumes.length ? volumes[volumeNo].title + " · " : "") +
        (part + 1) +
        "쪽"
      : chapters[part].title;
  if (text) {
    cur[note ? "notes" : "marks"].unshift({
      part,
      frac,
      text,
      volume: cur.volume,
    });
    put();
    msg("저장했어요.");
  }
}
function openRecord(n, i) {
  const m = cur[n ? "notes" : "marks"][i];
  hide();
  const v = volumes.findIndex((x) => x.path === m.volume);
  if (v >= 0 && volumeNo !== v) return switchVolume(v, m.part, m.frac);
  show(m.part, m.frac);
}
function records(n) {
  let key = n ? "notes" : "marks";
  modal(
    n ? "독서 노트" : "책갈피",
    btn(
      n ? "＋ 노트 작성" : "＋ 현재 위치 저장",
      "mark(" + n + ");records(" + n + ")",
      "wide line",
    ) +
      cur[key]
        .map(
          (m, i) =>
            '<div class="row">' +
            btn(
              esc(m.text) +
                "<br><small>" +
                (m.part + 1) +
                (comic ? "쪽" : "장") +
                "</small>",
              "openRecord(" + n + "," + i + ")",
              "grow",
            ) +
            btn(
              "삭제",
              "cur." + key + ".splice(" + i + ",1);put();records(" + n + ")",
            ),
        )
        .join(""),
  );
}
function searchPanel() {
  modal(
    "본문 검색",
    '<form class="row" onsubmit="event.preventDefault();findText()"><input id=needle class=grow><button>검색</button></form><div id=results></div>',
  );
}
async function findText() {
  let q = $("needle").value,
    out = $("results"),
    b = cur;
  out.innerHTML = "";
  if (!q) return;
  for (let i = 0; i < chapters.length; i++) {
    if (layer.hidden || b !== cur || out !== $("results")) break;
    let c = chapters[i],
      txt =
        b.type === "TXT"
          ? bodyTxt(i, true)
          : markup(await content(b, c.path)).body.textContent;
    let j = txt.indexOf(q);
    if (j >= 0) {
      let el = document.createElement("button");
      el.innerHTML =
        esc(c.title) +
        "<br><small>" +
        esc(txt.slice(Math.max(0, j - 22), j)) +
        "<mark>" +
        esc(q) +
        "</mark>" +
        esc(txt.slice(j + q.length, j + q.length + 28)) +
        "</small>";
      el.className = "wide";
      el.onclick = async () => {
        hide();
        await show(i);
        let walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
          t;
        while ((t = walk.nextNode())) {
          if (t.parentNode.tagName === "STYLE") continue;
          let idx = t.data.indexOf(q);
          if (idx < 0) continue;
          let range = new Range();
          range.setStart(t, idx);
          range.setEnd(t, idx + q.length);
          let m = document.createElement("mark");
          range.surroundContents(m);
          let r = m.getBoundingClientRect(),
            v = view.getBoundingClientRect();
          if (s.scroll) view.scrollTop += r.top - v.top;
          else
            view.scrollLeft +=
              Math.floor((r.left - v.left) / view.clientWidth) *
              view.clientWidth;
          break;
        }
      };
      out.appendChild(el);
    }
  }
  if (!out.childNodes.length) out.textContent = "검색 결과가 없어요.";
}
function fontList() {
  return [
    ["Pret", "프리텐다드"],
    ["sans-serif", "기기 고딕"],
    ["serif", "명조"],
    ...db.fonts.map((f) => [f.id, f.name]),
  ];
}
function fontOptions() {
  return choice(
    "본문 글꼴",
    "font",
    fontList(),
    "if(s.css===0){s.css=1;put()}",
  );
}
function preview() {
  put();
  if (cur && !comic) return show(part, frac);
}
async function selectFont(i) {
  const id = fontList()[i][0];
  try {
    await ensureFont(id);
  } catch (e) {
    msg("글꼴을 열 수 없어요. 파일을 다시 추가해 주세요.");
    return;
  }
  s.font = id;
  if (s.css === 0) s.css = 1;
  options(0);
  await preview();
}
function setSize(delta) {
  s.size = Math.min(40, Math.max(12, s.size + delta));
  $("sizeValue").textContent = s.size;
  return preview();
}
function typeOptions() {
  const name = fontList().find((f) => f[0] === s.font);
  const bookStyle = (cur && cur.type) === "EPUB" && s.css === 0;
  return (
    '<div class="swatches">' +
    ["#ffffff", "#fffbf4", "#eee7da", "#dce7dd", "#373b40", "#181818"]
      .map((c, i) =>
        btn(
          '<span style="background:' + c + '"></span>',
          "palette(" + i + ")",
          s.theme === c ? "selected" : "",
        ),
      )
      .join("") +
    btn("색상 ›", "options(4)") +
    "</div>" +
    row(
      "글꼴",
      "options(2)",
      bookStyle ? "책 원본" : esc(name ? name[1] : "프리텐다드"),
    ) +
    '<div class="row"><span class="grow">글자 크기　<small id="sizeValue">' +
    s.size +
    '</small></span><div class="steps">' +
    btn("−", "setSize(-1)") +
    btn("＋", "setSize(1)") +
    "</div></div>" +
    row(
      "문단 설정",
      "options(3)",
      (cur && cur.type) === "EPUB" &&
        s.css !== 2 &&
        spacing.every(([k]) => s["ep_" + k] == null)
        ? "원본"
        : "",
    ) +
    row(
      "여백 설정",
      "options(7)",
      "좌우 " + s.margin + "% · 상하 " + s.vertical + "%",
    )
  );
}
function palette(i) {
  s.theme = ["#ffffff", "#fffbf4", "#eee7da", "#dce7dd", "#373b40", "#181818"][
    i
  ];
  s.ink = i < 4 ? "#24211e" : "#f2f2ef";
  options(0);
  return preview();
}
const spacing = [
  ["lh", "줄 간격", [1.2, 1.4, 1.5, 1.6, 1.75, 1.9, 2, 2.3]],
  ["para", "문단 간격", [0, 0.3, 0.5, 0.8, 1, 1.5, 2]],
  ["indent", "첫 줄 들여쓰기", [0, 0.5, 0.7, 1, 1.5]],
  ["space", "자간", [-1, -0.5, 0, 0.5, 1, 2]],
];
function resetSpacing() {
  s.css = 1;
  for (const [k] of spacing) s["ep_" + k] = null;
  options(3);
  return preview();
}
function paragraphs() {
  const ep = (cur && cur.type) !== "TXT";
  const original = ep && s.css !== 2;
  return (
    (ep
      ? choice(
          "EPUB 서식",
          "css",
          [
            [1, "원본 + 내 글꼴"],
            [0, "책 원본"],
            [2, "사용자 서식"],
          ],
          "options(3);preview()",
        )
      : "") +
    (original
      ? btn("문단 전체를 원본으로", "resetSpacing()", "wide line")
      : "") +
    spacing
      .map(([k, label, a]) =>
        choice(
          label,
          original ? "ep_" + k : k,
          original ? [[null, "원본"], ...a] : a,
          "preview()",
        ),
      )
      .join("") +
    (!cur && original
      ? "<h3>TXT</h3>" +
        spacing
          .map(([k, label, a]) => choice(label, k, a, "preview()"))
          .join("")
      : "")
  );
}
function txtOptions() {
  return (
    "<h3>TXT</h3>" +
    check("숫자만 있는 제목 인식", "nums") +
    check("장면 전환 기호 가운데 정렬", "markers") +
    check("괄호 주석 작게 표시", "brackets") +
    check("연속 빈 줄 정리", "blank") +
    choice("문자 인코딩", "chars", [
      [0, "자동"],
      ["utf-8", "UTF-8"],
      ["euc-kr", "한글 CP949"],
      ["utf-16le", "UTF-16LE"],
    ])
  );
}
function comicOptions(o) {
  return (
    check("웹툰 세로 스크롤", "web", o) +
    check("오른쪽에서 왼쪽으로 읽기", "rtl", o) +
    check("두 쪽 보기", "double", o) +
    check("표지는 한 쪽", "solo", o) +
    check("너비 맞춤", "fit", o) +
    check("다음 권 자동 연결", "nextVol", o)
  );
}
function options(type) {
  if (cur && comic) {
    modal(
      "만화 설정",
      comicOptions("cur") + btn("적용", "applyOptions()", "primary wide"),
    );
    return;
  }
  const titles = [
    "글꼴과 문단",
    "독서 설정",
    "글꼴",
    "문단 설정",
    "색상 설정",
    "화면 정보",
    "TXT 설정",
    "여백 설정",
  ];
  let h = "";
  if (type === 0) h = typeOptions();
  if (type === 1)
    h =
      row("글꼴과 문단", "options(0)") +
      row("화면 정보", "options(5)") +
      check("세로 스크롤", "scroll", "s", "preview()") +
      check("터치 좌우 바꾸기", "mirror") +
      (cur.type === "TXT" ? row("TXT 설정", "options(6)") : "");
  if (type === 2)
    h =
      choice(
        "굵기",
        "weight",
        [
          [400, "보통"],
          [700, "굵게"],
        ],
        "preview()",
      ) +
      fontList()
        .map(([id, n], i) =>
          btn(
            (id === s.font ? "✓　" : "") + esc(n),
            "selectFont(" + i + ")",
            "wide " + (id === s.font ? "on" : ""),
          ),
        )
        .join("") +
      btn("＋ 사용자 글꼴 추가 · TTF / OTF", "N.pick('font')", "line wide");
  if (type === 3) h = paragraphs();
  if (type === 4)
    h = [
      ["theme", "배경색"],
      ["ink", "글자색"],
      ["accent", "제목 색상"],
    ]
      .map(
        ([k, l]) =>
          "<label class=row><span class=grow>" +
          l +
          '</span><input type=color value="' +
          esc(s[k]) +
          '" onchange="s.' +
          k +
          '=this.value;preview()"></label>',
      )
      .join("");
  if (type === 5)
    h =
      check("상단 제목 표시", "showTop", "s", "preview()") +
      check("하단 정보 표시", "showBottom", "s", "preview()") +
      positionOptions();
  if (type === 6)
    h =
      txtOptions() + (cur ? btn("적용", "applyOptions()", "primary wide") : "");
  if (type === 7)
    h =
      choice("좌우 여백 (%)", "margin", [2, 4, 6, 8, 10, 12], "preview()") +
      choice(
        "상하 여백 (%)",
        "vertical",
        [1, 2, 3, 4, 5, 6, 8, 10],
        "preview()",
      );
  modal(titles[type], h);
  const section = layer.firstChild;
  section.className = "readingPrefs";
  if (type > 1) {
    const goBack = !cur
      ? "prefs(2)"
      : type === 5 || type === 6
        ? "options(1)"
        : "options(0)";
    section.firstChild.insertAdjacentHTML(
      "afterbegin",
      btn("‹", goBack, "prev"),
    );
  }
  if (type === 5) section.onchange = () => preview();
}
async function applyOptions() {
  hide();
  if (cur.type === "TXT") {
    const b = cur;
    try {
      const list = await txt(b);
      if (cur !== b) return;
      chapters = list;
    } catch (e) {
      msg("설정을 적용하지 못했어요.");
      return;
    }
  }
  return show(part, frac);
}
window.onresize = () => {
  if (cur && loaded && layer.hidden) show(part, frac);
};
storage.then(start).catch(() => {
  $("splash").innerHTML =
    "<p>저장 공간을 열 수 없어요. Safari 일반 탭에서 다시 열어 주세요.</p>";
});

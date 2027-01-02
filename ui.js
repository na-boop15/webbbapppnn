"use strict";
const $ = (id) => document.getElementById(id),
  N = Native,
  app = $("app"),
  reader = $("reader"),
  layer = $("layer");
const esc = (x) =>
  String(x == null ? "" : x).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const def = {
  edgeLight: true,
  cols: 3,
  gap: 5,
  label: 14,
  title: true,
  progress: true,
  keys: true,
  EPUB: true,
  TXT: true,
  ZIP: true,
  linkZIP: true,
  intro: true,
  topL: "숨김",
  topC: "숨김",
  topR: "숨김",
  botL: "시계",
  botC: "쪽수",
  botR: "진행률",
  weight: 400,
  showTop: true,
  showBottom: true,
  font: "Pret",
  size: 19,
  lh: 1.75,
  para: 0.8,
  indent: 0.7,
  space: 0,
  margin: 6,
  vertical: 4,
  theme: "#fffbf4",
  ink: "#24211e",
  accent: "#526644",
  css: 1,
  markers: true,
  auto: true,
  chars: 0,
  scrollStep: 90,
};
let db = JSON.parse(N.load() || "null") || {
    books: [],
    folders: [],
    fonts: [],
  },
  s = (db.s = Object.assign({}, def, db.s)),
  books = db.books;
let page = 0,
  tab = 0,
  sub = "",
  filter = "",
  query = "",
  timer,
  selected = null,
  testing = false,
  cur = null,
  renderID = 0;
const book = (id) => books.find((b) => b.id === id),
  url = (id, n = "") => "id=" + id + "&n=" + encodeURIComponent(n);
function msg(t) {
  $("toast").textContent = t;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 2600);
}
function put() {
  if (!N.save(JSON.stringify(db))) {
    msg("저장공간이 부족해요.");
    return false;
  }
  return true;
}
const paths = {
  서재: "M12 5Q7 2 2 4V20Q7 18 12 21Q17 18 22 20V4Q17 2 12 5V21",
  책장: "M3 4H7V20H3ZM9 4H13V20H9ZM15 5L19 4L22 19L18 20Z",
  설정: "M9 3L10 1H14L15 4L18 5L21 5L23 9L21 12L23 15L21 19L18 19L15 20L14 23H10L9 20L6 19L3 19L1 15L3 12L1 9L3 5L6 5Z M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
  검색: "M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L22 22",
  추가: "M12 2V22M2 12H22",
  뒤로: "M15 4L7 12L15 20",
};
const ico = (t) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="' +
  paths[t] +
  '"/></svg>';
function btn(t, fn, c = "") {
  return (
    '<button class="' + c + '" onclick="' + esc(fn) + '">' + t + "</button>"
  );
}
const row = (t, fn, v = "") =>
  '<div class="row">' +
  btn(t, fn, "grow") +
  '<small onclick="' +
  esc(fn) +
  '">' +
  v +
  "　›</small></div>";
const check = (t, k, o = "s", after = "") =>
  '<label class="row"><span class="grow">' +
  t +
  "</span><input type=checkbox " +
  ((o === "s" ? s : cur)[k] ? "checked" : "") +
  ' onchange="' +
  o +
  "." +
  k +
  "=this.checked;put();" +
  after +
  '"></label>';
function choice(t, k, arr, after = "", o = "s") {
  let v = (o === "s" ? s : cur)[k];
  return (
    '<label class="row"><span class="grow">' +
    t +
    '</span><select onchange="' +
    o +
    "." +
    k +
    "=JSON.parse(this.value);put();" +
    after +
    '">' +
    arr
      .map((a) => {
        let [n, l] = Array.isArray(a) ? a : [a, a];
        return (
          '<option value="' +
          esc(JSON.stringify(n)) +
          '" ' +
          (v === n ? "selected" : "") +
          ">" +
          esc(l) +
          "</option>"
        );
      })
      .join("") +
    "</select></label>"
  );
}
function modal(t, h) {
  layer.innerHTML =
    '<section><header><b class="grow">' +
    esc(t) +
    "</b>" +
    btn("닫기", "hide()") +
    "</header>" +
    h +
    "</section>";
  layer.hidden = false;
  layer.firstChild.scrollTop = 0;
}
function hide() {
  artwork=null;
  layer.hidden = true;
  layer.innerHTML = "";
  testing = false;
  syncKeys();
}
layer.onclick = (e) => {
  if (e.target === layer) hide();
};
function syncKeys() {
  N.keys(testing || !!(cur && s.keys && s[cur.type]), !!cur);
}
function hardware(d, c) {
  if (testing) {
    $("test").textContent = "입력 확인 · " + c;
    return;
  }
  if (cur && layer.hidden) move(s.reverse ? -d : d, true);
}
function back() {
  if (!layer.hidden) hide();
  else if (cur) {
    if ($("tools") && !$("tools").hidden) toggleTools();
    else leave();
  } else if (sub) {
    sub = "";
    draw();
  } else if (page) go(0);
  else if (Date.now() - (window.lastBack || 0) < 1800) N.exit();
  else {
    window.lastBack = Date.now();
    msg("한 번 더 누르면 종료해요.");
  }
}
function go(n, t = 0) {
  page = n;
  tab = t;
  query = filter = sub = "";
  draw();
}
function head() {
  return (
    "<header>" +
    (sub
      ? btn(ico("뒤로"), "back()") +
        '<b class="grow">' +
        esc(sub.slice(1)) +
        "</b>"
      : '<div class="grow"><img alt="Ra:um" src="logo.png"></div>') +
    (page === 2
      ? ""
      : btn(ico("검색"), "go(1,4)") + btn(ico("추가"), "N.pick('book')")) +
    "</header>"
  );
}
function hero(b) {
  return (
    '<div class="hero" onclick="read(\'' +
    b.id +
    "')\">" +
    cover(b) +
    '<div class="grow"><h2>' +
    esc(b.title) +
    "</h2>" +
    b.type +
    " · " +
    b.pct +
    '%<div class="track"><div style="width:' +
    b.pct +
    '%"></div></div><button class="primary">계속 읽기</button></div></div>'
  );
}
function coverPath(b){
 if(b.cover)return url(b.cover)+"&mode=small";
 if(b.img)return url(b.id,b.img)+"&mode=small";
 return b.type==="ZIP"?url(b.id)+"&mode=cover":"default.png";
}
function cover(b,count=0,edit=false){
 const group=count>1,info=group&&seriesInfo(b.series);
 const src=info?.cover?url(info.cover)+"&mode=small":coverPath(group?members(b.series)[0]:b);
 const total=group?count:b.volCount||0;
 const add=edit?('<button class="addArt" aria-label="표지 추가" '+(src==="default.png"?"":"hidden")+
   ' onclick="'+esc("event.stopPropagation();coverMenu('"+b.id+"',"+group+")")+'">＋</button>'):"";
 return (
    '<div class="book"><div class="cover"><img loading="lazy" alt="" src="default.png" data-picture="' +
    esc(src) + '">' +add+
    ((group||b.type==="ZIP")?'<span class="badge" '+(group?"":'data-vol="'+b.id+'" ')+(total>1?"":"hidden")+'>총 '+total+'권</span>':"") +
    "</div>" +
    (s.progress && b.pct
      ? '<div class="track"><div style="width:' + b.pct + '%"></div></div>'
      : "") +
    "</div>"
  );
}
function grid(a, group = false) {
  const counts = new Map();
  if (group)
    for (const item of a)
      if (item.series)
        counts.set(item.series, (counts.get(item.series) || 0) + 1);
  let seen = new Set();
  return (
    '<div class="grid">' +
    a
      .map((b) => {
        let n = group && b.series ? counts.get(b.series) : 0;
        if (n > 1 && seen.has(b.series)) return "";
        seen.add(b.series);
        return (
          "<div><div onclick=\"selectBook('" +
          b.id +
          "'," +
          n +
          ')">' +
          cover(b, n, true) +
          '</div><div class="caption"><label onclick="selectBook(\'' +
          b.id +
          "'," +
          n +
          ')">' +
          (s.title ? esc(n > 1 ? b.series : b.title) : "") +
          "</label>" +
          btn("⋮", (n>1?"manageSeries":"details")+"('" + b.id + "')") +
          "</div>" +
          (n>1||b.volCount>1?'<small class="seriesCount">'+progressText(b,n)+'</small>':"")+
          "</div>"
        );
      })
      .join("") +
    "</div>"
  );
}
function selectBook(id, n) {
  if (n > 1) {
    filter=""; sub = "@" + book(id).series;
    draw();
  } else read(id);
}
const empty = () =>
  '<div class="empty"><img src="sleep.png"><h2>나만의 작은 서재</h2><p>EPUB · TXT · ZIP · CBZ</p>' +
  btn("＋ 파일 가져오기", "N.pick('book')", "primary") +
  "</div>";
function draw() {
  let a = books.filter((b) => !b.trash),
    recent = a.filter((b) => b.last).sort((a, b) => b.last - a.last),
    h = "";
  if (!page) {
    h = recent.length ? "<h2 class=homeTitle>이어 읽기</h2>" + hero(recent[0]) : "";
    if (recent.length > 1)
      h +=
        btn("최근 읽은 책　›", "go(1,5)", "active pad") +
        grid(recent.slice(1, s.cols + 1));
    h += a.length
      ? '<h2 class=homeTitle onclick="go(1)">최근 추가한 책　›</h2>' + grid(a.slice(0, s.cols))
      : empty();
  } else if (page === 1) {
    if (!sub)
      h =
        '<div class="tabs">' +
        ["전체 도서", "내 책장", "즐겨찾기", "완독"]
          .map((x, i) => btn(x, "go(1," + i + ")", tab === i ? "active" : ""))
          .join("") +
        "</div>";
    if (sub)
      a = a.filter((b) =>
        sub[0] === "@" ? b.series === sub.slice(1) : b.folder === sub.slice(1),
      );
    else if (tab === 1) {
      h +=
        btn("＋ 새 책장", "folder(-1)", "wide line") +
        db.folders
          .map((f, i) => {
            let items = a.filter((b) => b.folder === f);
            return (
              '<div class="row">' +
              (items.length ? cover(items[0]) : "") +
              btn(
                esc(f) + "<br><small>" + items.length + "권</small>",
                'sub="~"+db.folders[' + i + "];draw()",
                "grow",
              ) +
              btn("⋮", "folder(" + i + ")") +
              "</div>"
            );
          })
          .join("");
    } else if (tab === 2) a = a.filter((b) => b.star);
    else if (tab === 3) a = a.filter((b) => b.done);
    else if (tab === 4) {
      h +=
        '<form class="row" onsubmit="event.preventDefault();query=$(\'q\').value;draw()"><input id=q class=grow placeholder="제목 · 작가 · 시리즈 검색" value="' +
        esc(query) +
        '"><button>검색</button></form>';
      a = a.filter((b) =>
        [b.title, b.author, b.series]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
      );
    } else if (tab === 5) {
      h += "<h3>최근 읽은 책</h3>";
      a = recent;
    }
    if (tab !== 1 || sub) {
      if (filter) a = a.filter((b) => b.type === filter);
      if(sub[0]==="@"){
        a.sort(compareBook);
        h+=seriesPanel(a);
      } else if (s.sort === "제목순")
        a.sort((x, y) => natural(x.title, y.title));
      else if (s.sort === "최근 읽은 순")
        a.sort((x, y) => (y.last || 0) - (x.last || 0));
      h +=
        '<div class="row" style="margin-bottom:15px"><small class="grow">' +
        a.length +
        '권</small>' + (!sub && tab===0 && a.length>1 ? btn("묶기","setMembers()","active") : "") +
        '<select onchange="filter=this.value;draw()">' +
        ["", "EPUB", "TXT", "ZIP"]
          .map(
            (x) =>
              '<option value="' +
              x +
              '" ' +
              (filter === x ? "selected" : "") +
              ">" +
              (x || "전체") +
              "</option>",
          )
          .join("") +
        "</select>" +
        (sub[0]==="@" ? (a.length?btn("권 순서","arrange('"+a[0].id+"')","active"):"") : btn(
          (s.sort || "최근 추가순") + " ⌄",
          "modal('정렬',choice('정렬','sort',['최근 추가순','최근 읽은 순','제목순'],'draw()'))",
        )) +
        "</div>" +
        (a.length ? grid(a, !sub && tab === 0) : empty());
    }
  } else h = settings();
  app.style.cssText =
    "--cols:" + s.cols + ";--gap:" + s.gap + "%;--label:" + s.label + "px";
  app.innerHTML =
    head() +
    "<main>" +
    h +
    (!a.length &&
    !page &&
    !navigator.standalone &&
    !matchMedia("(display-mode: standalone)").matches
      ? "<div class=install><b>아이폰 홈 화면에 라움 추가하기</b><p>Safari에서 공유 → 홈 화면에 추가를 누르세요. 홈 화면의 라움을 열고 책을 넣어 주세요.</p></div>"
      : "") +
    "</main><footer>" +
    ["서재", "책장", "설정"]
      .map((x, i) =>
        btn(ico(x) + x, "go(" + i + ")", page === i ? "active" : ""),
      )
      .join("") +
    "</footer>";
}
function folder(i) {
  let old = db.folders[i],
    v = prompt("책장 이름" + (old ? " (비우면 책장만 삭제)" : ""), old || "");
  if (v === null || db.folders.includes(v)) return;
  if (old) {
    db.folders.splice(i, 1);
    books.filter((b) => b.folder === old).forEach((b) => (b.folder = v));
  }
  if (v) db.folders.push(v);
  put();
  draw();
}
function details(id) {
  selected = book(id);
  let b = selected;
  modal(
    "도서 정보",
    '<div class="row">' +
      cover(b) +
      '<div class="grow">' +
      esc(b.title) +
      "<br><small>" +
      b.type +
      " · " +
      (b.link ? "원본 연결" : "앱에 복사") +
      " · " +
      Math.max(0, N.size(id) / 1048576).toFixed(1) +
      " MB</small></div></div>" +
      btn("표지 편집","coverMenu('"+b.id+"')","line") +
      (b.volCount>1?row("권 순서 · 누락 확인","arrange('"+b.id+"',true)",progressText(b,0)):"") +
      (b.series&&members(b.series).length>1?row("시리즈 관리","manageSeries('"+b.id+"')"):"") +
      ["title", "author", "series"]
        .map(
          (k, i) =>
            '<label class="row"><span class="grow">' +
            ["제목", "작가", "시리즈"][i] +
            '</span><input style="width:68%" value="' +
            esc(b[k]) +
            '" onchange="selected.' +
            k +
            '=this.value;put();draw()"></label>',
        )
        .join("") +
      '<div class="row">책장<select onchange="selected.folder=this.value;put();draw()">' +
      ["", ...db.folders]
        .map(
          (f) =>
            '<option value="' +
            esc(f) +
            '" ' +
            (b.folder === f ? "selected" : "") +
            ">" +
            esc(f || "지정 안 함") +
            "</option>",
        )
        .join("") +
      "</select></div>" +
      ["star", "done"]
        .map((k, i) =>
          btn(
            (b[k] ? "✓ " : "") + ["즐겨찾기", "완독"][i],
            "selected." +
              k +
              "=!selected." +
              k +
              ";put();draw();details(selected.id)",
            "line",
          ),
        )
        .join("") +
      btn(
        "서재에서 삭제",
        "selected.trash=true;put();hide();draw()",
        "wide red",
      ) +
      "<small>기기 원본은 유지하고 라움 휴지통으로 옮겨요.</small>",
  );
}

function positionOptions() {
  const list = ["숨김", "책 제목", "회차", "시계", "쪽수", "진행률"];
  return (
    "<h3>화면 정보</h3>" +
    ["topL", "topC", "topR", "botL", "botC", "botR"]
      .map((k, i) =>
        choice(
          [
            "상단 왼쪽",
            "상단 가운데",
            "상단 오른쪽",
            "하단 왼쪽",
            "하단 가운데",
            "하단 오른쪽",
          ][i],
          k,
          list,
        ),
      )
      .join("") +
    ""
  );
}
function settings() {
  return (
    "<h3>일반</h3>" +
    row("서재 설정", "prefs(0)") +
    row("사용자 글꼴", "prefs(1)") +
    "<h3>독서</h3>" +
    check("페이지 모드에서 밝기 조절", "edgeLight") +
    (s.edgeLight ? "<small>화면 어디서든 위아래로 쓸어 보세요. 세로 스크롤 모드에서는 밝기가 바뀌지 않아요.</small>" : "") +
    (s.lightLevel!=null ? row("독서 밝기 초기화","s.lightLevel=null;put();draw()",s.lightLevel+"%") : "") +
    row("소설 뷰어", "prefs(2)") +
    row("만화 뷰어", "prefs(3)") +
    row("시작 화면", "prefs(5)") +
    "<h3>데이터</h3>" +
    row("홈 화면과 오프라인", "installInfo()") +
    row("저장공간", "prefs(6)") +
    row("백업 및 복원", "prefs(7)") +
    row("휴지통", "prefs(8)") +
    row("앱 정보", "prefs(9)")
  );
}
function prefs(i) {
  let h = "";
  if (i === 0)
    h =
      choice("한 줄에 표시할 책", "cols", [2, 3, 4, 5], "draw()") +
      choice(
        "표지 간격",
        "gap",
        [
          [3, "좁게"],
          [5, "보통"],
          [7, "넓게"],
        ],
        "draw()",
      ) +
      choice("글자 크기", "label", [12, 13, 14, 15, 16, 17], "draw()") +
      check("제목 표시", "title", "s", "draw()") +
      check("독서 진행률", "progress", "s", "draw()");
  if (i === 1)
    h =
      fontOptions() +
      btn("＋ 글꼴 추가", "N.pick('font')", "line wide") +
      "<small>TTF · OTF</small>";
  if (i === 2)
    h =
      typeOptions() +
      row("화면 정보", "options(5)") +
      row("TXT 설정", "options(6)");
  if (i === 3) h = comicOptions("s");
  if (i === 5) h = check("책장 넘기는 비글 실행 화면", "intro");
  if (i === 6)
    h =
      "<p>저장한 책　" +
      (
        books.reduce((n, b) => n + Math.max(0, N.size(b.id)), 0) / 1048576
      ).toFixed(1) +
      " MB</p><p class=sub>책과 기록은 이 기기의 웹 앱에 저장돼요. 저장 공간이 부족하거나 웹사이트 데이터를 지우면 사라질 수 있어요. 원본은 파일 앱에 보관해 주세요.</p>" +
      btn("표지 캐시 비우기", "N.clear();msg('표지 캐시를 비웠어요.')", "line");
  if (i === 7)
    h =
      "<p>독서 위치, 책갈피와 노트를 파일로 저장해요. 책은 포함되지 않아요.</p><p class=sub>불러오면 이름과 크기가 같은 책의 기록을 백업 시점으로 되돌려요.</p>" +
      btn("독서 기록 저장", "N.backup()", "primary wide") +
      btn("독서 기록 불러오기", "N.pick('restore')", "wide line");
  if (i === 8)
    h =
      "<p>기기의 원본 파일은 삭제되지 않아요.</p>" +
      books
        .filter((b) => b.trash)
        .map(
          (b) =>
            '<div class="row"><span class="grow">' +
            esc(b.title) +
            "<br><small>" +
            (b.link ? "원본 연결" : "앱에 복사") +
            "</small></span>" +
            btn("복원", "book('" + b.id + "').trash=false;put();prefs(8)") +
            btn("영구 삭제", "erase('" + b.id + "')", "red") +
            "</div>",
        )
        .join("");
  if (i === 9)
    h =
      '<div class="center pad"><img width="108" src="logo.png"><br><img style="width:50%;max-width:220px" src="sleep.png"><p class="active" style="font-family:Pret;font-size:18px">나만의 작은 서재</p><small>Ra:um Web 1.5 · EPUB · TXT · ZIP</small></div>' +
      row("Pretendard · SIL OFL", "licenseText('OFL')") +
      "<p class=sub>" +
      (offline
        ? "오프라인 준비 완료"
        : "오프라인 준비 상태를 확인하지 못했어요.") +
      "</p>";
  modal(
    [
      "서재 설정",
      "사용자 글꼴",
      "소설 뷰어",
      "만화 뷰어",
      "물리 버튼",
      "시작 화면",
      "저장공간",
      "백업 및 복원",
      "휴지통",
      "앱 정보",
    ][i],
    h,
  );
}
async function licenseText(n) {
  modal(
    n,
    '<div style="white-space:pre-wrap">' +
      esc(await (await fetch(n + ".txt")).text()) +
      "</div>",
  );
}
function erase(id) {
  if (
    confirm(
      "라움에 저장한 복사본과 기록을 영구 삭제할까요? 기기 원본은 유지돼요.",
    )
  ) {
    let b = book(id);
    books.splice(books.indexOf(b), 1);
    if (!put()) {
      books.push(b);
      return;
    }
    N.remove(id);
    if (b.cover) N.remove(b.cover);
    prefs(8);
  }
}
const uuid = (x) => /^[a-f0-9-]{36}$/.test(x);
const natural = (a, b) => a.localeCompare(b, "ko", { numeric: true }),
  waits = {};
function imported(id, ok) {
  if (waits[id]) {
    waits[id](ok);
    delete waits[id];
  }
}
function bring(id, l) {
  return new Promise((r) => {
    waits[id] = r;
    N.importFile(id, !!l);
  });
}
let batch = [];
async function offer(a, k) {
  if (busyAdding) return msg("추가 중인 작업이 있어요.");
  if (cur && k !== "font") leave();
  if (!a.length) return msg("파일 이름을 확인할 수 없어요.");
  let x = a[0];
  if (k === "book") {
    batch = a.filter((i) => /\.(txt|epub|zip|cbz)$/i.test(i.name));
    if (!batch.length) return msg("TXT, EPUB, ZIP 파일을 선택해 주세요.");
    modal(
      "파일 가져오기",
      batch
        .map((i, n) => {
          i.type = i.name.split(".").pop().toUpperCase().replace("CBZ", "ZIP");
          i.link = false;
          i.skip =
            books.some((b) => b.name === i.name) ||
            batch.slice(0, n).some((t) => t.name === i.name);
          return (
            '<div class="row"><span class="grow">' +
            esc(i.name) +
            "<br><small>" +
            (i.bytes / 1048576).toFixed(1) +
            " MB</small>" +
            (i.skip ? " · 중복" : "") +
            '</span><select onchange="batch[' +
            n +
            "].skip=this.value==1;batch[" +
            n +
            ' ].link=false">' +
            ["추가", "건너뛰기"]
              .map(
                (t, j) =>
                  '<option value="' +
                  j +
                  '" ' +
                  (j === (i.skip ? 1 : 0) ? "selected" : "") +
                  ">" +
                  t +
                  "</option>",
              )
              .join("") +
            "</select></div>"
          );
        })
        .join("") +
        '<p class="sub">이 기기에 책을 복사해요. 서재에서 삭제해도 파일 앱의 원본은 남아요.</p>' +
        btn("가져오기", "addBooks()", "primary wide"),
    );
    return;
  }
  if (
    (k === "font" && !/\.(otf|ttf)$/i.test(x.name)) ||
    (k === "cover" && !/\.(jpe?g|png|webp)$/i.test(x.name))
  )
    return msg("지원하지 않는 파일이에요.");
  if (
    k === "relink" &&
    (!selected ||
      !x.name.toLowerCase().endsWith("." + selected.type.toLowerCase()) ||
      !confirm(
        "선택한 파일로 연결을 바꿀까요? 기존 라움 복사본이 있다면 삭제됩니다.",
      ))
  )
    return;
  if (!(await bring(x.id, k === "relink")))
    return msg("파일 가져오기에 실패했어요.");
  if (k === "font") {
    try {
      await ensureFont(x.id);
    } catch (e) {
      N.remove(x.id);
      msg("이 글꼴을 읽을 수 없어요. 다른 TTF 또는 OTF를 선택해 주세요.");
      return;
    }
    db.fonts.push(x);
    s.font = x.id;
    if (s.css === 0) s.css = 1;
    put();
    if (cur) {
      hide();
      await show(part, frac);
    } else prefs(1);
    return;
  }
  if (k === "cover") {
    if (selected.cover) N.remove(selected.cover);
    selected.cover = x.id;
    details(selected.id);
  }
  if (k === "relink") {
    let old = selected.id;
    selected.id = x.id;
    selected.link = true;
    if (put()) N.remove(old);
    hide();
  }
  put();
  draw();
}
let busyAdding = false;
async function addBooks() {
  if (busyAdding) return;
  busyAdding = true;
  try {
    await commitBooks();
  } catch (e) {
    hide();
    draw();
    msg("추가를 끝내지 못했어요. 책장을 확인해 주세요.");
  } finally {
    busyAdding = false;
    batch = [];
  }
}
async function commitBooks() {
  let items = batch.filter((i) => !i.skip),
    ok = 0;
  hide();
  const added = [];
  for (let x of items) {
    msg("불러오는 중 · " + x.name);
    if (!(await bring(x.id, x.link))) {
      if (
        !x.link ||
        !confirm("읽기 권한을 유지할 수 없어요. 앱에 복사할까요?\n" + x.name) ||
        !(await bring(x.id, false))
      )
        continue;
      x.link = false;
    }
    let t = x.name.replace(/\.[^.]+$/, ""),
      m = t.match(/^\[(.+?)\]\s*(.+)$/);
    Object.assign(x, {
      title: m ? m[2] : t,
      author: m ? m[1] : "",
      pct: 0,
      marks: [],
      notes: [],
    });
    let v = x.title.match(/^(.+?)[ _-]+(?:제\s*)?\d+\s*(?:권|화)?$/);
    if (v) x.series = v[1];
    try {
      if (x.type === "ZIP") {
        const list = await names(x);
        x.volCount=volumesIn(list).length;
        x.img = imageList(list)[0];
        if (!x.img && !volumesIn(list).length) throw Error();
      }
      if (x.type === "EPUB") await epub(x, true);
    } catch (e) {
      msg("표지를 확인하지 못했어요.");
    }
    books.unshift(x);
    if (!put()) {
      books.shift();
      N.remove(x.id);
      break;
    }
    added.push(x);
    ok++;
  }
  clearTimeout(timer);
  $("toast").hidden = true;
  if (cur) leave();
  hide();
  reader.hidden = true;
  reader.innerHTML = "";
  app.hidden = false;
  go(1);
  let line = document.createElement("div");
  line.className = "row";
  line.innerHTML =
    '<span class="grow">' +
    ok +
    "권 추가" +
    (items.length > ok ? " · " + (items.length - ok) + "권 실패" : "") +
    "</span>" +
    (ok === 1 ? btn("바로 읽기", "read('" + added[0].id + "')", "line") : "") +
    btn("닫기", "this.parentNode.remove()");
  app.querySelector("main").prepend(line);
  app.querySelector("main").scrollTop = 0;
}
function start() {
  if (!s.reader14) {
    if (s.topL === "책 제목") s.topL = "숨김";
    if (s.nextVol == null) s.nextVol = true;
    s.reader14 = true;
    put();
  }
  if (!s.reader13) {
    if (s.font === "serif") s.font = "Pret";
    s.reader13 = true;
    put();
  }
  draw();
  scanVolumes();
  setTimeout(
    () => {
      $("splash").hidden = true;
      $("splash").innerHTML = "";
      N.ready();
    },
    s.intro ? 1500 : 0,
  );
}

function installInfo() {
  modal(
    "홈 화면과 오프라인",
    "<p>Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택한 뒤 ‘웹 앱으로 열기’를 켜 주세요.</p><p>홈 화면의 라움을 실행하고 온라인에서 먼저 열어 주세요. Safari와 홈 화면 앱의 서재는 서로 다를 수 있어요.</p><b>" +
      (offline
        ? "오프라인 준비 완료"
        : "오프라인 준비 상태를 확인하지 못했어요.") +
      "</b>",
  );
}

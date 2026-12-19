// ZeroFeed 리워드 웹판 (마스터 12-19: PC·폰 브라우저에서 같이 쓰게).
// GET /r            → 검색 화면(HTML)
// GET /r/today.json → 오늘 검색어 30개 {date, queries:[{q, link}]}
// 검색어 고르는 규칙은 ZeroFeed 앱 Feed.kt와 같음 — 앱 규칙을 바꾸면 여기도 같이 고친다.
// 약관 원칙: 검색은 마스터가 직접 누를 때만. 여기서는 검색어를 골라 줄 뿐 Bing을 부르지 않는다.

const topic = n => `https://news.google.com/rss/headlines/section/topic/${n}?hl=ko&gl=KR&ceid=KR:ko`;
const search = q => "https://news.google.com/rss/search?q=" + encodeURIComponent(q + " when:2d") + "&hl=ko&gl=KR&ceid=KR:ko";

const WEATHER = ["서울 날씨", "서울 미세먼지", "내일 날씨"];
const SIZE = 30;
const PER_CAT = 10;
// 국내 분야만 (해외는 검색어에 쓰지 않음)
const CATS = [
  topic("NATION"), topic("BUSINESS"), topic("WORLD"), topic("SCIENCE"), topic("TECHNOLOGY"), topic("HEALTH"),
  search("코스피 OR 증시 OR 금리 OR 환율"), search("의료 정책 OR 건강보험 OR 산부인과"),
  search("인공지능 OR AI 모델 OR 생성형 AI"), search("게임 개발 OR 레트로 게임 OR 에뮬레이터"),
  search("부동산 OR 집값 OR 청약"),
];
const QUALITY = ["연합뉴스", "KBS", "MBC", "SBS", "JTBC", "한겨레", "경향신문", "조선일보", "중앙일보", "동아일보", "한국일보",
  "국민일보", "서울신문", "세계일보", "매일경제", "서울경제", "머니투데이", "조선비즈", "전자신문", "디지털타임스", "ZDNet", "블로터",
  "동아사이언스", "사이언스타임즈", "AI타임스", "청년의사", "메디게이트", "의협신문", "데일리메디", "메디칼타임즈", "히트뉴스",
  "디스이즈게임", "인벤", "게임메카"].map(s => s.toLowerCase());
const BLOCKED = ["뷰어스", "viewus", "네이버 블로그", "네이버블로그", "blog.naver", "서울경제tv", "sentv"];
const VIDEO = /[\[(【<]\s*(동?영상|VOD|비디오)[^\])】>]*[\])】>]|영상\+|\bVIDEO\b/i;
const JUNK = /[\[(【]\s*(포토|사진|인사|부고|게시판|알림|운세|오늘의 운세|카드뉴스|광고|AD|PR|보도자료|1보|그래픽|표)\s*[\])】]|주요\s*뉴스|뉴스\s*브리핑|모닝\s*브리핑|헤드라인|오늘의\s*주요/i;
const DAY_WORD = /오늘(?!날)|내일|어제|금일/;

const quality = s => { s = s.toLowerCase(); return QUALITY.some(q => s.includes(q)) && !BLOCKED.some(b => s.includes(b)); };
const words = t => new Set(t.replace(/[^\p{L}\p{N}]/gu, " ").split(" ").filter(w => w.length >= 2));
const similar = (a, b) => {
  if (!a.size || !b.size) return false;
  let n = 0; for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size) >= 0.5;
};
const unxml = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&").trim();

export function keywords(title) {
  const first = title.replace(/\[[^\]]*]|\([^)]*\)|<[^>]*>|【[^】]*】/g, " ")
    .split(/…|\.\.\.|\||\s-\s|·/).map(s => s.trim()).find(s => s.length >= 4) ?? title;
  return first
    .replace(/\s*["'“”‘’]?\s*(?<![A-Za-z])vs\.?(?![A-Za-z])\s*["'“”‘’]?\s*/gi, " vs ")
    .replace(/["'“”‘’]/g, "")
    .replace(/\s*(?:(?<!\d),|,(?!\d))\s*/g, ", ")
    .split(/\s+/).filter(w => w && w !== ",").slice(0, 4).join(" ").replace(/[,\s]+$/, "");
}

export function parse(xml) {
  const out = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const get = tag => unxml((it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || "");
    const src = it.match(/<source[^>]*url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/);
    const title = get("title"), link = get("link");
    if (title && link.startsWith("http")) out.push({ title, link, source: src ? src[1] + " " + unxml(src[2]) : "", time: Date.parse(get("pubDate")) || 0 });
  }
  return out;
}

const kstDate = (t = Date.now()) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);

async function rss(url) {
  for (const wait of [0, 2000, 5000]) {
    if (wait) await new Promise(r => setTimeout(r, wait));
    try {
      const r = await fetch(url, { headers: { "User-Agent": "ZeroFeed-Web (personal)" } });
      if (r.ok) return parse(await r.text());
    } catch {}
  }
  return null;
}

export function pick(lists, todayStart) {
  const taken = [];
  const cats = lists.map(raw => (raw || [])
    .filter(r => quality(r.source) && !VIDEO.test(r.title) && !JUNK.test(r.title))
    .map(r => { const i = r.title.lastIndexOf(" - "); return { ...r, title: (i > 0 ? r.title.slice(0, i) : r.title).trim() }; })
    .filter(a => a.title.length >= 12)
    .filter(a => !(a.time > 0 && a.time < todayStart && DAY_WORD.test(a.title)))
    .filter(a => { const w = words(a.title); if (taken.some(t => similar(t, w))) return false; taken.push(w); return true; })
    .slice(0, PER_CAT));
  const mixed = [];
  for (let i = 0; i < PER_CAT; i++) for (const l of cats) if (l[i]) mixed.push(l[i]);
  const seen = new Set();
  return [...WEATHER.map(q => ({ q, link: "" })), ...mixed.map(a => ({ q: keywords(a.title), link: a.link }))]
    .filter(x => x.q && !seen.has(x.q.toLowerCase()) && seen.add(x.q.toLowerCase()))
    .slice(0, SIZE);
}

async function today(env) {
  const date = kstDate();
  const key = "zf:" + date;
  let text = await env.DATA.get(key);
  if (!text) {
    const todayStart = Date.parse(date + "T00:00:00+09:00");
    const lists = await Promise.all(CATS.map(rss));
    const queries = pick(lists, todayStart);
    if (queries.length <= WEATHER.length) return new Response("뉴스를 받지 못했습니다", { status: 502 });
    text = JSON.stringify({ date, queries });
    // 하루 동안 같은 목록 (PC·폰이 같은 검색어를 보고, 체크도 검색어 글자로 맞춤)
    await env.DATA.put(key, text, { expirationTtl: 3 * 86400 });
  }
  return new Response(text, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

export async function zerofeed(req, env) {
  const path = new URL(req.url).pathname;
  if (path === "/r/today.json") return today(env);
  if (path === "/r/icon.svg") return new Response(ICON_SVG, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
  const png = { "/r/192.png": ICON_192, "/r/512.png": ICON_512 }[path];
  if (png) return new Response(Uint8Array.from(atob(png), c => c.charCodeAt(0)), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
  if (path === "/r/manifest.json") return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json; charset=utf-8" } });
  if (path === "/r" || path === "/r/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  return null;
}

const PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#121214">
<link rel="icon" href="/r/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/r/192.png"><link rel="manifest" href="/r/manifest.json"><title>ZeroFeed 리워드</title>
<style>
:root{--bg:#121214;--card:#26262A;--blue:#7EC8F2;--green:#5BD178;--dim:#8A8A90}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:#fff;font:16px/1.45 Pretendard,system-ui,-apple-system,"Malgun Gothic",sans-serif}
main{max-width:560px;margin:0 auto;padding:16px 16px 40px}
header{display:flex;align-items:center;gap:10px;margin:4px 0 14px}
h1{font-size:22px;margin:0;flex:1}
.dev{font-size:13px;color:var(--dim);border:1px solid #3a3a40;border-radius:10px;padding:2px 8px}
.count{font-size:34px;font-weight:700;color:var(--blue)}.count.ok{color:var(--green)}
button{font:inherit;color:inherit;border:0;cursor:pointer}
#next{width:100%;background:var(--blue);color:#121214;font-size:22px;font-weight:700;border-radius:16px;padding:20px;margin-bottom:16px}
#next:disabled{background:var(--card);color:var(--dim)}
.sec{color:var(--dim);font-size:14px;margin:6px 4px 8px}
.row{width:100%;display:flex;align-items:center;gap:12px;text-align:left;background:var(--card);border-radius:14px;padding:13px 14px;margin-bottom:8px}
.row.done{color:var(--dim)}
.chk{flex:none;width:24px;height:24px;border-radius:50%;border:2px solid #4a4a50}
.done .chk{border:0;background:var(--green) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6.5 12.5l3.5 3.5 7.5-8' fill='none' stroke='%23121214' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/100%}
.msg{color:var(--dim);text-align:center;padding:30px 0}
</style></head><body><main>
<header><h1>리워드</h1><span class="dev" id="dev"></span><span class="count" id="count"></span></header>
<button id="next" disabled>받는 중…</button>
<div class="sec">검색 · 다시 누르면 원래 기사</div>
<div id="list"><div class="msg">오늘의 검색어를 받습니다</div></div>
</main><script>
const GOAL = 20, GAP = 5500;
const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
document.getElementById("dev").textContent = mobile ? "폰" : "PC";
let data = null, done = new Set(), until = 0;
const store = { get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const key = () => "zf-done-" + data.date;
function open(url) { mobile ? (location.href = url) : window.open(url, "_blank"); }
function bing(q) { return "https://www.bing.com/search?q=" + encodeURIComponent(q) + "&form=QBLH"; }
function tap(i) {
  const x = data.queries[i];
  if (done.has(x.q)) { open(x.link || bing(x.q)); return; } // 다시 누르면 원래 기사 (날씨는 검색 결과)
  done.add(x.q); store.set(key(), [...done]); until = Date.now() + GAP; draw();
  open(bing(x.q));
}
function draw() {
  const n = data.queries.filter(x => done.has(x.q)).length;
  const c = document.getElementById("count"); c.textContent = n + "/" + GOAL; c.className = "count" + (n >= GOAL ? " ok" : "");
  const left = until - Date.now(), next = data.queries.findIndex(x => !done.has(x.q)), b = document.getElementById("next");
  b.disabled = left > 0 || next < 0;
  b.textContent = next < 0 ? "오늘 검색을 마쳤습니다" : left > 0 ? "다음 검색 " + (left / 1000).toFixed(1) : "다음 검색";
  b.onclick = () => next >= 0 && tap(next);
  document.getElementById("list").replaceChildren(...data.queries.map((x, i) => {
    const r = document.createElement("button"); r.className = "row" + (done.has(x.q) ? " done" : "");
    r.innerHTML = '<span class="chk"></span><span></span>'; r.lastChild.textContent = x.q; r.onclick = () => tap(i); return r;
  }));
}
setInterval(() => { if (data && until > Date.now() - 200) draw(); }, 100);
async function load() {
  try {
    const r = await fetch("/r/today.json", { cache: "no-store" }); if (!r.ok) throw 0;
    const d = await r.json();
    if (!data || data.date !== d.date) { data = d; done = new Set(store.get(key()) || []); draw(); }
  } catch { if (!data) document.getElementById("list").innerHTML = '<div class="msg">받지 못했습니다. 새로고침하세요.</div>'; }
}
load();
// 날이 바뀌었으면 새 목록 (돌아왔을 때)
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
</script></body></html>`;

// 아이콘: 앱과 같은 그림(KeyHop 남색 바탕 + 흰 신문). Edge에서 '앱으로 설치'하면 바탕 화면·작업 표시줄 아이콘이 됨
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72"><rect x="18" y="18" width="72" height="72" rx="16" fill="#16324F"/><g fill="none" stroke="#fff" stroke-linejoin="round" stroke-width="4"><path d="M30,32 L78,32 L78,70 L70,78 L30,78 Z"/><path d="M78,70 L70,70 L70,78"/></g><path fill="#7EC8F2" d="M37,39 H71 V46 H37 Z"/><path fill="#fff" d="M37,51 H51 V63 H37 Z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" d="M56,53 L71,53 M56,61 L71,61 M37,70 L63,70"/></svg>`;
const ICON_192 = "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";
const ICON_512 = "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";
const MANIFEST = JSON.stringify({
  name: "ZeroFeed 리워드", short_name: "리워드", start_url: "/r", scope: "/r", display: "standalone",
  background_color: "#121214", theme_color: "#121214",
  icons: [{ src: "/r/192.png", sizes: "192x192", type: "image/png" }, { src: "/r/512.png", sizes: "512x512", type: "image/png" }, { src: "/r/icon.svg", sizes: "any", type: "image/svg+xml" }],
});

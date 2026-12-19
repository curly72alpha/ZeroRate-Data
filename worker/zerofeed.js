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
  if (path === "/r" || path === "/r/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  return null;
}

const PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#121214"><title>ZeroFeed 리워드</title>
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

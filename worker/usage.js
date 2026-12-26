// 누가 얼마나 부르는지 세기 (마스터 12-26). Analytics Engine 데이터셋 zerorate_usage, 3개월 보관, 무료 하루 10만 건.
// KV에 세지 않는 이유: 무료 쓰기가 하루 1,000번이라 로봇이 몰리면 환율 저장까지 막힘.
// 칸: index1·blob1 앱, blob2 빌드, blob3 경로, blob4 나라, blob5 데이터센터, blob6 통신사, blob7 그날의 기기 표시, blob8 User-Agent(앱이 아닐 때만)
// 기기 표시: IP+User-Agent를 날짜·비밀값과 섞은 짧은 해시. 날마다 바뀌고 IP는 저장하지 않음 → 하루 안에서 대략 몇 대인지만 셈
// (LTE↔와이파이로 바뀌면 같은 폰이 2대로 보일 수 있음).

export function who(ua, path) {
  const app = ua.match(/^(ZeroRate|ZeroFeed)(?:\/(\d+))?\b/);
  if (app) return { app: app[1], build: app[2] || "" };
  if (/^Dalvik\//.test(ua)) return { app: "옛 앱", build: "" }; // User-Agent를 안 밝히던 ZeroRate #233 전 빌드
  if (/^curl\//.test(ua)) return { app: "GitHub 작업", build: "" }; // 배포 확인·지인 옛 앱용 복사
  if (/bot|crawl|spider|scan|python|go-http|headless/i.test(ua) || !ua) return { app: "로봇", build: "" };
  return { app: /^\/r(\/|$)/.test(path) ? "웹판" : "기타", build: "" };
}

export async function count(req, env) {
  try {
    const ua = req.headers.get("User-Agent") || "";
    const path = new URL(req.url).pathname;
    const { app, build } = who(ua, path);
    const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const raw = [day, env.OXR_APP_ID, req.headers.get("CF-Connecting-IP"), ua].join("|");
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)));
    const device = [...hash.slice(0, 6)].map(b => b.toString(16).padStart(2, "0")).join("");
    const cf = req.cf || {};
    env.USAGE.writeDataPoint({
      indexes: [app],
      blobs: [app, build, path.slice(0, 80), cf.country || "", cf.colo || "", String(cf.asOrganization || "").slice(0, 60), device,
        /^Zero/.test(app) ? "" : ua.slice(0, 120)],
      doubles: [1],
    });
  } catch {} // 세기가 실패해도 응답에는 영향 없음
}

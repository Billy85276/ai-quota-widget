// 無狀態轉送（Claude）。只轉到固定的三個位址、只收本站頁面的請求，不記錄、不儲存任何內容。
// 用邊緣節點執行：一般機房節點打用量端點會直接被限流（429）。
export const config = { runtime: "edge" };

const CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e";
const TOKEN_URL = "https://platform.claude.com/v1/oauth/token";
const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const PROFILE_URL = "https://api.anthropic.com/api/oauth/profile";
const SCOPE = "user:profile";
const AGENT = "ai-quota-web/1.0";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const text = (value) => (typeof value === "string" && value.length > 0 && value.length < 8192 ? value : null);

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "method not allowed" });
  if (request.headers.get("origin") !== new URL(request.url).origin) return json(403, { error: "forbidden" });
  const op = new URL(request.url).searchParams.get("op");
  let body;
  try { body = await request.json(); } catch { return json(400, { error: "bad request" }); }

  const post = (payload) => fetch(TOKEN_URL, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "user-agent": AGENT }, body: JSON.stringify(payload) });
  let upstream;
  if ((op === "usage" || op === "profile") && text(body.accessToken)) {
    upstream = await fetch(op === "usage" ? USAGE_URL : PROFILE_URL, { headers: { authorization: `Bearer ${body.accessToken}`, "anthropic-beta": "oauth-2025-04-20", accept: "application/json", "user-agent": AGENT } });
  } else if (op === "token" && text(body.code) && text(body.verifier) && text(body.state) && text(body.redirectUri)) {
    upstream = await post({ grant_type: "authorization_code", code: body.code, state: body.state, redirect_uri: body.redirectUri, client_id: CLIENT_ID, code_verifier: body.verifier });
  } else if (op === "refresh" && text(body.refreshToken)) {
    upstream = await post({ grant_type: "refresh_token", refresh_token: body.refreshToken, client_id: CLIENT_ID, scope: SCOPE });
  } else return json(400, { error: "bad request" });

  return new Response(await upstream.text(), { status: upstream.status, headers: { "content-type": upstream.headers.get("content-type") || "application/json", "cache-control": "no-store" } });
}

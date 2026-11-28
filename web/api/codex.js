// 無狀態轉送（Codex）。只轉到固定位址、只收本站頁面的請求，不記錄、不儲存任何內容。
// 用一般節點執行：邊緣節點打 OpenAI 會被擋（403）。
const CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
const AUTH = "https://auth.openai.com";
const TOKEN_URL = `${AUTH}/oauth/token`;
const USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
const AGENT = "ai-quota-web/1.0";

const text = (value) => (typeof value === "string" && value.length > 0 && value.length < 8192 ? value : null);

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  if (req.headers.origin !== `https://${req.headers.host}`) return res.status(403).json({ error: "forbidden" });
  const { op } = req.query;
  const body = req.body || {};

  const base = { accept: "application/json", "user-agent": AGENT };
  const postJson = (url, payload) => fetch(url, { method: "POST", headers: { ...base, "content-type": "application/json" }, body: JSON.stringify(payload) });
  const postForm = (payload) => fetch(TOKEN_URL, { method: "POST", headers: { ...base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(payload) });

  let upstream;
  if (op === "devicecode") {
    upstream = await postJson(`${AUTH}/api/accounts/deviceauth/usercode`, { client_id: CLIENT_ID });
  } else if (op === "devicepoll" && text(body.deviceAuthId) && text(body.userCode)) {
    upstream = await postJson(`${AUTH}/api/accounts/deviceauth/token`, { device_auth_id: body.deviceAuthId, user_code: body.userCode });
  } else if (op === "exchange" && text(body.code) && text(body.verifier)) {
    upstream = await postForm({ grant_type: "authorization_code", client_id: CLIENT_ID, code: body.code, code_verifier: body.verifier, redirect_uri: `${AUTH}/deviceauth/callback` });
  } else if (op === "refresh" && text(body.refreshToken)) {
    upstream = await postForm({ grant_type: "refresh_token", refresh_token: body.refreshToken, client_id: CLIENT_ID, scope: "openid email profile offline_access" });
  } else if (op === "usage" && text(body.accessToken)) {
    const headers = { ...base, authorization: `Bearer ${body.accessToken}` };
    if (text(body.accountId)) headers["chatgpt-account-id"] = body.accountId;
    upstream = await fetch(USAGE_URL, { headers });
  } else return res.status(400).json({ error: "bad request" });

  res.setHeader("content-type", upstream.headers.get("content-type") || "application/json");
  return res.status(upstream.status).send(await upstream.text());
}

// 工作列長條的畫法（電腦版）。長條視窗 strip.html 與設定頁的預覽共用，所以預覽和實際一定一樣。
// 品牌色只用在小圖、色柱與底色；額度警戒色只用在進度條與高危數字。
"use strict";
const STRIP_STYLES = {
  G1: { width: 76, name: "單家大字", hint: "一家：5 小時大字＋每週進度條；點小圖換下一家" },
  G2: { width: 118, name: "單家雙數值", hint: "一家：5 小時與每週各一條；點小圖換下一家" },
  G3: { width: 84, name: "三家直疊", hint: "三家：5 小時數字＋每週進度條" },
  G4: { width: 168, name: "三家橫排", hint: "三家：小圖＋5 小時大字＋每週進度條" },
  G5: { width: 226, name: "三家完整", hint: "三家：5 小時與每週都有進度條和數字" },
};
const stripHtml = (() => {
  const BRANDS = {
    claude: { icon: "Claude", short: "C", strip: "#ea6b32", dark: "rgb(64,24,12)" },
    codex: { icon: "Codex", short: "X", strip: "#6366f1", dark: "rgb(24,22,62)" },
    antigravity: { icon: "Gemini", short: "A", strip: "#06b6d4", dark: "rgb(13,44,56)" },
  };
  const known = (u) => typeof u === "number" && !Number.isNaN(u);
  const hex = (u) => (u >= 90 ? "#ef4444" : u >= 80 ? "#f97316" : u >= 60 ? "#eab308" : "#22c55e");
  const logo = (r, size) => `<img class="g-logo" src="${VENDOR_ICONS[BRANDS[r.vendor].icon]}" width="${size}" height="${size}" alt="" data-cycle>`;

  /** rows：三家的 { vendor, short, week, month }（已用 %，讀不到為 null）。settings：{ stripVendor, stripBg, stripFrame, percent }。 */
  return (variant, rows, settings) => {
    const left = settings.percent === "left";
    const shown = (u) => (known(u) ? Math.round(Math.max(0, Math.min(100, left ? 100 - u : u))) : null);
    const text = (u) => shown(u) ?? "–";
    const ink = (u, normal = "#fff") => (known(u) && u >= 80 ? hex(u) : normal);
    const worst = (r) => Math.max(known(r.short) ? r.short : 0, known(r.week) ? r.week : 0);
    const track = (u, height, grow = true) => `<span class="g-track" style="${grow ? "flex:1" : "width:100%"};height:${height}px"><span class="g-fill" style="width:${shown(u) ?? 0}%;background:${hex(u)}"></span></span>`;
    // 沒有 5 小時額度的方案，大數字改放長週期那一個。
    const main = (r) => (known(r.short) ? r.short : r.week);
    const alerting = (value) => settings.stripFrame && value >= 80;
    const frame = (value, normal) => `border:${alerting(value) ? `1.5px solid ${hex(value)}` : normal}`;
    const dot = (value) => (alerting(value) ? '<span class="g-dot"></span>' : "");
    const box = (style, inner) => `<div class="g-widget" style="width:${STRIP_STYLES[variant].width}px;${style}">${inner}</div>`;
    const ground = (r) => (settings.stripBg ? BRANDS[r.vendor].dark : "#161a1e");

    if (variant === "G1" || variant === "G2") {
      const r = rows.find((x) => x.vendor === settings.stripVendor) || rows[0], top = worst(r);
      const style = `background:${ground(r)};${frame(top, "1px solid #3f484f")};`;
      if (variant === "G1") return box(`${style}padding:0 5px;gap:5px`, `${dot(top)}${logo(r, 22)}<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="display:flex;align-items:baseline;line-height:1"><b style="font-size:17px;font-weight:900;letter-spacing:-.5px;color:${ink(main(r))}">${text(main(r))}</b><span style="font-size:9px;font-weight:700;color:#94a3b8;margin-left:1px">%</span></span>${track(r.week, 4, false)}</span>`);
      const line = (label, u, color) => `<span class="g-row" style="gap:4px"><span style="color:#94a3b8;width:13px">${label}</span>${track(u, 4)}<span style="color:${color};width:26px;text-align:right">${text(u)}${known(u) ? "%" : ""}</span></span>`;
      return box(`${style}padding:0 6px;gap:6px`, `${dot(top)}${logo(r, 22)}<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;font-size:10px;font-weight:800">${line("5h", r.short, ink(r.short))}${line(r.month ? "月" : "週", r.week, ink(r.week, "#e2e8f0"))}</span>`);
    }
    if (variant === "G3") {
      const top = Math.max(...rows.map(worst));
      return box(`background:#161a1e;${frame(top, "1px solid #3f484f")};padding:3px 5px;flex-direction:column;justify-content:center;gap:${settings.stripBg ? 0 : 2}px`, dot(top) + rows.map((r) => `<span class="g-row" style="width:100%;gap:3px;font-size:8.5px;font-weight:800;${settings.stripBg ? `background:${BRANDS[r.vendor].dark};padding:.75px 2px .75px 0;border-radius:2px` : ""}"><span style="width:3px;height:7px;border-radius:1px;background:${BRANDS[r.vendor].strip};flex:none"></span><span style="color:#94a3b8;width:8px">${BRANDS[r.vendor].short}</span><span style="color:${ink(main(r))};width:22px">${text(main(r))}${known(main(r)) ? "%" : ""}</span>${track(r.week, 3.5)}</span>`).join(""));
    }
    if (variant === "G4") {
      return box("background:#161a1e;border:1px solid #3f484f;padding:0 5px;gap:2px", rows.map((r, i) => `<span style="flex:1;min-width:0;height:30px;padding:2px 4px;border-radius:5px;position:relative;display:flex;flex-direction:column;justify-content:center;gap:2px;background:${settings.stripBg ? BRANDS[r.vendor].dark : "transparent"};${frame(worst(r), "0")};${alerting(worst(r)) || !i || settings.stripBg ? "" : "border-left:1px solid #323940;border-radius:0"}">${dot(worst(r))}<span class="g-row" style="gap:3px">${logo(r, 14)}<b style="font-size:13px;font-weight:900;color:${ink(main(r))}">${text(main(r))}</b></span>${track(r.week, 3.5, false)}</span>`).join(""));
    }
    const line = (u, color) => `<span class="g-row" style="gap:3px">${track(u, 3.5)}<span style="color:${color};width:18px;text-align:right">${text(u)}</span></span>`;
    return box("background:#161a1e;border:1px solid #3f484f;padding:0 5px;gap:4px", rows.map((r) => `<span style="flex:1;min-width:0;height:30px;padding:2px 4px;border-radius:5px;position:relative;display:flex;align-items:center;gap:4px;background:${settings.stripBg ? BRANDS[r.vendor].dark : "rgba(255,255,255,.03)"};${frame(worst(r), "1px solid rgba(255,255,255,.06)")}">${dot(worst(r))}${logo(r, 14)}<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2.5px;font-size:8.5px;font-weight:800">${line(r.short, ink(r.short))}${line(r.week, ink(r.week, "#cbd5e1"))}</span></span>`).join(""));
  };
})();

// 長條視窗本身：資料由主程式送來；左鍵開面板、點小圖換下一家、右鍵開選單。
if (window.aiqDesktop && document.documentElement.classList.contains("strip-window")) {
  const box = document.getElementById("strip");
  let single = false;
  window.aiqDesktop.onStrip(({ rows, settings }) => {
    single = settings.strip === "G1" || settings.strip === "G2";
    box.innerHTML = stripHtml(settings.strip, rows, settings);
  });
  box.addEventListener("click", (event) => window.aiqDesktop.strip(single && event.target.closest("[data-cycle]") ? "cycle" : "panel"));
  box.addEventListener("contextmenu", (event) => { event.preventDefault(); window.aiqDesktop.strip("menu"); });
}

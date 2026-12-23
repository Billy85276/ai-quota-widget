// 工作列長條的畫法（電腦版）。長條視窗 strip.html 與設定頁的預覽共用，所以預覽和實際一定一樣。
// 品牌色只用在小圖、色柱與底色；額度警戒色只用在進度條與高危數字。
"use strict";
const STRIP_STYLES = {
  G1: { width: 76, name: "單家大字", short: "大字", hint: "一家：5 小時大字＋每週進度條" },
  G2: { width: 118, name: "單家雙數值", short: "雙數值", hint: "一家：5 小時與每週各一條" },
  G3: { width: 84, name: "三家直疊", short: "直疊", hint: "三家：5 小時數字＋每週進度條" },
  G4: { width: 168, name: "三家橫排", short: "橫排", hint: "三家：小圖＋5 小時大字＋每週進度條" },
  G5: { width: 226, name: "三家完整", short: "完整", hint: "三家：5 小時與每週都有進度條和數字" },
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

  /**
   * segments：長條由哪幾塊組成 [{ style, vendors, width }]（主程式 display.js 算好）。
   * rows：三家的 { vendor, short, week, month }（已用 %，讀不到為 null）。settings：{ stripBg, stripFrame, g1Week, percent }。
   * 警戒框一律畫在「那一家自己的格子」上，別家不受影響。
   */
  return (segments, rows, settings) => {
    const left = settings.percent === "left", whole = segments.length === 1;
    const shown = (u) => (known(u) ? Math.round(Math.max(0, Math.min(100, left ? 100 - u : u))) : null);
    const text = (u) => shown(u) ?? "–";
    const ink = (u, normal = "#fff") => (known(u) && u >= 80 ? hex(u) : normal);
    const worst = (r) => Math.max(known(r.short) ? r.short : 0, known(r.week) ? r.week : 0);
    const alerting = (r) => settings.stripFrame && worst(r) >= 80;
    const dot = (r) => (alerting(r) ? '<span class="g-dot"></span>' : "");
    const dark = (r, normal) => (settings.stripBg ? BRANDS[r.vendor].dark : normal);
    const track = (u, height, grow = true) => `<span class="g-track" style="${grow ? "flex:1" : "width:100%"};height:${height}px"><span class="g-fill" style="width:${shown(u) ?? 0}%;background:${hex(u)}"></span></span>`;
    // 沒有 5 小時額度的方案，大數字改放長週期那一個。
    const main = (r) => (known(r.short) ? r.short : r.week);
    // 一家一格：滿版時外框就是整條的外框；和別塊並排、或三家同一塊時，框畫在自己的格子上。
    const cell = (r, style, inner, edge = "0") => `<span class="g-cell" data-v="${r.vendor}" style="border:${alerting(r) ? `1.5px solid ${hex(worst(r))}` : edge};${style}">${inner}</span>`;
    const badge = (r) => `<span class="g-badge">${logo(r, 22)}${dot(r)}</span>`; // 紅點掛在品牌圖角上，不壓到數字

    const single = (r, style) => {
      const box = `flex:1;background:${dark(r, "transparent")};padding:0 ${whole ? 5 : 4}px;gap:${style === "G2" && whole ? 6 : 5}px;${whole ? "height:100%;border-radius:7px" : ""}`;
      if (style === "G2") {
        const line = (label, u, color) => `<span class="g-row" style="gap:4px"><span style="color:#94a3b8;width:13px">${label}</span>${track(u, 4)}<span style="color:${color};width:26px;text-align:right">${text(u)}${known(u) ? "%" : ""}</span></span>`;
        return cell(r, box, `${badge(r)}<span class="g-col" style="gap:3px;font-size:10px;font-weight:800">${line("5h", r.short, ink(r.short))}${line(r.month ? "月" : "週", r.week, ink(r.week, "#e2e8f0"))}</span>`);
      }
      // G1 自適應：每週用到 80% 時，同樣的寬度改成 G5 那種兩條——上面 5 小時、下面每週。
      if (settings.g1Week && known(r.short) && known(r.week) && r.week >= 80) {
        const two = (u) => `<span class="g-row" style="gap:3px">${track(u, 4)}<span style="color:${ink(u)};width:${left || u < 99.5 ? 14 : 20}px;text-align:right">${text(u)}</span></span>`;
        return cell(r, box, `${badge(r)}<span class="g-col" style="gap:3px;font-size:10px;font-weight:800">${two(r.short)}${two(r.week)}</span>`);
      }
      const swap = known(r.week) && !known(r.short); // 只有每週額度的方案
      const big = swap ? r.week : r.short, thin = r.week;
      const unit = !known(big) ? "" : swap ? `<span style="font-size:10px;font-weight:800;color:#e2e8f0;margin-left:2px">${r.month ? "月" : "週"}</span>` : '<span style="font-size:9px;font-weight:700;color:#94a3b8;margin-left:1px">%</span>';
      return cell(r, box, `${badge(r)}<span class="g-col" style="gap:2px"><span style="display:flex;align-items:baseline;line-height:1;white-space:nowrap"><b style="font-size:17px;font-weight:900;letter-spacing:-.5px;color:${ink(big)}">${text(big)}</b>${unit}</span>${track(thin, 4, false)}</span>`);
    };
    // 直疊：家數少就把字放大，一樣填滿高度。框貼著那一列。
    const stack = (list) => {
      const size = [0, 11.5, 10.5, 8.5][list.length], bar = size * 0.82;
      return `<span class="g-col" style="padding:0 5px;gap:${list.length === 3 ? 2.5 : 5}px">${list.map((r) => `<span class="g-row" data-v="${r.vendor}" style="gap:3px;padding:0 2px;border-radius:2px;font-size:${size}px;font-weight:800;background:${dark(r, "transparent")};${alerting(r) ? `outline:1px solid ${hex(worst(r))}` : ""}"><span style="width:3px;height:${bar}px;border-radius:1px;background:${BRANDS[r.vendor].strip};flex:none"></span><span style="color:#94a3b8;width:${size * 0.85}px">${BRANDS[r.vendor].short}</span><span style="color:${ink(main(r))};width:${size * 2.55}px">${text(main(r))}${known(main(r)) ? "%" : ""}</span>${track(r.week, size * 0.41)}</span>`).join("")}</span>`;
    };
    const across = (list) => `<span class="g-col" style="flex-direction:row;padding:0 5px;gap:2px">${list.map((r, i) => cell(r, `flex:1;padding:2px 4px;flex-direction:column;align-items:stretch;justify-content:center;gap:2px;background:${dark(r, "transparent")};${alerting(r) || !i || settings.stripBg ? "" : "border-left:1px solid #323940;border-radius:0"}`, `${dot(r)}<span class="g-row" style="gap:3px">${logo(r, 14)}<b style="font-size:13px;font-weight:900;color:${ink(main(r))}">${text(main(r))}</b></span>${track(r.week, 3.5, false)}`)).join("")}</span>`;
    const full = (list) => {
      const line = (u, color) => `<span class="g-row" style="gap:3px">${track(u, 3.5)}<span style="color:${color};width:18px;text-align:right">${text(u)}</span></span>`;
      return `<span class="g-col" style="flex-direction:row;padding:0 5px;gap:4px">${list.map((r) => cell(r, `flex:1;padding:2px 4px;gap:4px;background:${dark(r, "rgba(255,255,255,.03)")}`, `${dot(r)}${logo(r, 14)}<span class="g-col" style="gap:2.5px;font-size:8.5px;font-weight:800">${line(r.short, ink(r.short))}${line(r.week, ink(r.week, "#cbd5e1"))}</span>`, "1px solid rgba(255,255,255,.06)")).join("")}</span>`;
    };
    const draw = { G1: (list) => single(list[0], "G1"), G2: (list) => single(list[0], "G2"), G3: stack, G4: across, G5: full };
    const blocks = segments.map((s, i) => {
      const list = s.vendors.map((v) => rows.find((r) => r.vendor === v)).filter(Boolean);
      return `<span class="g-seg" style="flex:${s.width} ${s.width} 0;${i ? "border-left:1px solid #323940" : ""}${!whole && STRIP_STYLES[s.style].width <= 118 && s.style !== "G3" ? ";padding:0 3px" : ""}">${draw[s.style](list)}</span>`;
    });
    // 只有一家一塊時，警戒框就是整條的外框，不再多包一層。
    const bare = whole && segments[0].vendors.length === 1 && ["G1", "G2"].includes(segments[0].style) && alerting(rows.find((r) => r.vendor === segments[0].vendors[0]));
    return `<div class="g-widget" style="width:${segments.reduce((sum, s) => sum + s.width, 0)}px;background:#161a1e;border:${bare ? "0" : "1px solid #3f484f"}">${blocks.join("")}</div>`;
  };
})();

// 長條視窗本身：資料由主程式送來；左鍵開面板（點哪一家就標哪一家）、右鍵開選單。
// 打開「點圖示換下一家」時，一家一塊的款式點小圖換家；懸浮模式可以按住拖到別的地方。
if (window.aiqDesktop && document.documentElement.classList.contains("strip-window")) {
  const box = document.getElementById("strip");
  let cycles = false, floating = false, from = null, dragged = false;
  window.aiqDesktop.onStrip(({ rows, settings, segments }) => {
    cycles = settings.stripCycle && !settings.stripMix && (settings.strip === "G1" || settings.strip === "G2");
    floating = settings.stripSide === "float";
    box.classList.toggle("cycles", cycles);
    box.classList.toggle("floating", floating);
    box.innerHTML = segments.length ? stripHtml(segments, rows, settings) : "";
  });
  box.addEventListener("pointerdown", (event) => {
    dragged = false;
    if (!floating || event.button !== 0) return;
    from = { x: event.screenX, y: event.screenY };
    box.setPointerCapture(event.pointerId);
  });
  box.addEventListener("pointermove", (event) => {
    if (!from || dragged || Math.hypot(event.screenX - from.x, event.screenY - from.y) < 4) return;
    dragged = true;
    window.aiqDesktop.strip("dragStart");
  });
  const drop = () => { if (dragged && from) window.aiqDesktop.strip("dragEnd"); from = null; };
  box.addEventListener("pointerup", drop);
  box.addEventListener("pointercancel", drop);
  box.addEventListener("click", (event) => {
    if (dragged) return;
    // 拖動用的指標擷取會讓 click 的目標變成外框，改用游標下的元素判斷點到哪裡。
    const hit = document.elementFromPoint(event.clientX, event.clientY) || event.target;
    if (cycles && hit.closest("[data-cycle]")) window.aiqDesktop.strip("cycle");
    else window.aiqDesktop.strip("panel", hit.closest("[data-v]")?.dataset.v || "");
  });
  box.addEventListener("contextmenu", (event) => { event.preventDefault(); window.aiqDesktop.strip("menu"); });
}

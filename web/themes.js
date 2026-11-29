// 10 款主題：取自使用者定案原型（reference/prototype-final-interactive.html）
let vendorIconSeq = 0;
// 三家圖示：依使用者提供的樣式重畫（與 App 的 aiq_ic_*.xml 同一份幾何，產生器 gen.js）
const VENDOR_ICONS = {
 "Claude": "<svg viewBox=\"0 0 40 40\" width=\"100%\" height=\"100%\"><defs><linearGradient id=\"IDa\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#F7A072\"/><stop offset=\".55\" stop-color=\"#EE7A45\"/><stop offset=\"1\" stop-color=\"#D9602F\"/></linearGradient><linearGradient id=\"IDb\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#fff\" stop-opacity=\".28\"/><stop offset=\".5\" stop-color=\"#fff\" stop-opacity=\"0\"/></linearGradient></defs><path d=\"M11,0 L29,0 C35.1,0 40,4.9 40,11 L40,29 C40,35.1 35.1,40 29,40 L11,40 C4.9,40 0,35.1 0,29 L0,11 C0,4.9 4.9,0 11,0 Z\" fill=\"url(#IDa)\"/><path d=\"M11,0 L29,0 C35.1,0 40,4.9 40,11 L40,29 C40,35.1 35.1,40 29,40 L11,40 C4.9,40 0,35.1 0,29 L0,11 C0,4.9 4.9,0 11,0 Z\" fill=\"url(#IDb)\"/><path d=\"M20,16.8 L20,7 M21.43,17.14 L24.55,10.87 M22.26,17.74 L29.19,10.81 M23.03,18.98 L29.67,16.76 M23.2,20 L33,20 M22.86,21.43 L29.13,24.55 M22.26,22.26 L29.19,29.19 M21.02,23.03 L23.24,29.67 M20,23.2 L20,33 M18.57,22.86 L15.45,29.13 M17.74,22.26 L10.81,29.19 M16.97,21.02 L10.33,23.24 M16.8,20 L7,20 M17.14,18.57 L10.87,15.45 M17.74,17.74 L10.81,10.81 M18.98,16.97 L16.76,10.33\" stroke=\"#fff\" stroke-width=\"2.1\" stroke-linecap=\"round\" fill=\"none\"/></svg>",
 "Codex": "<svg viewBox=\"0 0 40 40\" width=\"100%\" height=\"100%\"><defs><linearGradient id=\"IDt\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#FFFFFF\"/><stop offset=\"1\" stop-color=\"#ECEEFF\"/></linearGradient><linearGradient id=\"IDc\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#9B8CFF\"/><stop offset=\".5\" stop-color=\"#6F6BF5\"/><stop offset=\"1\" stop-color=\"#4C5FEA\"/></linearGradient></defs><path d=\"M11,0 L29,0 C35.1,0 40,4.9 40,11 L40,29 C40,35.1 35.1,40 29,40 L11,40 C4.9,40 0,35.1 0,29 L0,11 C0,4.9 4.9,0 11,0 Z\" fill=\"url(#IDt)\"/><path d=\"M10.6,20.6 A9.4,9.4 0 1,0 29.4,20.6 A9.4,9.4 0 1,0 10.6,20.6 Z M14.1,13 A5.9,5.9 0 1,0 25.9,13 A5.9,5.9 0 1,0 14.1,13 Z M21.61,15.86 A5.9,5.9 0 1,0 33.41,15.86 A5.9,5.9 0 1,0 21.61,15.86 Z M23.46,22.29 A5.9,5.9 0 1,0 35.26,22.29 A5.9,5.9 0 1,0 23.46,22.29 Z M18.27,27.45 A5.9,5.9 0 1,0 30.07,27.45 A5.9,5.9 0 1,0 18.27,27.45 Z M9.93,27.45 A5.9,5.9 0 1,0 21.73,27.45 A5.9,5.9 0 1,0 9.93,27.45 Z M4.74,22.29 A5.9,5.9 0 1,0 16.54,22.29 A5.9,5.9 0 1,0 4.74,22.29 Z M6.59,15.86 A5.9,5.9 0 1,0 18.39,15.86 A5.9,5.9 0 1,0 6.59,15.86 Z\" fill=\"url(#IDc)\"/><path d=\"M13.8,16.6 L18.2,20.4 L13.8,24.2 M20.2,24.8 L26.4,24.8\" stroke=\"#fff\" stroke-width=\"2.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" fill=\"none\"/></svg>",
 "Gemini": "<svg viewBox=\"0 0 40 40\" width=\"100%\" height=\"100%\"><defs><linearGradient id=\"IDt\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#FFFFFF\"/><stop offset=\"1\" stop-color=\"#F1F3F8\"/></linearGradient><linearGradient id=\"IDr\" gradientUnits=\"userSpaceOnUse\" x1=\"6\" y1=\"30\" x2=\"34\" y2=\"24\"><stop offset=\"0\" stop-color=\"#2F6BFF\"/><stop offset=\"0.22\" stop-color=\"#16B8D9\"/><stop offset=\"0.4\" stop-color=\"#3DD68C\"/><stop offset=\"0.52\" stop-color=\"#FFD23F\"/><stop offset=\"0.64\" stop-color=\"#FF8A2B\"/><stop offset=\"0.76\" stop-color=\"#F43F5E\"/><stop offset=\"0.88\" stop-color=\"#D946EF\"/><stop offset=\"1\" stop-color=\"#6D5BFF\"/></linearGradient></defs><path d=\"M11,0 L29,0 C35.1,0 40,4.9 40,11 L40,29 C40,35.1 35.1,40 29,40 L11,40 C4.9,40 0,35.1 0,29 L0,11 C0,4.9 4.9,0 11,0 Z\" fill=\"url(#IDt)\"/><path d=\"M6.4,30.2 C10.4,25.6 14.6,13.2 20.6,8.6 C24.2,5.9 27.9,8.1 29.2,12.9 C30.8,18.7 32,25.6 33.8,31 C34.3,32.6 32.5,33.6 31.5,32.4 C29.2,29 27.3,22.2 25.3,18.1 C24,15.6 21.9,15.5 20.4,17.6 C17,22.3 13.6,28.4 10.2,32.7 C8.7,34.5 5.2,32.2 6.4,30.2 Z\" fill=\"url(#IDr)\"/></svg>"
};
function getVendorIconSVG(vendor, size = 20) {
  const svg = (VENDOR_ICONS[vendor] || VENDOR_ICONS.Gemini).replace(/ID/g, "vi" + (++vendorIconSeq));
  return `<div class="vendor-badge" style="width:${size + 7}px;height:${size + 7}px">${svg}</div>`;
}
const THEMES = [
  {
    id: "light-arctic", group: "light", name: "晨霧冰藍", swatch: "linear-gradient(135deg,#e0f2fe,#bae6fd)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(240,249,255,0.88), rgba(186,230,253,0.84))",
      "--w-border": "rgba(255,255,255,0.85)",
      "--w-ink": "#0f172a",
      "--w-muted": "#475569",
      "--w-card-bg": "rgba(255,255,255,0.72)",
      "--w-sub-bg": "rgba(241,245,249,0.65)",
      "--w-card-border": "rgba(148,163,184,0.35)",
      "--w-pill-bg": "rgba(255,255,255,0.75)",
      "--w-pill-border": "rgba(148,163,184,0.4)",
      "--w-track": "rgba(15,23,42,0.12)",
      "--w-gold": "#b45309",
      "--w-green": "#047857",
      "--w-shadow": "0 14px 34px rgba(15,23,42,0.28)"
    }
  },
  {
    id: "light-sakura", group: "light", name: "櫻花蜜桃", swatch: "linear-gradient(135deg,#ffe4e6,#fed7aa)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(255,241,242,0.88), rgba(254,215,170,0.84))",
      "--w-border": "rgba(255,255,255,0.88)",
      "--w-ink": "#1f1216",
      "--w-muted": "#6b4c55",
      "--w-card-bg": "rgba(255,255,255,0.74)",
      "--w-sub-bg": "rgba(255,245,247,0.65)",
      "--w-card-border": "rgba(244,63,94,0.22)",
      "--w-pill-bg": "rgba(255,255,255,0.78)",
      "--w-pill-border": "rgba(244,63,94,0.25)",
      "--w-track": "rgba(31,18,22,0.12)",
      "--w-gold": "#b45309",
      "--w-green": "#047857",
      "--w-shadow": "0 14px 34px rgba(136,19,55,0.22)"
    }
  },
  {
    id: "light-mint", group: "light", name: "薄荷青檸", swatch: "linear-gradient(135deg,#d1fae5,#fef08a)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(236,253,245,0.88), rgba(217,249,157,0.82))",
      "--w-border": "rgba(255,255,255,0.88)",
      "--w-ink": "#06281e",
      "--w-muted": "#3b6356",
      "--w-card-bg": "rgba(255,255,255,0.74)",
      "--w-sub-bg": "rgba(240,253,244,0.65)",
      "--w-card-border": "rgba(16,185,129,0.25)",
      "--w-pill-bg": "rgba(255,255,255,0.78)",
      "--w-pill-border": "rgba(16,185,129,0.28)",
      "--w-track": "rgba(6,40,30,0.12)",
      "--w-gold": "#b45309",
      "--w-green": "#047857",
      "--w-shadow": "0 14px 34px rgba(6,78,59,0.22)"
    }
  },
  {
    id: "light-lavender", group: "light", name: "極光薰衣草", swatch: "linear-gradient(135deg,#ede9fe,#fbcfe8)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(245,243,255,0.88), rgba(252,231,243,0.84))",
      "--w-border": "rgba(255,255,255,0.88)",
      "--w-ink": "#1e1b4b",
      "--w-muted": "#5b5582",
      "--w-card-bg": "rgba(255,255,255,0.74)",
      "--w-sub-bg": "rgba(250,245,255,0.65)",
      "--w-card-border": "rgba(139,92,246,0.24)",
      "--w-pill-bg": "rgba(255,255,255,0.78)",
      "--w-pill-border": "rgba(139,92,246,0.28)",
      "--w-track": "rgba(30,27,75,0.12)",
      "--w-gold": "#b45309",
      "--w-green": "#047857",
      "--w-shadow": "0 14px 34px rgba(76,29,149,0.22)"
    }
  },
  {
    id: "light-amber", group: "light", name: "香檳暖陽", swatch: "linear-gradient(135deg,#fef3c7,#e0e7ff)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(255,251,235,0.9), rgba(224,231,255,0.85))",
      "--w-border": "rgba(255,255,255,0.9)",
      "--w-ink": "#1c1917",
      "--w-muted": "#57534e",
      "--w-card-bg": "rgba(255,255,255,0.76)",
      "--w-sub-bg": "rgba(250,250,249,0.68)",
      "--w-card-border": "rgba(217,119,6,0.24)",
      "--w-pill-bg": "rgba(255,255,255,0.8)",
      "--w-pill-border": "rgba(217,119,6,0.28)",
      "--w-track": "rgba(28,25,23,0.12)",
      "--w-gold": "#b45309",
      "--w-green": "#047857",
      "--w-shadow": "0 14px 34px rgba(120,53,15,0.22)"
    }
  },
  {
    id: "dark-aurora", group: "dark", name: "深海極光", swatch: "linear-gradient(135deg,#0f172a,#1e3a8a,#065f46)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(15,23,42,0.86), rgba(30,58,138,0.78) 55%, rgba(6,78,59,0.8))",
      "--w-border": "rgba(96,165,250,0.35)",
      "--w-ink": "#f8fafc",
      "--w-muted": "#94a3b8",
      "--w-card-bg": "rgba(15,23,42,0.58)",
      "--w-sub-bg": "rgba(15,23,42,0.42)",
      "--w-card-border": "rgba(148,163,184,0.22)",
      "--w-pill-bg": "rgba(30,41,59,0.72)",
      "--w-pill-border": "rgba(148,163,184,0.28)",
      "--w-track": "rgba(255,255,255,0.12)",
      "--w-gold": "#fbbf24",
      "--w-green": "#34d399",
      "--w-shadow": "0 16px 38px rgba(0,0,0,0.52)"
    }
  },
  {
    id: "dark-cyber", group: "dark", name: "賽博紫霓", swatch: "linear-gradient(135deg,#1e1b4b,#581c87,#831843)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(24,20,56,0.88), rgba(88,28,135,0.76) 55%, rgba(131,24,67,0.78))",
      "--w-border": "rgba(232,121,249,0.35)",
      "--w-ink": "#fdf4ff",
      "--w-muted": "#cbd5e1",
      "--w-card-bg": "rgba(19,15,43,0.6)",
      "--w-sub-bg": "rgba(19,15,43,0.42)",
      "--w-card-border": "rgba(217,70,239,0.24)",
      "--w-pill-bg": "rgba(46,16,101,0.7)",
      "--w-pill-border": "rgba(217,70,239,0.3)",
      "--w-track": "rgba(255,255,255,0.14)",
      "--w-gold": "#fde047",
      "--w-green": "#4ade80",
      "--w-shadow": "0 16px 38px rgba(46,16,101,0.55)"
    }
  },
  {
    id: "dark-obsidian", group: "dark", name: "曜石熔岩", swatch: "linear-gradient(135deg,#18181b,#7c2d12)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(24,24,27,0.9), rgba(124,45,18,0.76))",
      "--w-border": "rgba(251,146,60,0.35)",
      "--w-ink": "#fafaf9",
      "--w-muted": "#a8a29e",
      "--w-card-bg": "rgba(24,24,27,0.62)",
      "--w-sub-bg": "rgba(24,24,27,0.45)",
      "--w-card-border": "rgba(251,146,60,0.22)",
      "--w-pill-bg": "rgba(39,39,42,0.78)",
      "--w-pill-border": "rgba(251,146,60,0.28)",
      "--w-track": "rgba(255,255,255,0.12)",
      "--w-gold": "#fbbf24",
      "--w-green": "#34d399",
      "--w-shadow": "0 16px 38px rgba(0,0,0,0.58)"
    }
  },
  {
    id: "dark-emerald", group: "dark", name: "翡翠夜森", swatch: "linear-gradient(135deg,#022c22,#0f766e)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(2,44,34,0.88), rgba(15,118,110,0.76))",
      "--w-border": "rgba(45,212,191,0.35)",
      "--w-ink": "#ecfdf5",
      "--w-muted": "#99f6e4",
      "--w-card-bg": "rgba(4,47,46,0.6)",
      "--w-sub-bg": "rgba(4,47,46,0.42)",
      "--w-card-border": "rgba(45,212,191,0.24)",
      "--w-pill-bg": "rgba(17,94,89,0.72)",
      "--w-pill-border": "rgba(45,212,191,0.3)",
      "--w-track": "rgba(255,255,255,0.14)",
      "--w-gold": "#fcd34d",
      "--w-green": "#6ee7b7",
      "--w-shadow": "0 16px 38px rgba(2,44,34,0.58)"
    }
  },
  {
    id: "dark-slate", group: "dark", name: "星夜鈦灰", swatch: "linear-gradient(135deg,#111827,#334155)",
    vars: {
      "--w-bg": "linear-gradient(145deg, rgba(17,24,39,0.9), rgba(51,65,85,0.82))",
      "--w-border": "rgba(203,213,225,0.28)",
      "--w-ink": "#f8fafc",
      "--w-muted": "#94a3b8",
      "--w-card-bg": "rgba(15,23,42,0.64)",
      "--w-sub-bg": "rgba(15,23,42,0.46)",
      "--w-card-border": "rgba(148,163,184,0.22)",
      "--w-pill-bg": "rgba(30,41,59,0.8)",
      "--w-pill-border": "rgba(148,163,184,0.28)",
      "--w-track": "rgba(255,255,255,0.12)",
      "--w-gold": "#fbbf24",
      "--w-green": "#34d399",
      "--w-shadow": "0 16px 38px rgba(0,0,0,0.55)"
    }
  }
];

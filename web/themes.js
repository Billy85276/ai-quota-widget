// 圖示與 10 款主題：取自使用者定案原型（reference/prototype-final-interactive.html）
function getVendorIconSVG(vendor, size = 20) {
  if (vendor === "Claude") {
    return `
    <div class="vendor-badge" style="background:linear-gradient(145deg,#f38454,#d96534);">
      <svg viewBox="0 0 32 32" width="${size}" height="${size}">
        <g stroke="#ffffff" stroke-width="2.4" stroke-linecap="round">
          <line x1="16" y1="5" x2="16" y2="27"/>
          <line x1="5" y1="16" x2="27" y2="16"/>
          <line x1="8.2" y1="8.2" x2="23.8" y2="23.8"/>
          <line x1="23.8" y1="8.2" x2="8.2" y2="23.8"/>
          <line x1="10.5" y1="6.5" x2="21.5" y2="25.5"/>
          <line x1="25.5" y1="10.5" x2="6.5" y2="21.5"/>
        </g>
        <circle cx="16" cy="16" r="3.2" fill="#e57342"/>
      </svg>
    </div>`;
  }
  if (vendor === "Codex") {
    return `
    <div class="vendor-badge" style="background:#ffffff;">
      <svg viewBox="0 0 32 32" width="${size + 2}" height="${size + 2}">
        <defs>
          <linearGradient id="cdx-cloud" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#60a5fa"/>
            <stop offset="55%" stop-color="#4f46e5"/>
            <stop offset="100%" stop-color="#3730a3"/>
          </linearGradient>
        </defs>
        <path d="M10.5 23.5h11a5.5 5.5 0 0 0 1.2-10.8A7 7 0 0 0 9.4 11.2 5.2 5.2 0 0 0 10.5 23.5z" fill="url(#cdx-cloud)"/>
        <path d="M11.5 14.5l3.2 2.4-3.2 2.4M16.5 19.5h4" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>`;
  }
  // Gemini / Antigravity 彩虹拱門
  return `
  <div class="vendor-badge" style="background:#ffffff;">
    <svg viewBox="0 0 32 32" width="${size + 2}" height="${size + 2}">
      <defs>
        <linearGradient id="gem-arch" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#2563eb"/>
          <stop offset="38%" stop-color="#06b6d4"/>
          <stop offset="68%" stop-color="#f59e0b"/>
          <stop offset="100%" stop-color="#ef4444"/>
        </linearGradient>
      </defs>
      <path d="M6.5 24.5C10.5 20.5 13 9 16.5 9s5.5 12 9 16.5" fill="none" stroke="url(#gem-arch)" stroke-width="4.2" stroke-linecap="round"/>
    </svg>
  </div>`;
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

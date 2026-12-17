// Draws every card twice (light and dark) into cards/ and writes ../README.md.
// Cards are plain SVG images: no scripts, no outside files, motion only through CSS keyframes.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
import subsetFont from "subset-font";
import * as simpleIcons from "simple-icons";

const dir = new URL("./", import.meta.url);
const cfg = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
const real = JSON.parse(await readFile(new URL("data/github.json", dir), "utf8").catch(() => "null"));
const data = real ?? sampleData();
const icons = new Map(Object.values(simpleIcons).map((i) => [i.slug, i]));
const fontFile = (w) => readFile(new URL(`node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`, dir));
const fonts = { 400: await fontFile(400), 700: await fontFile(700) };

const LOOP = 14; // seconds: build, hold, clear, build again
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n1 = (v) => +v.toFixed(1);
const num = (v) => v.toLocaleString("en-US");

// ---------- small seeded random, so cards only change when the data does ----------
function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function sampleData() {
  const r = rng(7);
  const days = [];
  for (let d = new Date("2025-01-01T00:00:00Z"); d.getUTCFullYear() === 2025; d.setUTCDate(d.getUTCDate() + 1))
    days.push([d.toISOString().slice(0, 10), r() < 0.5 ? 0 : Math.floor(r() * 8)]);
  const total = days.reduce((n, d) => n + d[1], 0);
  return { today: "2025-12-31", followers: 12, repos: 20, stars: 8, languages: { JavaScript: 60, CSS: 25, HTML: 15 }, years: [{ year: 2025, total, commits: total, days }] };
}

// ---------- drawing helpers ----------
const rect = (x, y, s, fill, extra = "") => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(s)}" height="${n1(s)}" rx="${n1(s * 0.18)}" fill="${fill}"${extra}/>`;
/** Something that appears `at` seconds into the loop. The negative delay starts every card in its finished state. */
const show = (at, body, cls = "pop") => `<g class="${cls}" style="animation-delay:${n1(at) - LOOP}s">${body}</g>`;

let used; // letters per weight in the card being drawn
const text = (x, y, size, str, { fill, weight = 400, anchor = "start" }) => {
  for (const c of String(str)) used[weight].add(c);
  return `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" xml:space="preserve">${esc(str)}</text>`;
};
/** Mono font: every letter is 0.6em wide. */
const textWidth = (str, size) => String(str).length * size * 0.6;

async function card(name, w, h, label, usesData, draw) {
  for (const mode of ["light", "dark"]) {
    const c = cfg.colors[mode];
    used = { 400: new Set(), 700: new Set() };
    let body = draw(c, mode);
    if (usesData && !real) body += text(w - 28, 40, 16, "Sample data", { fill: c.muted, anchor: "end" });
    let faces = "";
    for (const weight of [400, 700]) {
      if (!used[weight].size) continue;
      const f = await subsetFont(fonts[weight], [...used[weight]].sort().join(""), { targetFormat: "woff2" });
      faces += `@font-face{font-family:J;font-weight:${weight};src:url(data:font/woff2;base64,${f.toString("base64")}) format("woff2")}`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><style>${faces}
text{font-family:J,ui-monospace,monospace}
.pop,.drop,.flip,.off,.draw{animation-duration:${LOOP}s;animation-iteration-count:infinite;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
.pop{animation-name:pop}.drop{animation-name:drop}.draw{animation-name:draw;transform-origin:0 0;transform-box:fill-box}
.flip{animation-name:flip;transform-box:fill-box;transform-origin:center}.off{animation-name:off;opacity:0}
.sweep{animation:sweep ${LOOP}s linear infinite;opacity:0}
@keyframes pop{0%{opacity:0}3%,91%{opacity:1}94%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-46px)}4%,91%{opacity:1;transform:none}94%,100%{opacity:0;transform:none}}
@keyframes draw{0%{transform:scaleY(0)}16%,91%{transform:none;opacity:1}94%{opacity:0;transform:none}100%{opacity:0;transform:scaleY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}4%,91%{opacity:1;transform:none}94%,100%{opacity:0;transform:scaleX(0)}}
@keyframes off{0%{opacity:0}2%{opacity:1}9%{opacity:1}12%,100%{opacity:0}}
@keyframes sweep{0%,30%{opacity:0;transform:translateX(0)}33%{opacity:.38}44%{opacity:.38}47%,100%{opacity:0;transform:translateX(900px)}}
@media (prefers-reduced-motion:reduce){.pop,.drop,.flip,.off,.draw,.sweep{animation:none}}
</style><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>${body}</svg>`;
    await writeFile(new URL(`cards/${name}-${mode}.svg`, dir), svg);
  }
}

const heading = (c, title, note, w) =>
  rect(36, 33, 16, c.squares[3]) + text(64, 48, 22, title, { fill: c.text, weight: 700 }) + (note ? text(w - 36, 48, 18, note, { fill: c.muted, anchor: "end" }) : "");

// ---------- colours ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (a) => "#" + a.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
/** 5 square colours stretched to 7 shades. */
const shades7 = (sq) => Array.from({ length: 7 }, (_, i) => {
  const p = (i / 6) * 4, k = Math.min(3, Math.floor(p)), a = hex(sq[k]), b = hex(sq[k + 1]);
  return toHex(a.map((v, j) => v + (b[j] - v) * (p - k)));
});
const lum = (h) => { const [r, g, b] = hex(h).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ---------- 1. header ----------
const N = 40;
const photo = await sharp(await readFile(new URL("avatar.png", dir))).resize(N * 4, N * 4).sharpen({ sigma: 6, m1: 2, m2: 4 }).resize(N, N).ensureAlpha().raw().toBuffer();
const pixels = Array.from({ length: N * N }, (_, i) => {
  const [r, g, b, a] = photo.subarray(i * 4, i * 4 + 4);
  return a < 128 ? null : 0.3 * r + 0.59 * g + 0.11 * b;
});
const levels = (() => {
  // spread the photo's own brightness range over the 7 shades
  const s = pixels.filter((v) => v !== null).sort((a, b) => a - b);
  const lo = s[Math.floor(s.length * 0.04)], hi = s[Math.floor(s.length * 0.9)];
  return pixels.map((v) => (v === null ? null : Math.round(Math.min(1, Math.max(0, (v - lo) / (hi - lo))) ** 1.25 * 5) + 1));
})();

const GLYPHS = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110", C: "01111 10000 10000 10000 10000 10000 01111",
  D: "11110 10001 10001 10001 10001 10001 11110", E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01111 10000 10000 10011 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001", I: "11111 00100 00100 00100 00100 00100 11111",
  J: "00111 00010 00010 00010 00010 10010 01100", K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 11001 10101 10011 10001 10001 10001", O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000", Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100", U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100", W: "10001 10001 10001 10101 10101 11011 10001", X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
};

function header(c, mode) {
  const sh = shades7(c.squares), size = 9, left = 30, top = 30;
  let out = "";
  // the face builds along diagonals
  const empty = [], groups = {};
  levels.forEach((l, i) => {
    const x = i % N, y = Math.floor(i / N), X = left + x * size, Y = top + y * size;
    empty.push(rect(X, Y, size - 1.4, c.squares[0]));
    if (l !== null) (groups[Math.floor((x + y) / 3)] ??= []).push(rect(X, Y, size - 1.4, sh[mode === "dark" ? l : 7 - l]));
  });
  out += empty.join("") + Object.entries(groups).map(([k, g]) => show(0.2 + k * 0.08, g.join(""))).join("");

  // the name, on a contribution grid
  const name = cfg.headerName.toUpperCase().slice(0, 8), cols = name.length * 6 + 1, rows = 11;
  const x0 = 436, W = 1280 - x0 - 36, cell = Math.min(W / cols, 22), y0 = 58;
  const lit = (x, y) => { const i = x - 1, r = y - 2; return r >= 0 && r < 7 && i >= 0 && i % 6 < 5 && GLYPHS[name[Math.floor(i / 6)]]?.split(" ")[r][i % 6] === "1"; };
  const r = rng(11), on = {}, noise = {};
  for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
    const X = x0 + x * cell, Y = y0 + y * cell, v = r();
    out += rect(X, Y, cell - 3, c.squares[0]);
    if (v < 0.5) (noise[x] ??= []).push(rect(X, Y, cell - 3, c.squares[v < 0.2 ? 2 : 1]));
    if (lit(x, y)) (on[x] ??= []).push(rect(X, Y, cell - 3, c.squares[(x * 7 + y * 3) % 5 === 0 ? 4 : 3]));
  }
  out += Object.entries(noise).map(([x, g]) => show(0.1 + x * 0.03, g.join(""), "off")).join("");
  out += Object.entries(on).map(([x, g]) => show(1.4 + x * 0.06, g.join(""))).join("");
  const H = rows * cell;
  out += `<defs><linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="n">${Object.values(on).flat().join("")}</clipPath></defs><g clip-path="url(#n)"><rect class="sweep" x="${x0 - 100}" y="${y0}" width="120" height="${n1(H)}" fill="url(#s)"/></g>`;
  const ty = y0 + H + 40;
  out += show(2.6, text(x0, ty, 26, cfg.role, { fill: c.text, weight: 700 }));
  out += show(2.9, text(x0, ty + 34, 20, cfg.tagline, { fill: c.muted }));
  out += text(1280 - 36, ty, 20, cfg.location, { fill: c.muted, anchor: "end" });
  return out;
}

// ---------- 2. about ----------
const hash = (s) => { let h = 0x811c9dc5; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0").slice(0, 7); };
const aboutH = 96 + cfg.about.length * 50;
function about(c) {
  let out = heading(c, "git log --graph", "main", 1280);
  const y = (i) => 106 + i * 50;
  out += show(0.2, `<rect x="47" y="${y(0)}" width="4" height="${y(cfg.about.length - 1) - y(0)}" fill="${c.squares[3]}"/>`, "draw");
  cfg.about.forEach((a, i) => {
    let x = 78, row = rect(39, y(i) - 10, 20, c.squares[3]);
    const add = (t, fill, weight) => { row += text(x, y(i) + 7, 21, t, { fill, weight }); x += textWidth(t, 21) + 14; };
    add(hash(a.message), c.accent);
    if (i === 0) add("(HEAD -> main)", c.accent, 700);
    add(a.message, c.text);
    row += text(1244, y(i) + 7, 19, a.date, { fill: c.muted, anchor: "end" });
    out += show(0.4 + i * 0.45, row);
  });
  return out;
}

// ---------- 3. stack ----------
/** Line icons for tools simple-icons doesn't have (24x24 stroke paths). */
const LINE_ICONS = {
  nmap: "M12 5c5 0 9 4 10 7-1 3-5 7-10 7S3 15 2 12c1-3 5-7 10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  openai: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 3v18M4 7.5l16 9M20 7.5l-16 9",
};
const stackSize = (s) => { const per = s.wide ? 10 : 5; return { per, w: s.wide ? 1280 : 630, h: 78 + Math.ceil(s.tools.length / per) * 120 + 16 }; };
const stack = (s) => (c) => {
  const { per, w } = stackSize(s), gap = 12, tw = (w - 72 - gap * (per - 1)) / per;
  let out = heading(c, s.title, `${s.tools.length} skills`, w);
  s.tools.forEach(([slug, label], i) => {
    const x = 36 + (i % per) * (tw + gap), y = 78 + Math.floor(i / per) * 120, icon = icons.get(slug), k = 42 / 24, ix = x + tw / 2 - 21;
    if (!icon && !LINE_ICONS[slug]) throw new Error(`No logo for "${slug}": add a line icon to LINE_ICONS`);
    const brand = icon && contrast(`#${icon.hex}`, c.card) >= 2.6 ? `#${icon.hex}` : c.text;
    const d = icon ? `<path d="${icon.path}" fill="${brand}"/>` : `<path d="${LINE_ICONS[slug]}" fill="none" stroke="${c.text}" stroke-width="1.6" stroke-linejoin="round"/>`;
    const size = Math.min(16, (tw - 8) / (label.length * 0.6));
    out += show(0.2 + i * 0.1,
      `<rect x="${n1(x)}" y="${y}" width="${n1(tw)}" height="108" rx="10" fill="${c.squares[0]}"/><g transform="translate(${n1(ix)} ${y + 16}) scale(${k})">${d}</g>` +
      text(x + tw / 2, y + 91, n1(size), label, { fill: c.text, anchor: "middle" }), "flip");
  });
  return out;
};

// ---------- 4. contributions, every year ----------
const allDays = data.years.flatMap((y) => y.days).filter(([d]) => d <= data.today);
const total = data.years.reduce((n, y) => n + y.total, 0);
const activeDays = allDays.filter((d) => d[1] > 0).length;
const streaks = (() => {
  let best = { n: 0 }, run = { n: 0 };
  for (const [d, n] of allDays) {
    run = n ? { n: run.n + 1, from: run.n ? run.from : d, to: d } : { n: 0 };
    if (run.n > best.n) best = run;
  }
  // today may simply not have started yet
  let cur = 0;
  for (let i = allDays.length - 1 - (allDays.at(-1)?.[1] ? 0 : 1); i >= 0 && allDays[i][1]; i--) cur++;
  return { best, cur };
})();
const short = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const cell = 22.4, yearH = 34 + 7 * cell + 22, contribH = Math.round(190 + data.years.length * yearH + 8);
/** The first and last day worth drawing: nothing before the account existed, nothing after today. */
const since = data.createdAt ?? data.years[0].days[0][0];
// Every year as a calendar, newest first.
const calendar = [...data.years].reverse().map((year, yi) => {
  const first = new Date(year.days[0][0] + "T00:00:00Z").getUTCDay();
  return {
    year: year.year, y0: 190 + yi * yearH + 34,
    days: year.days.map(([d, n], i) => ({ d, n, col: Math.floor((i + first) / 7), row: (i + first) % 7 })).filter((q) => q.d >= since && q.d <= data.today),
  };
});
/**
 * The dragon's flight: in every year it goes for the nearest filled square, then flies down the margin to the next year.
 * A square empties when the head reaches it and fills again a few seconds later.
 */
const DRAGON = { speed: 12, start: 0.6, regrow: 7, body: 15 }; // speed in squares per second
const flight = (() => {
  const pts = [], meals = new Map();
  let col = -1, row = 0, dist = 0, across = true;
  const point = (y0) => pts.push({ x: 36 + (col + 0.5) * cell - 1.5, y: y0 + (row + 0.5) * cell - 1.5, t: DRAGON.start + dist / DRAGON.speed });
  const move = (c, w, y0) => {
    const h = () => { if (c !== col) { dist += Math.abs(c - col); col = c; across = true; point(y0); } };
    const v = () => { if (w !== row) { dist += Math.abs(w - row); row = w; across = false; point(y0); } };
    across ? (h(), v()) : (v(), h()); // keep going straight first
  };
  point(calendar[0].y0);
  calendar.forEach((year, i) => {
    const left = year.days.filter((q) => q.n);
    const far = (q) => Math.abs(q.col - col) + Math.abs(q.row - row) + q.col * 0.02;
    while (left.length) {
      const q = left.reduce((m, n) => (far(n) < far(m) ? n : m));
      left.splice(left.indexOf(q), 1);
      move(q.col, q.row, year.y0);
      meals.set(q.d, DRAGON.start + dist / DRAGON.speed);
    }
    move(col > 26 ? 53.2 : -1, row, year.y0);
    const next = calendar[i + 1];
    if (next) {
      dist += (next.y0 - year.y0) / cell - row;
      row = 0;
      point(next.y0);
      across = false;
    }
  });
  return { pts, meals, loop: Math.ceil(pts.at(-1).t + 3) };
})();
/** Position and heading at every turn. The heading always takes the short way round. */
const flightKeyframes = (() => {
  const { pts, loop } = flight, pct = (t) => `${((t / loop) * 100).toFixed(3)}%`, stops = [];
  const at = (t, x, y, a, o = 1) => stops.push(`${pct(t)}{opacity:${o};transform:translate(${n1(x)}px,${n1(y)}px) rotate(${a}deg)}`);
  let angle = 0;
  at(0, pts[0].x, pts[0].y, 0, 0);
  pts.forEach((p, i) => {
    const q = pts[i + 1];
    at(p.t, p.x, p.y, angle);
    if (!q) return;
    const to = Math.abs(q.x - p.x) > Math.abs(q.y - p.y) ? (q.x > p.x ? 0 : 180) : q.y > p.y ? 90 : 270;
    const turn = ((((to - angle) % 360) + 540) % 360) - 180;
    if (!turn) return;
    angle += turn;
    const k = Math.min(0.45, 0.04 / (q.t - p.t));
    at(p.t + (q.t - p.t) * k, p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, angle);
  });
  const end = pts.at(-1);
  at(end.t + 0.4, end.x, end.y, angle, 0);
  stops.push(`100%{opacity:0;transform:translate(${n1(end.x)}px,${n1(end.y)}px) rotate(${angle}deg)}`);
  return stops.join("");
})();

/** Seen from above, facing right, so it reads the same in every direction. */
function dragon(c) {
  const red = "#E1141A", deep = "#8E0B10", gold = "#FFC24B", line = `stroke="${c.text}" stroke-width="1.4" stroke-linejoin="round"`;
  const part = (k, body) => `<g class="d" style="animation-delay:${((k * 0.62) / DRAGON.speed - flight.loop).toFixed(3)}s">${body}</g>`;
  let out = "";
  for (let k = DRAGON.body; k >= 1; k--) {
    const w = 12.5 - k * 0.58; // half width, thinner towards the tail
    let body = `<ellipse rx="${n1(w * 0.95 + 2)}" ry="${n1(w)}" fill="${k % 2 ? red : deep}" ${line}/><path d="M${n1(w * 0.6)} 0L${n1(-w * 0.6)} ${n1(-w * 0.42)}V${n1(w * 0.42)}z" fill="${gold}"/>`;
    if (k === DRAGON.body) body = `<path d="M8 0L-4 -9L-1 0L-4 9z" fill="${gold}" ${line}/>` + body;
    if (k === 4) body = [1, -1].map((m) => `<g class="w"><path d="M8 ${m * 7}C6 ${m * 24} -4 ${m * 33} -20 ${m * 36}C-14 ${m * 29} -15 ${m * 25} -22 ${m * 22}C-15 ${m * 19} -14 ${m * 15} -18 ${m * 11}L-8 ${m * 7}z" fill="${deep}" ${line}/><path d="M6 ${m * 9}L-15 ${m * 32}M2 ${m * 9}L-17 ${m * 21}" stroke="${gold}" stroke-width="1.4"/></g>`).join("") + body;
    out += part(k, body);
  }
  out += part(0,
    `<g class="f"><path d="M20 0C28 -10 36 -6 48 0C36 6 28 10 20 0z" fill="${gold}"/><path d="M20 0C27 -5 32 -3 39 0C32 3 27 5 20 0z" fill="#FF6A1A"/></g>` +
    [1, -1].map((m) => `<path d="M-4 ${m * 8}L-20 ${m * 17}L-11 ${m * 5}z" fill="${gold}" ${line}/>`).join("") +
    `<path d="M-12 0C-12 -11 -3 -14 5 -11L15 -7C22 -6 23 -3 23 0C23 3 22 6 15 7L5 11C-3 14 -12 11 -12 0z" fill="${red}" ${line}/><path d="M-9 0L2 -3L12 0L2 3z" fill="${deep}"/>` +
    [1, -1].map((m) => `<ellipse cx="5" cy="${m * 6.4}" rx="3.4" ry="2.6" fill="${gold}"/><circle cx="6" cy="${m * 6.4}" r="1.3" fill="#140A0B"/><circle cx="19" cy="${m * 2.6}" r="1" fill="#140A0B"/>`).join(""));
  return out;
}

function contributions(c) {
  const x0 = 36, s = cell - 3, { loop, meals } = flight, pct = (t) => `${((t / loop) * 100).toFixed(2)}%`;
  let out = `<style>.e{animation:e ${loop}s linear infinite}@keyframes e{0%{opacity:1}.4%,${pct(DRAGON.regrow)}{opacity:0}${pct(DRAGON.regrow + 0.5)},100%{opacity:1}}
.d{opacity:0;animation:d ${loop}s linear infinite}@keyframes d{${flightKeyframes}}
.w{animation:w .5s ease-in-out infinite alternate}@keyframes w{to{transform:scaleY(.62)}}
.f{transform-origin:20px 0;animation:f .22s ease-in-out infinite alternate}@keyframes f{from{transform:scale(.6,.8)}}
@media (prefers-reduced-motion:reduce){.e,.d,.w,.f{animation:none}}</style>`;
  out += heading(c, "Streak", `${num(total)} contributions`, 1280);
  for (const { year, y0, days } of calendar) {
    out += text(x0, y0 - 12, 17, String(year), { fill: c.text, weight: 700 });
    for (const { d, n, col, row } of days) {
      const X = x0 + col * cell, Y = y0 + row * cell;
      if (d.endsWith("-01") && !d.endsWith("-01-01")) out += text(X, y0 - 12, 16, new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3), { fill: c.muted });
      out += rect(X, Y, s, c.squares[0]);
      if (!n) continue;
      const best = streaks.best.n > 1 && d >= streaks.best.from && d <= streaks.best.to;
      out += rect(X, Y, s, c.squares[best || n >= 8 ? 4 : n >= 3 ? 3 : 2], `${best ? ` stroke="${c.text}" stroke-width="2"` : ""} class="e" style="animation-delay:${(meals.get(d) - loop).toFixed(2)}s"`);
    }
  }
  const figures = [
    [num(total), `total since ${data.years[0].year}`],
    [num(activeDays), "active days"],
    [`${streaks.best.n} days`, streaks.best.n ? `${short(streaks.best.from)} - ${short(streaks.best.to)}, longest` : "longest streak"],
    [`${streaks.cur} ${streaks.cur === 1 ? "day" : "days"}`, "current streak"],
  ], step = 1208 / figures.length;
  figures.forEach(([v, k], i) => (out += show(0.3 + i * 0.3, text(36 + i * step, 120, 46, v, { fill: i ? c.text : c.accent, weight: 700 }) + text(36 + i * step, 150, 17, k, { fill: c.muted }))));
  return out + dragon(c);
}

// ---------- 5. stats ----------
const stats = [["Contribs", total], ["Active", activeDays], ["Best day", Math.max(0, ...allDays.map((d) => d[1]))], ["Repos", data.repos], ["PRs", data.pullRequests ?? 0], ["Issues", data.issues ?? 0], ["Stars", data.stars], ["Followers", data.followers]].filter((s) => s[1] > 0).slice(0, 5);
function statTowers(c) {
  let out = heading(c, "Stats", `since ${data.years[0].year}`, 630);
  const max = Math.log10(Math.max(...stats.map((s) => s[1])) + 1), colW = 558 / stats.length, b = 24, baseY = 352;
  stats.forEach(([label, v], i) => {
    const h = v && Math.max(1, Math.round((Math.log10(v + 1) / max) * 8)), cx = 36 + colW * i + colW / 2;
    for (let k = 0; k < h; k++) {
      const fill = c.squares[Math.min(4, 1 + Math.floor((k / 8) * 4))];
      out += show(0.2 + i * 0.25 + k * 0.1, [-1, 0, 1].map((m) => rect(cx - b / 2 + m * (b + 2), baseY - (k + 1) * (b + 2), b, fill)).join(""), "drop");
    }
    out += show(0.6 + i * 0.25 + h * 0.1, text(cx, baseY - h * (b + 2) - 12, 24, num(v), { fill: c.text, weight: 700, anchor: "middle" }));
    out += text(cx, baseY + 28, 17, label, { fill: c.muted, anchor: "middle" });
  });
  return out;
}

// ---------- 6. languages ----------
const langs = (() => {
  const all = Object.entries(data.languages).sort((a, b) => b[1] - a[1]), sum = all.reduce((n, l) => n + l[1], 0) || 1;
  const list = all.slice(0, 4).map(([name, s]) => ({ name, exact: (s / sum) * 100 }));
  const rest = 100 - list.reduce((n, l) => n + l.exact, 0);
  if (rest > 0.01) list.push({ name: "Other", exact: rest });
  // whole squares that add up to exactly 100
  list.forEach((l) => (l.n = Math.floor(l.exact)));
  for (let left = 100 - list.reduce((n, l) => n + l.n, 0); left > 0; left--) [...list].sort((a, b) => b.exact - b.n - (a.exact - a.n))[0].n++;
  return list.filter((l) => l.n > 0);
})();
function languages(c, mode) {
  let out = heading(c, "Languages", "1 square = 1%", 630), i = 0;
  const pal = [c.squares[3], c.squares[4], c.squares[2], c.text, c.muted], s = 29;
  langs.forEach((l, li) => {
    for (let k = 0; k < l.n; k++, i++) out += show(0.2 + i * 0.03, rect(36 + (i % 10) * s, 84 + Math.floor(i / 10) * s, s - 4, pal[li]));
    const y = 104 + li * 56;
    out += rect(364, y - 14, 18, pal[li]) + text(394, y + 1, 20, l.name, { fill: c.text }) + text(594, y + 1, 20, `${l.n}%`, { fill: c.muted, anchor: "end" });
  });
  return out;
}

// ---------- 7. email and footer ----------
const email = (c) => {
  const g = icons.get("gmail"), w = 42 + 22 + textWidth(cfg.email, 26), x = (1280 - w) / 2;
  return show(0.3, `<g transform="translate(${n1(x)} 34) scale(1.75)"><path d="${g.path}" fill="${c.accent}"/></g>` + text(x + 64, 64, 26, cfg.email, { fill: c.text, weight: 700 }));
};
function footer(c) {
  let out = text(36, 58, 22, "$ ", { fill: c.accent, weight: 700 }) + text(36 + textWidth("$ ", 22), 58, 22, "git push origin main", { fill: c.text });
  for (let i = 0; i < 48; i++) out += rect(36 + i * 25.2, 84, 21, c.squares[0]) + show(0.8 + i * 0.06, rect(36 + i * 25.2, 84, 21, c.squares[i < 16 ? 2 : i < 34 ? 3 : 4]));
  return out + show(4, text(36, 142, 22, "Everything up-to-date", { fill: c.muted }));
}

// ---------- write everything ----------
await rm(new URL("cards/", dir), { recursive: true, force: true });
await mkdir(new URL("cards/", dir), { recursive: true });
const alt = {
  header: `${cfg.fullName}, ${cfg.role}, ${cfg.location}`,
  about: `About: ${cfg.about.map((a) => a.message).join("; ")}`,
  contributions: `${num(total)} contributions since ${data.years[0].year}, longest streak ${streaks.best.n} days`,
  stats: `Stats: ${stats.map(([k, v]) => `${k} ${num(v)}`).join(", ")}`,
  languages: `Languages: ${langs.map((l) => `${l.name} ${l.n}%`).join(", ")}`,
  email: `Email ${cfg.email}`,
  footer: "git push origin main: everything up-to-date",
};
for (const s of cfg.stacks) alt[s.id] = `${s.title}: ${s.tools.map((t) => t[1]).join(", ")}`;
await card("header", 1280, 420, alt.header, false, header);
await card("about", 1280, aboutH, alt.about, false, about);
await card("contributions", 1280, contribH, alt.contributions, true, contributions);
for (const s of cfg.stacks) { const z = stackSize(s); await card(s.id, z.w, z.h, alt[s.id], false, stack(s)); }
await card("stats", 630, 410, alt.stats, true, statTowers);
await card("languages", 630, 410, alt.languages, true, languages);
await card("email", 1280, 110, alt.email, false, email);
await card("footer", 1280, 172, alt.footer, false, footer);

const pic = (id, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${id}-dark.svg"><img src="profile/cards/${id}-light.svg" width="${width}" alt="${esc(alt[id])}"></picture>`;
const wide = cfg.stacks.filter((s) => s.wide).map((s) => pic(s.id, "100%"));
const half = cfg.stacks.filter((s) => !s.wide).map((s) => pic(s.id, "49%"));
await writeFile(new URL("../README.md", dir), `<!-- Written by profile/render.mjs. Edit profile/config.json instead. -->
<div align="center">

${[pic("header", "100%"), pic("about", "100%"), ...wide, half.join(" "), `${pic("stats", "49%")} ${pic("languages", "49%")}`, pic("contributions", "100%"), `<a href="mailto:${cfg.email}">${pic("email", "100%")}</a>`, pic("footer", "100%")].join("\n\n")}

</div>
`);
console.log(`Rendered ${total} contributions, best streak ${streaks.best.n}, current ${streaks.cur}, ${cfg.stacks.reduce((n, s) => n + s.tools.length, 0)} skills${real ? "" : " (sample data)"}`);

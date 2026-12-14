(() => {
  "use strict";

  /* ---------- Clock & storage ---------- */

  const params = new URLSearchParams(location.search);
  const DEMO = params.has("demo");
  // Chỉnh giờ bằng ?now= chỉ dùng khi chạy thử ở máy, để không ai "tua" ngày trên bản thật.
  const clockOverride = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? params.get("now") : null;
  const now = () => (clockOverride ? new Date(clockOverride) : DEMO ? new Date(new Date().getFullYear(), 11, 23, 20) : new Date());

  const KEY = DEMO ? "caythong.demo" : "caythong.v1";
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };

  function seasonEnd(year) { return new Date(year, 11, 23, 18, 0, 0); } // tối 23/12, 18:00

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  }
  function save() { if (!DEMO) localStorage.setItem(KEY, JSON.stringify(state)); }

  function freshState() {
    const t = now();
    let start = t;
    // Sau tối 23/12 thì mùa trồng tính sang năm sau, bắt đầu từ 1/12.
    if (t >= seasonEnd(t.getFullYear())) start = new Date(t.getFullYear() + 1, 11, 1);
    return { start: dayKey(start), days: {}, decor: [] };
  }

  let state = load() || freshState();

  if (DEMO) {
    const y = now().getFullYear();
    state = { start: `${y}-12-14`, days: {}, decor: [] };
    for (let d = 14; d <= 23; d++) {
      const k = `${y}-12-${pad(d)}`;
      const band = waterBand(k);
      state.days[k] = { water: (band.lo + band.hi) / 2, over: false, fed: isFeedDay(k) };
    }
  }

  const END = seasonEnd(parseKey(state.start).getFullYear());

  /* ---------- Care rules ---------- */

  // Mức nước cây cần mỗi ngày thay đổi theo ngày, nằm trong một vạch rộng 14%.
  function waterBand(k) {
    const d = parseKey(k).getDate();
    const lo = 30 + ((d * 17) % 33);
    return { lo, hi: lo + 14 };
  }
  // Lá kim ngả vàng vào các ngày 15, 18, 21: chỉ những ngày đó mới cần bón phân.
  function isFeedDay(k) { return parseKey(k).getDate() % 3 === 0; }

  function seasonDays() {
    const out = [];
    const d = parseKey(state.start);
    const last = parseKey(dayKey(END));
    while (d <= last) { out.push(dayKey(d)); d.setDate(d.getDate() + 1); }
    return out;
  }

  function rec(k) { return state.days[k] || (state.days[k] = { water: 0, over: false, fed: false }); }

  function waterOk(k) {
    const r = state.days[k]; if (!r || r.over) return false;
    const b = waterBand(k); return r.water >= b.lo && r.water <= b.hi;
  }
  function feedOk(k) { const fed = !!(state.days[k] && state.days[k].fed); return isFeedDay(k) ? fed : !fed; }
  function dayDone(k) { return waterOk(k) && feedOk(k); }

  // Trạng thái của một ngày: good | bad | today | future
  function dayStatus(k) {
    const t = now();
    const ended = t >= END;
    const tk = dayKey(t);
    const r = state.days[k];
    if (r && (r.over || (!isFeedDay(k) && r.fed))) return "bad"; // sai thì sai luôn
    if (dayDone(k)) return "good";
    if (!ended && k === tk) return "today";
    if (k > tk) return "future";
    return "bad";
  }

  function failReason(k) {
    const r = state.days[k];
    if (!r || (!r.water && !r.fed)) return "bỏ lỡ";
    if (r.over) return "tưới quá tay, úng rễ";
    if (!isFeedDay(k) && r.fed) return "bón phân thừa";
    if (!waterOk(k)) return "thiếu nước";
    if (isFeedDay(k) && !r.fed) return "quên bón phân";
    return "chưa xong";
  }

  /* ---------- Tree drawing ---------- */

  const NS = "http://www.w3.org/2000/svg";
  const el = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const a in attrs) n.setAttribute(a, attrs[a]); return n; };

  const treeBody = document.getElementById("treeBody");
  const decorLayer = document.getElementById("decor");
  const treeSvg = document.getElementById("tree");

  let tiers = []; // triangles for hit testing
  let apex = { x: 200, y: 60 };
  let lastGrowth = null;

  function growth() {
    const days = seasonDays();
    const good = days.filter((k) => dayStatus(k) === "good").length;
    return { good, total: days.length, g: days.length ? good / days.length : 0 };
  }

  // Bộ sinh số ngẫu nhiên có hạt giống: cây giữ nguyên dáng giữa các lần vẽ.
  function rng(seed) {
    return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  }

  const PAL = {
    green: { deep: "#0f2a1c", dark: "#18402b", mid: "#245a3c", light: "#357552", tip: "#558a5e", twig: "#3b2a1c" },
    yellow: { deep: "#2a2e12", dark: "#434a1d", mid: "#626b2b", light: "#848b3f", tip: "#b8b465", twig: "#4a3820" },
  };

  // Một nhánh lá kim: cành chính là đường cong bậc hai, lá kim mọc hai bên và hướng ra ngoài.
  function spray(out, x0, y0, x1, y1, sag, len, rand, opts = {}) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 + sag;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(5, Math.round(dist / (opts.gap || 2.4)));
    const from = opts.from ?? 0.1, to = opts.to ?? 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (t < from || t > to) continue;
      const u = 1 - t;
      const px = u * u * x0 + 2 * u * t * mx + t * t * x1;
      const py = u * u * y0 + 2 * u * t * my + t * t * y1;
      const tx = 2 * u * (mx - x0) + 2 * t * (x1 - mx);
      const ty = 2 * u * (my - y0) + 2 * t * (y1 - my);
      const a = Math.atan2(ty, tx);
      const L = len * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (0.8 + 0.4 * rand());
      for (const side of [-1, 1]) {
        const an = a + side * (0.7 + 0.45 * rand());
        const dx = Math.cos(an) * L, dy = Math.sin(an) * L + L * 0.22;
        out.push(`M${px.toFixed(1)} ${py.toFixed(1)}l${dx.toFixed(1)} ${dy.toFixed(1)}`);
      }
    }
    if ((opts.to ?? 1) === 1) {
      for (let k = 0; k < 3; k++) {
        const a = Math.atan2(y1 - my, x1 - mx) + (k - 1) * 0.35;
        out.push(`M${x1.toFixed(1)} ${y1.toFixed(1)}l${(Math.cos(a) * len * 0.7).toFixed(1)} ${(Math.sin(a) * len * 0.7).toFixed(1)}`);
      }
    }
  }

  function drawTree(g, yellow) {
    treeBody.replaceChildren();
    const P = yellow ? PAL.yellow : PAL.green;
    const rand = rng(20261223);
    const cx = 200, base = 458;
    const H = 60 + 345 * g;
    const W = H * 0.74;
    const top = base - 22 - H;
    const n = Math.round(5 + 15 * g); // số tầng cành
    const len = 4.5 + 6 * Math.min(1, H / 260); // độ dài lá kim
    apex = { x: cx, y: top };

    const layers = { deep: [], dark: [], mid: [], light: [], tip: [], twig: [] };

    // thân cây
    const trunkW = 4 + 16 * g;
    const trunk = el("path", { d: `M${cx - trunkW / 2} ${base + 4} L${cx - trunkW * 0.2} ${top + H * 0.5} L${cx + trunkW * 0.2} ${top + H * 0.5} L${cx + trunkW / 2} ${base + 4} Z`, fill: "url(#bark)" });

    let lowest = top;
    // Mỗi tầng là một vòng cành mọc quanh thân. Cành chĩa ra sau thì tối và nằm dưới,
    // cành chĩa về phía người xem thì sáng, ngắn lại theo phối cảnh và che thân cây.
    const branches = [];
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 1 : i / (n - 1);
      const y = top + H * 0.06 + H * 0.87 * Math.pow(f, 1.04) + (rand() - 0.5) * (H / n) * 0.4;
      const reach = (W / 2) * (0.1 + 0.9 * f);
      const m = 6 + Math.round(f * 5);
      const off = rand() * Math.PI * 2;
      for (let k = 0; k < m; k++) {
        const th = off + (k / m) * Math.PI * 2 + (rand() - 0.5) * 0.5;
        const r = reach * (0.78 + 0.3 * rand());
        const depth = Math.sin(th); // >0: hướng về người xem
        const dx = Math.cos(th) * r;
        const dy = r * (0.14 + 0.08 * rand()) + depth * r * 0.22;
        branches.push({ y, dx, dy, r, depth, side: Math.cos(th) });
        lowest = Math.max(lowest, y + dy);
      }
    }
    branches.sort((p, q) => p.depth - q.depth);
    for (const br of branches) {
      const x0 = cx, y0 = br.y;
      const x1 = cx + br.dx, y1 = br.y + br.dy;
      const sag = br.r * 0.14;
      const lightness = (br.depth + 1) / 2 * 0.75 + (br.side < 0 ? 0.25 : 0) + (rand() - 0.5) * 0.25;
      const L = len * (0.85 + 0.3 * rand());
      if (br.depth < -0.25) {
        spray(layers.deep, x0, y0, x1, y1, sag, L * 1.15, rand, { from: 0.02, gap: 2.6 });
      } else if (lightness < 0.45) {
        spray(layers.dark, x0, y0, x1, y1, sag, L, rand, { from: 0.04, gap: 2.4 });
      } else {
        layers.twig.push(`M${x0} ${y0}Q${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2 + sag).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`);
        spray(lightness > 0.75 ? layers.light : layers.mid, x0, y0, x1, y1, sag, L, rand, { from: 0.06, to: 0.8, gap: 2.2 });
        spray(layers.tip, x0, y0, x1, y1, sag, L * 0.85, rand, { from: 0.8, gap: 2.2 });
      }
    }

    // ngọn cây
    spray(layers.light, cx, top + H * 0.12, cx, top, 0, len * 0.8, rand, { from: 0, gap: 2 });
    tiers = [{ ax: cx, ay: top + H * 0.04, by: lowest, cx2: cx + W / 2 * 0.88 }];

    const path = (d, stroke, w) => el("path", { d: d.join(""), stroke, "stroke-width": w, "stroke-linecap": "round", fill: "none" });
    treeBody.append(
      trunk,
      path(layers.deep, P.deep, 2.8),
      path(layers.dark, P.dark, 2.2),
      path(layers.twig, P.twig, 1.1),
      path(layers.mid, P.mid, 1.7),
      path(layers.light, P.light, 1.5),
      path(layers.tip, P.tip, 1.3),
    );
  }

  /* ---------- Decorations ---------- */

  const ITEMS = [
    { id: "star", name: "Ngôi sao", once: true },
    { id: "red", name: "Châu đỏ" },
    { id: "gold", name: "Châu vàng" },
    { id: "bell", name: "Chuông" },
    { id: "light", name: "Đèn nháy" },
    { id: "cane", name: "Kẹo gậy" },
  ];

  function ornament(type, x, y) {
    const g = el("g", { class: "ornament", transform: `translate(${x} ${y})`, tabindex: 0, role: "button" });
    switch (type) {
      case "star":
        g.append(el("circle", { r: 30, fill: "url(#glow)", opacity: 0.7 }));
        g.append(el("path", { d: "M0 -22 L6 -7 L22 -7 L9 3 L14 19 L0 9 L-14 19 L-9 3 L-22 -7 L-6 -7 Z", fill: "url(#starGold)", stroke: "#9a6510", "stroke-width": 1.2, "stroke-linejoin": "round" }));
        g.append(el("path", { d: "M0 -22 L0 9 M-22 -7 L9 3 M22 -7 L-9 3 M-14 19 L6 -7 M14 19 L-6 -7", stroke: "#fff3c4", "stroke-width": 0.6, opacity: 0.5 }));
        break;
      case "red":
      case "gold": {
        g.append(el("path", { d: "M0 -16 Q-3 -20 0 -22 Q3 -20 0 -16", stroke: "#6b5a3a", "stroke-width": 1, fill: "none" }));
        g.append(el("rect", { x: -3, y: -13.5, width: 6, height: 4.5, rx: 1, fill: "#c9c3b2", stroke: "#8a8574", "stroke-width": 0.6 }));
        g.append(el("circle", { r: 9.5, fill: type === "red" ? "url(#ballRed)" : "url(#ballGold)" }));
        g.append(el("ellipse", { cx: -3.2, cy: -4, rx: 2.4, ry: 1.5, fill: "#fff", opacity: 0.75, transform: "rotate(-35 -3.2 -4)" }));
        break;
      }
      case "bell":
        g.append(el("path", { d: "M0 -14 V-10", stroke: "#8a5b12", "stroke-width": 1.4 }));
        g.append(el("path", { d: "M-9 7 Q-8 6 -7 0 Q-6 -10 0 -10 Q6 -10 7 0 Q8 6 9 7 Z", fill: "url(#bellGold)" }));
        g.append(el("circle", { cy: 8.5, r: 2.6, fill: "#7a4f0e" }));
        g.append(el("path", { d: "M-7 9 Q0 3 7 9 Q0 6 -7 9", fill: "#c2413b" }));
        break;
      case "light": {
        const colors = ["#ffd36b", "#fff4cf", "#ff8a7a", "#a9e2f2"];
        const c = colors[Math.floor(Math.abs(x * 7 + y)) % colors.length];
        const delay = `animation-delay:${((x + y) % 24) / 10}s`;
        g.append(el("circle", { r: 10, fill: c, opacity: 0.25, class: "bulb", style: delay }));
        g.append(el("circle", { r: 3.6, fill: c, class: "bulb", style: delay }));
        g.append(el("circle", { r: 1.4, fill: "#fff", opacity: 0.9 }));
        break;
      }
      case "cane":
        g.append(el("path", { d: "M2 12 V-6 Q2 -12 -3 -12 Q-8 -12 -8 -7", fill: "none", stroke: "#000", opacity: 0.25, "stroke-width": 5.5, "stroke-linecap": "round", transform: "translate(1 1)" }));
        g.append(el("path", { d: "M2 12 V-6 Q2 -12 -3 -12 Q-8 -12 -8 -7", fill: "none", stroke: "#fbf7ef", "stroke-width": 4.5, "stroke-linecap": "round" }));
        g.append(el("path", { d: "M2 12 V-6 Q2 -12 -3 -12 Q-8 -12 -8 -7", fill: "none", stroke: "#c2413b", "stroke-width": 4.5, "stroke-dasharray": "2.5 3.5" }));
        break;
    }
    g.append(el("circle", { r: 14, fill: "transparent", class: "focus-ring", stroke: "transparent", "stroke-width": 2 }));
    return g;
  }

  function drawDecor() {
    decorLayer.replaceChildren();
    state.decor.forEach((o, i) => {
      const node = ornament(o.t, o.x, o.y);
      node.setAttribute("aria-label", `Gỡ ${ITEMS.find((it) => it.id === o.t).name}`);
      const remove = (e) => { e.stopPropagation(); state.decor.splice(i, 1); save(); drawDecor(); };
      node.addEventListener("click", remove);
      node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); remove(e); } });
      decorLayer.append(node);
    });
    updatePalette();
  }

  function inTree(x, y) {
    return tiers.some((t) => {
      if (y < t.ay || y > t.by) return false;
      const f = (y - t.ay) / (t.by - t.ay);
      const half = f * (t.cx2 - t.ax);
      return Math.abs(x - t.ax) <= half;
    });
  }

  let selected = "red";
  const palette = document.getElementById("palette");

  function buildPalette() {
    palette.replaceChildren();
    ITEMS.forEach((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.setAttribute("role", "radio");
      b.dataset.id = it.id;
      const s = el("svg", { viewBox: "-20 -20 40 40", "aria-hidden": "true" });
      s.append(ornament(it.id, 0, it.id === "star" ? 2 : 0));
      b.append(s, document.createTextNode(it.name));
      b.addEventListener("click", () => { selected = it.id; updatePalette(); });
      palette.append(b);
    });
    updatePalette();
  }

  function updatePalette() {
    const hasStar = state.decor.some((o) => o.t === "star");
    palette.querySelectorAll(".swatch").forEach((b) => {
      b.setAttribute("aria-checked", String(b.dataset.id === selected));
      b.disabled = b.dataset.id === "star" && hasStar;
    });
    if (selected === "star" && hasStar) selected = "red";
  }

  function svgPoint(e) {
    const p = treeSvg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(treeBody.getScreenCTM().inverse());
  }

  treeSvg.addEventListener("click", (e) => {
    if (!treeSvg.classList.contains("decorating")) return;
    if (selected === "star") {
      if (state.decor.some((o) => o.t === "star")) return;
      state.decor.push({ t: "star", x: apex.x, y: apex.y - 4 });
    } else {
      const p = svgPoint(e);
      if (!inTree(p.x, p.y)) { caption("Hãy bấm lên cành lá để treo đồ."); return; }
      state.decor.push({ t: selected, x: Math.round(p.x), y: Math.round(p.y) });
    }
    save();
    drawDecor();
    caption("");
  });

  document.getElementById("clearDecor").addEventListener("click", () => {
    if (!state.decor.length) return;
    state.decor = []; save(); drawDecor();
  });

  document.getElementById("saveImg").addEventListener("click", () => {
    const clone = treeSvg.cloneNode(true);
    clone.setAttribute("xmlns", NS);
    clone.setAttribute("width", 800); clone.setAttribute("height", 1120);
    clone.querySelectorAll(".bulb").forEach((b) => b.removeAttribute("class"));
    const bg = el("rect", { x: -100, y: -100, width: 600, height: 800, fill: "#1c2e33" });
    clone.insertBefore(bg, clone.firstChild);
    clone.setAttribute("viewBox", "0 0 400 560");
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = 800; c.height = 1120;
      c.getContext("2d").drawImage(img, 0, 0, 800, 1120);
      URL.revokeObjectURL(url);
      const a = document.createElement("a"); a.download = "cay-thong-noel.png"; a.href = c.toDataURL("image/png"); a.click();
    };
    img.src = url;
  });

  /* ---------- Watering ---------- */

  const pourBtn = document.getElementById("pourBtn");
  const feedBtn = document.getElementById("feedBtn");
  const gauge = document.querySelector(".gauge");
  const gaugeFill = document.getElementById("gaugeFill");
  const gaugeBand = document.getElementById("gaugeBand");
  const waterStatus = document.getElementById("waterStatus");
  const feedStatus = document.getElementById("feedStatus");

  let pouring = false, lastT = 0, raf = 0;
  const RATE = 24; // % mỗi giây

  function todayKey() { return dayKey(now()); }
  function canCare() {
    const t = now(); const k = dayKey(t);
    return t < END && seasonDays().includes(k);
  }

  function startPour(e) {
    if (e) e.preventDefault();
    if (pouring || pourBtn.disabled) return;
    pouring = true; lastT = performance.now();
    pourBtn.classList.add("pouring");
    pourBtn.textContent = "Đang rót…";
    raf = requestAnimationFrame(tick);
  }
  function tick(t) {
    if (!pouring) return;
    const r = rec(todayKey());
    r.water = Math.min(100, r.water + ((t - lastT) / 1000) * RATE);
    lastT = t;
    if (r.water > waterBand(todayKey()).hi) r.over = true;
    renderGauge();
    if (r.over) { stopPour(); return; }
    raf = requestAnimationFrame(tick);
  }
  function stopPour() {
    if (!pouring) return;
    pouring = false; cancelAnimationFrame(raf);
    pourBtn.classList.remove("pouring");
    save();
    render();
  }

  pourBtn.addEventListener("pointerdown", startPour);
  window.addEventListener("pointerup", stopPour);
  window.addEventListener("pointercancel", stopPour);
  pourBtn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) startPour(e); });
  pourBtn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") stopPour(); });
  pourBtn.addEventListener("blur", stopPour);
  pourBtn.addEventListener("contextmenu", (e) => e.preventDefault());

  feedBtn.addEventListener("click", () => {
    if (!canCare()) return;
    rec(todayKey()).fed = true;
    save();
    render(true);
  });

  function renderGauge() {
    const k = todayKey();
    const r = state.days[k] || { water: 0, over: false };
    const b = waterBand(k);
    gaugeFill.style.height = `${r.water}%`;
    gaugeBand.style.bottom = `${b.lo}%`;
    gaugeBand.style.height = `${b.hi - b.lo}%`;
    gauge.classList.toggle("over", !!r.over);
  }

  /* ---------- Render ---------- */

  const $ = (id) => document.getElementById(id);
  function caption(t) { $("sceneCaption").textContent = t; }

  function fmtLeft(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return `${d} ngày ${h} giờ`;
    if (h > 0) return `${h} giờ ${mm} phút`;
    return `${mm} phút`;
  }

  function render(animate) {
    const t = now();
    const ended = t >= END;
    const days = seasonDays();
    const tk = dayKey(t);
    const { good, total, g } = growth();
    const allGood = good === total;
    const notStarted = tk < state.start;

    // Cây
    const todayNeedsFeed = !ended && days.includes(tk) && isFeedDay(tk) && !(state.days[tk] && state.days[tk].fed);
    const gFinal = ended && allGood ? 1 : g;
    drawTree(gFinal, todayNeedsFeed);
    if ((animate || lastGrowth !== null) && lastGrowth !== null && gFinal > lastGrowth) {
      treeBody.classList.remove("grew"); void treeBody.getBBox(); treeBody.classList.add("grew");
    }
    lastGrowth = gFinal;

    // Đếm ngược
    $("countdown").textContent = ended ? "Đã đến tối 23/12" : `Còn ${fmtLeft(END - t)} đến tối 23/12`;

    // Lịch
    const list = $("days");
    list.replaceChildren();
    days.forEach((k, i) => {
      const s = dayStatus(k);
      const li = document.createElement("li");
      li.className = `day ${s === "today" ? "today" : s}${k === tk && s !== "today" && !ended ? " today" : ""}${i === days.length - 1 ? " final" : ""}`;
      const d = parseKey(k);
      const label = s === "good" ? "chăm đúng" : s === "bad" ? failReason(k) : s === "today" ? "hôm nay" : "sắp tới";
      li.innerHTML = `<span>Ngày ${i + 1}</span><b>${d.getDate()}</b>`;
      li.title = `${d.getDate()}/12: ${label}`;
      li.setAttribute("aria-label", `Ngày ${i + 1}, ${d.getDate()} tháng 12: ${label}`);
      list.append(li);
    });

    // Tiêu đề và việc hôm nay
    const care = $("care");
    const decorate = $("decorate");
    const dayIdx = days.indexOf(tk);
    const missed = days.filter((k) => dayStatus(k) === "bad").length;

    if (ended) {
      care.hidden = true;
      if (allGood) {
        $("headline").textContent = "Cây đã lớn. Giờ là lúc trang trí.";
        $("lede").textContent = `Bạn chăm đủ ${total}/${total} ngày đúng cách. Treo ngôi sao lên ngọn trước, rồi đến châu, chuông và đèn.`;
        decorate.hidden = false;
        treeSvg.classList.add("decorating");
        caption(state.decor.length ? "" : "Chọn một món ở bên cạnh rồi bấm lên cây.");
      } else {
        $("headline").textContent = "Cây đã lớn, nhưng chưa đủ khoẻ để trang trí.";
        $("lede").textContent = `Cây được chăm đúng ${good}/${total} ngày. Cần chăm đúng tất cả các ngày thì cành mới đủ chắc để treo đồ.`;
        decorate.hidden = true;
        treeSvg.classList.remove("decorating");
        caption("");
      }
    } else if (notStarted) {
      care.hidden = true;
      $("headline").textContent = "Hạt giống đã sẵn sàng.";
      $("lede").textContent = `Mùa trồng bắt đầu ngày ${parseKey(state.start).getDate()}/12. Quay lại hôm đó để tưới lần đầu.`;
    } else {
      care.hidden = false;
      decorate.hidden = true;
      treeSvg.classList.remove("decorating");
      const done = dayDone(tk);
      const r = state.days[tk];
      const wrong = r && (r.over || (!isFeedDay(tk) && r.fed));
      $("headline").textContent = done
        ? "Hôm nay xong rồi. Hẹn bạn ngày mai."
        : wrong
          ? "Hôm nay cây bị chăm sai."
          : `Ngày ${dayIdx + 1} trên ${total}. Cây đang chờ bạn.`;
      $("lede").textContent = missed
        ? `Đã có ${missed} ngày chăm sai hoặc bỏ lỡ. Cây vẫn lớn tiếp, nhưng tối 23/12 sẽ không trang trí được.`
        : `Chăm đúng đủ ${total} ngày thì tối 23/12, lúc 18:00, bạn được trang trí cây.`;

      // nước
      const b = waterBand(tk);
      const wv = r ? r.water : 0;
      pourBtn.disabled = waterOk(tk) || !!(r && r.over);
      pourBtn.textContent = waterOk(tk) ? "Đã tưới đủ" : r && r.over ? "Đã tưới quá tay" : wv > 0 ? "Giữ để rót thêm" : "Giữ để rót nước";
      waterStatus.className = "status";
      if (r && r.over) { waterStatus.textContent = "Nước tràn quá vạch, rễ bị úng. Ngày mai hãy thả tay sớm hơn."; waterStatus.classList.add("err"); }
      else if (waterOk(tk)) { waterStatus.textContent = `Vừa đủ: ${Math.round(wv)}%. Cây đã uống no.`; waterStatus.classList.add("ok"); }
      else if (wv > 0) { waterStatus.textContent = `Mới được ${Math.round(wv)}%, cây cần ${b.lo}–${b.hi}%.`; }
      else { waterStatus.textContent = `Hôm nay cây cần ${b.lo}–${b.hi}% nước.`; }

      // phân
      const fed = !!(r && r.fed);
      feedBtn.disabled = fed;
      feedBtn.textContent = fed ? "Đã bón phân" : "Bón một thìa phân";
      feedStatus.className = "status";
      if (fed && isFeedDay(tk)) { feedStatus.textContent = "Đúng lúc. Lá kim sẽ xanh lại."; feedStatus.classList.add("ok"); }
      else if (fed) { feedStatus.textContent = "Lá đang xanh mà vẫn bón, rễ bị cháy phân."; feedStatus.classList.add("err"); }
      else if (isFeedDay(tk)) { feedStatus.textContent = "Lá kim đang ngả vàng."; }
      else { feedStatus.textContent = "Lá kim đang xanh."; }

      caption(todayNeedsFeed ? "Lá kim hơi ngả vàng." : done ? "Cây đang ngủ ngon bên cửa sổ." : "");
      renderGauge();
    }

    drawDecor();
  }

  /* ---------- Snow ---------- */

  function snow() {
    const c = $("snow");
    const ctx = c.getContext("2d");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let flakes = [];
    function size() {
      const r = c.getBoundingClientRect();
      c.width = r.width * devicePixelRatio; c.height = r.height * devicePixelRatio;
      flakes = Array.from({ length: Math.round(r.width / 8) }, () => ({
        x: Math.random() * c.width, y: Math.random() * c.height,
        r: (0.8 + Math.random() * 2) * devicePixelRatio, v: 0.3 + Math.random() * 0.8, p: Math.random() * 6,
      }));
    }
    function frame() {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = "rgba(231,238,236,0.85)";
      for (const f of flakes) {
        if (!reduce) { f.y += f.v * devicePixelRatio; f.p += 0.01; f.x += Math.sin(f.p) * 0.3; }
        if (f.y > c.height) { f.y = -4; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      if (!reduce) requestAnimationFrame(frame);
    }
    size(); frame();
    addEventListener("resize", () => { size(); if (reduce) frame(); });
  }

  buildPalette();
  render();
  snow();
  setInterval(() => { if (!pouring) render(); }, 30000);
})();

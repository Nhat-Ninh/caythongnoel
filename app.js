import * as R from "./rules.js";

(() => {
  "use strict";

  /* ---------- Clock, session & state ---------- */

  const params = new URLSearchParams(location.search);
  const DEMO = params.has("demo");
  const LOCAL_DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  // Chỉnh giờ bằng ?now= chỉ dùng khi chạy thử ở máy (chỉ đổi giao diện, server vẫn dùng giờ thật).
  const clockOverride = LOCAL_DEV ? params.get("now") : null;
  let clockSkew = 0; // giờ server trừ giờ máy, để hai máy cùng thấy một "hôm nay"
  const demoNow = new Date(R.seasonEnd(new Date().getFullYear()).getTime() + 2 * 3600e3);
  const now = () => (clockOverride ? new Date(clockOverride) : DEMO ? demoNow : new Date(Date.now() + clockSkew));

  const pad = (n) => String(n).padStart(2, "0");
  const { dayKey, parseKey, waterBand, isFeedDay } = R;

  const SESSION_KEY = "caythong.chung";
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch {}
  const saveSession = () => (session ? localStorage.setItem(SESSION_KEY, JSON.stringify(session)) : localStorage.removeItem(SESSION_KEY));
  const me = () => (session && session.name) || "";

  let state = null; // cây chung, do server gửi về
  const EMPTY = { code: "", start: dayKey(now()), members: {}, days: {}, decor: [], online: [] };

  if (DEMO) {
    const y = demoNow.getUTCFullYear();
    state = { code: "DEMO", start: `${y}-12-14`, members: { "Bạn": 0 }, days: {}, decor: [], online: ["Bạn"] };
    for (let d = 14; d <= 23; d++) {
      const k = `${y}-12-${pad(d)}`;
      const pours = {};
      for (const sl of [0, 1]) { const b = waterBand(k, sl); pours[R.pourKey(sl, "Bạn")] = { water: (b.lo + b.hi) / 2, locked: true }; }
      state.days[k] = { pours, fed: isFeedDay(k), fedBy: isFeedDay(k) ? "Bạn" : undefined };
    }
    session = null;
  }

  const T = () => state || EMPTY;
  const END = () => R.seasonEnd(parseKey(T().start).getUTCFullYear());
  const seasonDays = () => R.seasonDays(T().start);
  const recOf = (k) => T().days[k];
  const evalDay = (k) => R.evaluateDay(T(), k, now().getTime());
  const dayStatus = (k) => evalDay(k).status; // good | bad | today | future
  const failReason = (k) => evalDay(k).reasons.map((x) => `${x.name} ${x.text}`.trim()).join(", ");
  const myPour = (k, sl) => ((recOf(k) || {}).pours || {})[R.pourKey(sl, me())];

  function whoDid(k) {
    const r = recOf(k) || {};
    const names = [...new Set(Object.keys(r.pours || {}).map((x) => x.slice(2)))];
    const parts = names.length ? [`${names.join(" và ")} tưới`] : [];
    if (r.fedBy) parts.push(`${r.fedBy} bón phân`);
    return parts.join(", ");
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

  /* ---------- Server ---------- */

  const $ = (id) => document.getElementById(id);
  function caption(t) { $("sceneCaption").textContent = t; }

  function applyState(next) {
    if (!next || !next.start) return;
    if (typeof next.now === "number") clockSkew = next.now - Date.now();
    state = next;
    render();
  }

  async function api(body) {
    const res = await fetch("/api/tree", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, name: me(), code: body.code || (session && session.code) }),
    });
    const data = await res.json().catch(() => ({ error: "Máy chủ không phản hồi, hãy thử lại." }));
    if (!res.ok) throw new Error(data.error || "Có lỗi, hãy thử lại.");
    return data;
  }

  async function act(action, payload = {}) {
    if (DEMO) { demoAct(action, payload); return; }
    try {
      applyState(await api({ action, ...payload }));
    } catch (err) {
      caption(err.message);
    }
  }

  function demoAct(action, p) {
    if (action === "decor-add") state.decor.push({ id: Math.random().toString(36).slice(2), t: p.t, x: p.x, y: p.y, by: "Bạn", at: Date.now() });
    if (action === "decor-remove") state.decor = state.decor.filter((o) => o.id !== p.id);
    if (action === "decor-clear") state.decor = [];
    render();
  }

  /* ---------- Live connection ---------- */

  let es = null;
  function connect() {
    if (DEMO || !session || es) return;
    es = new EventSource(`/api/stream?code=${encodeURIComponent(session.code)}&name=${encodeURIComponent(me())}`);
    es.addEventListener("tree", (e) => { setLive(true); try { applyState(JSON.parse(e.data)); } catch {} });
    es.addEventListener("ping", () => setLive(true));
    es.onerror = () => setLive(false);
  }
  function disconnect() { if (es) { es.close(); es = null; } }
  function setLive(ok) { $("together").classList.toggle("offline", !ok); }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) disconnect();
    else if (session) { connect(); refresh(); }
  });

  async function refresh() {
    if (!session || DEMO) return;
    try {
      const res = await fetch(`/api/tree?code=${session.code}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) applyState(data);
      else if (res.status === 404) { leave(); $("joinStatus").textContent = data.error; }
    } catch {}
  }

  /* ---------- Joining ---------- */

  const inviteCode = (params.get("cay") || "").toUpperCase();

  async function showJoin() {
    $("join").hidden = false;
    $("main").hidden = true;
    $("nameInput").value = me() || localStorage.getItem("caythong.ten") || "";
    if (/^[A-Z2-9]{6}$/.test(inviteCode)) {
      $("codeInput").value = inviteCode;
      $("joinTitle").textContent = "Bạn được mời chăm chung một cây thông.";
      $("joinLede").textContent = "Nhập tên rồi vào cây. Từ giờ hai người cùng tưới, cùng bón phân, và ai làm gì người kia đều thấy ngay.";
      try {
        const res = await fetch(`/api/tree?code=${inviteCode}`, { cache: "no-store" });
        const data = await res.json();
        if (res.ok && data.owner) $("joinTitle").textContent = `${data.owner} mời bạn chăm chung một cây thông.`;
      } catch {}
    }
    render();
  }

  async function joinTree(code, name) {
    session = { code, name };
    const tree = await api({ action: "join", code });
    return tree;
  }

  function enter(tree, name) {
    session = { code: tree.code, name };
    saveSession();
    localStorage.setItem("caythong.ten", name);
    history.replaceState(null, "", `/?cay=${tree.code}`);
    $("join").hidden = true;
    $("main").hidden = false;
    applyState(tree);
    connect();
  }

  function leave() {
    disconnect();
    session = null;
    state = null;
    saveSession();
    history.replaceState(null, "", "/");
    showJoin();
  }

  function readName() {
    const name = $("nameInput").value.trim();
    if (!name) { $("joinStatus").textContent = "Hãy nhập tên của bạn để người kia biết ai đang chăm cây."; $("nameInput").focus(); return null; }
    return name;
  }

  $("createBtn").addEventListener("click", async () => {
    const name = readName(); if (!name) return;
    $("createBtn").disabled = true;
    $("joinStatus").textContent = "Đang trồng cây…";
    try {
      session = { name };
      const tree = await api({ action: "create" });
      $("joinStatus").textContent = "";
      enter(tree, name);
    } catch (err) { session = null; $("joinStatus").textContent = err.message; }
    $("createBtn").disabled = false;
  });

  $("joinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = readName(); if (!name) return;
    const code = $("codeInput").value.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(code)) { $("joinStatus").textContent = "Mã cây gồm 6 ký tự chữ và số, ví dụ K7MPQ2."; return; }
    $("joinStatus").textContent = "Đang tìm cây…";
    try {
      const data = await joinTree(code, name);
      $("joinStatus").textContent = "";
      enter(data, name);
    } catch (err) { session = null; $("joinStatus").textContent = err.message || "Không vào được cây, hãy thử lại."; }
  });

  $("copyLink").addEventListener("click", async () => {
    const link = `${location.origin}/?cay=${session.code}`;
    try { await navigator.clipboard.writeText(link); $("copyLink").textContent = "Đã sao chép link mời"; }
    catch { prompt("Gửi link này cho người kia:", link); }
    setTimeout(() => { $("copyLink").textContent = "Sao chép link mời"; }, 2500);
  });

  $("leaveBtn").addEventListener("click", () => {
    if (confirm("Rời cây này trên máy này? Cây vẫn còn, bạn có thể vào lại bằng mã cây.")) leave();
  });

  /* ---------- Decorations ---------- */

  function drawDecor() {
    decorLayer.replaceChildren();
    T().decor.forEach((o) => {
      const node = ornament(o.t, o.x, o.y);
      node.setAttribute("aria-label", `Gỡ ${ITEMS.find((it) => it.id === o.t).name}${o.by ? ` của ${o.by}` : ""}`);
      const remove = (e) => {
        e.stopPropagation();
        if (!treeSvg.classList.contains("decorating")) return;
        state.decor = state.decor.filter((d) => d !== o); drawDecor();
        act("decor-remove", { id: o.id });
      };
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
  const palette = $("palette");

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
    const hasStar = T().decor.some((o) => o.t === "star");
    if (selected === "star" && hasStar) selected = "red";
    palette.querySelectorAll(".swatch").forEach((b) => {
      b.setAttribute("aria-checked", String(b.dataset.id === selected));
      b.disabled = b.dataset.id === "star" && hasStar;
    });
  }

  function svgPoint(e) {
    const p = treeSvg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(treeBody.getScreenCTM().inverse());
  }

  treeSvg.addEventListener("click", (e) => {
    if (!treeSvg.classList.contains("decorating")) return;
    let item;
    if (selected === "star") {
      if (T().decor.some((o) => o.t === "star")) return;
      item = { t: "star", x: Math.round(apex.x), y: Math.round(apex.y - 4) };
    } else {
      const p = svgPoint(e);
      if (!inTree(p.x, p.y)) { caption("Hãy bấm lên cành lá để treo đồ."); return; }
      item = { t: selected, x: Math.round(p.x), y: Math.round(p.y) };
    }
    if (!DEMO) { state.decor.push({ ...item, id: "tam", by: me() }); drawDecor(); }
    caption("");
    act("decor-add", item);
  });

  $("clearDecor").addEventListener("click", () => {
    if (!T().decor.length) return;
    if (!DEMO && !confirm("Gỡ hết đồ trang trí trên cây chung? Người kia cũng sẽ thấy cây trống.")) return;
    act("decor-clear");
  });

  $("saveImg").addEventListener("click", () => {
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

  const pourBtn = $("pourBtn");
  const feedBtn = $("feedBtn");
  const gauge = document.querySelector(".gauge");
  const gaugeFill = $("gaugeFill");
  const gaugeBand = $("gaugeBand");
  const waterStatus = $("waterStatus");
  const feedStatus = $("feedStatus");

  let pouring = false, pourLevel = 0, lastT = 0, lastSent = 0, raf = 0, pourSlot = 0;
  const RATE = 24; // % mỗi giây
  const todayKey = () => dayKey(now());
  const curSlot = () => R.slotOf(now()).s;
  const canCare = () => { const t = now(); return t < END() && seasonDays().includes(dayKey(t)); };

  function startPour(e) {
    if (e) e.preventDefault();
    if (pouring || pourBtn.disabled || !canCare()) return;
    pouring = true;
    pourSlot = curSlot();
    pourLevel = (myPour(todayKey(), pourSlot) || {}).water || 0;
    lastT = performance.now(); lastSent = 0;
    pourBtn.classList.add("pouring");
    pourBtn.textContent = "Đang rót…";
    raf = requestAnimationFrame(tick);
  }
  function tick(t) {
    if (!pouring) return;
    pourLevel = Math.min(100, pourLevel + ((t - lastT) / 1000) * RATE);
    lastT = t;
    renderGauge();
    if (pourLevel > waterBand(todayKey(), pourSlot).hi) { stopPour(); return; }
    if (t - lastSent > 280) { lastSent = t; act("pour", { level: pourLevel }); } // người kia thấy nước dâng theo
    raf = requestAnimationFrame(tick);
  }
  function stopPour() {
    if (!pouring) return;
    pouring = false; cancelAnimationFrame(raf);
    pourBtn.classList.remove("pouring");
    const k = todayKey();
    const b = waterBand(k, pourSlot);
    const day = { pours: {}, ...(recOf(k) || {}) };
    const p = { ...(day.pours[R.pourKey(pourSlot, me())] || {}) };
    p.water = Math.max(p.water || 0, pourLevel);
    p.pourAt = 0;
    if (p.water > b.hi) p.over = true;
    else if (p.water >= b.lo) p.locked = true;
    day.pours = { ...day.pours, [R.pourKey(pourSlot, me())]: p };
    state.days[k] = day; // hiện kết quả ngay, server xác nhận sau
    render();
    act("pour", { level: pourLevel, final: true });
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
    const k = todayKey();
    state.days[k] = { pours: {}, ...(recOf(k) || {}), fed: true, fedBy: me() };
    render(true);
    act("feed");
  });

  function renderGauge() {
    const k = todayKey();
    const sl = pouring ? pourSlot : curSlot();
    const r = myPour(k, sl) || { water: 0, over: false };
    const b = waterBand(k, sl);
    const level = pouring ? Math.max(pourLevel, r.water || 0) : r.water || 0;
    gaugeFill.style.height = `${level}%`;
    gaugeBand.style.bottom = `${b.lo}%`;
    gaugeBand.style.height = `${b.hi - b.lo}%`;
    gauge.classList.toggle("over", !!r.over || level > b.hi);
  }

  /* ---------- Render ---------- */

  function fmtLeft(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return `${d} ngày ${h} giờ`;
    if (h > 0) return `${h} giờ ${mm} phút`;
    return `${mm} phút`;
  }

  const byMe = (n) => (n && n === me() ? "Bạn" : n || "Ai đó");

  function renderTogether() {
    if (DEMO || !session || !state) return;
    $("codeLabel").textContent = state.code;
    const others = (state.online || []).filter((n) => n !== me());
    $("presence").textContent = others.length
      ? `${others.join(" và ")} cũng đang mở cây`
      : "Chỉ có bạn đang mở cây. Gửi link mời để người kia cùng chăm.";
    $("together").classList.toggle("both", others.length > 0);
  }

  function renderLog(nowMs) {
    const log = R.careLog(T(), nowMs);
    const people = Object.keys(T().members || {});
    $("logSummary").textContent = log.length
      ? people.map((n) => {
          const c = log.filter((x) => x.name === n).length;
          return `${n}: ${c ? `${c} lần` : "chưa lần nào"}`;
        }).join(". ") + "."
      : "Chưa ai quên lần nào.";
    $("log").replaceChildren(...log.map((x) => {
      const li = document.createElement("li");
      const d = document.createElement("b");
      d.textContent = `${parseKey(x.k).getUTCDate()}/12`;
      li.append(d, ` ${x.name || "Cả hai"} ${x.text}`);
      return li;
    }));
  }

  function render(animate) {
    const t = now();
    const end = END();
    const ended = t >= end;
    const days = seasonDays();
    const tk = dayKey(t);
    const total = days.length;
    const notStarted = tk < T().start;

    // Cây
    const todayNeedsFeed = !!state && !ended && days.includes(tk) && isFeedDay(tk) && !(recOf(tk) && recOf(tk).fed);
    const gFinal = state ? R.growthOf(T(), t.getTime()) : 0;
    drawTree(gFinal, todayNeedsFeed);
    if (animate !== false && lastGrowth !== null && gFinal > lastGrowth) {
      treeBody.classList.remove("grew"); void treeBody.getBBox(); treeBody.classList.add("grew");
    }
    lastGrowth = gFinal;
    $("countdown").textContent = ended ? "Đã đến tối 23/12" : `Còn ${fmtLeft(end - t)} đến tối 23/12`;

    if (!state) { drawDecor(); return; }
    renderTogether();

    // Lịch
    const list = $("days");
    list.replaceChildren();
    days.forEach((k, i) => {
      const s = dayStatus(k);
      const li = document.createElement("li");
      li.className = `day ${s}${k === tk && s !== "today" && !ended ? " today" : ""}${i === days.length - 1 ? " final" : ""}`;
      const d = parseKey(k).getUTCDate();
      const label = s === "good" ? `chăm đúng (${whoDid(k)})` : s === "bad" ? failReason(k) : s === "today" ? "hôm nay" : "sắp tới";
      li.innerHTML = `<span>Ngày ${i + 1}</span><b>${d}</b>`;
      li.title = `${d}/12: ${label}`;
      li.setAttribute("aria-label", `Ngày ${i + 1}, ${d} tháng 12: ${label}`);
      list.append(li);
    });

    const care = $("care");
    const decorate = $("decorate");
    const dayIdx = days.indexOf(tk);
    renderLog(t.getTime());

    if (ended) {
      care.hidden = true;
      $("headline").textContent = "Cây đã lớn. Giờ là lúc trang trí.";
      $("lede").textContent = "Treo ngôi sao lên ngọn trước, rồi đến châu, chuông và đèn. Món ai treo, người kia thấy ngay.";
      decorate.hidden = false;
      treeSvg.classList.add("decorating");
      if (!T().decor.length) caption("Chọn một món trong phần Trang trí cây rồi bấm lên cành.");
    } else if (notStarted) {
      care.hidden = true;
      $("headline").textContent = "Hạt giống đã sẵn sàng.";
      $("lede").textContent = `Mùa trồng bắt đầu ngày ${parseKey(T().start).getUTCDate()}/12. Quay lại hôm đó để tưới lần đầu.`;
    } else {
      care.hidden = false;
      decorate.hidden = true;
      treeSvg.classList.remove("decorating");
      const r = recOf(tk) || { pours: {} };
      const sl = curSlot();
      const [, slotEndMs] = R.slotRange(tk, sl);
      // xong buổi này: ai cần tưới đều đã tưới, và không còn chờ bón phân
      const turns = R.requiredPours(T(), tk).filter((q) => q.s === sl);
      const done = !todayNeedsFeed && turns.length > 0 && turns.every((q) => R.pourState(tk, sl, (r.pours || {})[R.pourKey(sl, q.name)]) === "ok");
      const lastTurn = sl === 1 && dayIdx === total - 1;
      $("headline").textContent = !done
        ? `Ngày ${dayIdx + 1} trên ${total}. Cây đang chờ hai bạn.`
        : lastTurn
          ? "Cây đã sẵn sàng. Hẹn hai bạn lúc 18:00."
          : "Buổi này xong rồi. Hẹn hai bạn buổi sau.";
      $("lede").textContent = "Mỗi 12 tiếng, mỗi người tưới một lần. Lỡ quên thì sổ ghi lại, còn cây vẫn lớn và 18:00 tối 23/12 hai bạn vẫn trang trí được.";

      // nước: lượt của mình trong buổi này
      const b = waterBand(tk, sl);
      const mine = myPour(tk, sl);
      const st = R.pourState(tk, sl, mine);
      const required = R.requiredPours(T(), tk).some((q) => q.s === sl && q.name === me());
      $("slotNote").textContent = `Đang là ${R.SLOT_NAMES[sl]} (${sl ? "12:00–23:59" : "0:00–11:59"}), còn ${fmtLeft(slotEndMs - t.getTime())}.`;
      if (!pouring) {
        pourBtn.disabled = st === "ok" || st === "over";
        pourBtn.textContent = st === "ok" ? "Bạn đã tưới buổi này" : st === "over" ? "Đã tưới quá tay" : st === "low" ? "Giữ để rót thêm" : "Giữ để rót nước";
      }
      waterStatus.className = "status";
      if (st === "over") { waterStatus.textContent = "Bạn rót quá vạch, rễ bị úng. Buổi sau hãy thả tay sớm hơn."; waterStatus.classList.add("err"); }
      else if (st === "ok") { waterStatus.textContent = `Bạn đã tưới vừa đủ: ${Math.round(mine.water)}%.`; waterStatus.classList.add("ok"); }
      else if (st === "low") { waterStatus.textContent = `Mới được ${Math.round(mine.water)}%, buổi này cây cần ${b.lo}–${b.hi}%.`; }
      else { waterStatus.textContent = required ? `Buổi này bạn cần tưới ${b.lo}–${b.hi}%.` : `Bạn vào cây khi buổi này sắp hết nên chưa bắt buộc, tưới thì vẫn tính. Mức cần: ${b.lo}–${b.hi}%.`; }

      // lượt tưới của cả hai người trong buổi này
      const list = $("pours");
      list.replaceChildren();
      Object.keys(T().members || {}).forEach((name) => {
        const p = (r.pours || {})[R.pourKey(sl, name)];
        const ps = R.pourState(tk, sl, p);
        const live = p && p.pourAt && t.getTime() - p.pourAt < 2500;
        const li = document.createElement("li");
        li.className = `pour ${live ? "live" : ps}`;
        const who = name === me() ? `${name} (bạn)` : name;
        li.textContent = live
          ? `${who} đang rót… ${Math.round(p.water)}%`
          : ps === "ok" ? `${who} đã tưới ${Math.round(p.water)}%`
          : ps === "over" ? `${who} tưới quá tay ${Math.round(p.water)}%`
          : ps === "low" ? `${who} mới rót ${Math.round(p.water)}%`
          : `${who} chưa tưới`;
        list.append(li);
      });

      // phân
      const fed = !!(r && r.fed);
      feedBtn.disabled = fed;
      feedBtn.textContent = fed ? "Đã bón phân" : "Bón một thìa phân";
      feedStatus.className = "status";
      if (fed && isFeedDay(tk)) { feedStatus.textContent = `${byMe(r.fedBy)} đã bón đúng lúc. Lá kim sẽ xanh lại.`; feedStatus.classList.add("ok"); }
      else if (fed) { feedStatus.textContent = `${byMe(r.fedBy)} bón khi lá đang xanh, rễ bị cháy phân.`; feedStatus.classList.add("err"); }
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

  /* ---------- Start ---------- */

  buildPalette();
  snow();
  if (DEMO) {
    $("join").hidden = true;
    $("together").hidden = true;
    render();
  } else if (session && session.code && (!inviteCode || inviteCode === session.code)) {
    $("join").hidden = true;
    render();
    refresh().then(connect);
  } else {
    if (session && inviteCode && inviteCode !== session.code) { session = { name: session.name }; }
    showJoin();
  }
  setInterval(() => { if (!pouring) render(false); }, 30000);
})();

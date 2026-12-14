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

  function drawTree(g, yellow) {
    treeBody.replaceChildren();
    tiers = [];
    const cx = 200, base = 458;
    const needle = yellow ? "#7f8a3c" : "#2f6b4f";
    const shade = yellow ? "#5f6a2a" : "#1f4b37";
    const light = yellow ? "#a3a650" : "#4b8a68";

    if (g < 0.05) {
      // Cây con vừa nảy mầm
      treeBody.append(el("path", { d: `M${cx} ${base} C ${cx - 2} 430, ${cx + 2} 415, ${cx} 400`, stroke: "#5b4a2d", "stroke-width": 4, fill: "none", "stroke-linecap": "round" }));
      [[-1, 418], [1, 410], [-1, 403], [1, 396]].forEach(([s, y]) => {
        treeBody.append(el("path", { d: `M${cx} ${y} q ${s * 16} -4 ${s * 24} -16 q ${s * -14} 4 ${s * -24} 16`, fill: needle }));
      });
      treeBody.append(el("path", { d: `M${cx} 404 l -9 -10 l 9 -18 l 9 18 z`, fill: light }));
      apex = { x: cx, y: 376 };
      return;
    }

    const H = 90 + 300 * g;
    const W = H * 0.68;
    const top = base - 18 - H;
    const n = 2 + Math.round(g * 3); // 2..5 tầng lá
    apex = { x: cx, y: top };

    // thân cây
    const trunkW = 8 + 14 * g;
    treeBody.append(el("rect", { x: cx - trunkW / 2, y: base - 30, width: trunkW, height: 34, fill: "#5b3a24" }));

    const step = H / (n + 0.45);
    for (let i = 0; i < n; i++) {
      const tTop = top + i * step * 0.98;
      const tBot = Math.min(top + (i + 1.45) * step, base - 16);
      const hw = (W / 2) * (0.38 + 0.62 * ((i + 1) / n));
      tiers.push({ ax: cx, ay: tTop, bx: cx - hw, by: tBot, cx2: cx + hw });

      // mép dưới lượn sóng
      const scallops = 3 + i;
      let d = `M${cx} ${tTop} L${cx + hw} ${tBot}`;
      for (let s = scallops; s > 0; s--) {
        const x0 = cx - hw + (2 * hw * s) / scallops;
        const x1 = cx - hw + (2 * hw * (s - 1)) / scallops;
        d += ` Q ${(x0 + x1) / 2} ${tBot - 12 - g * 6} ${x1} ${tBot}`;
      }
      d += " Z";
      treeBody.append(el("path", { d, fill: i % 2 ? needle : shade }));
      // nửa sáng bên trái cho có khối
      treeBody.append(el("path", { d: `M${cx} ${tTop} L${cx - hw * 0.92} ${tBot - 6} Q ${cx - hw * 0.4} ${tBot - 16} ${cx - 2} ${tBot - 4} Z`, fill: light, opacity: 0.45 }));
    }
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
        g.append(el("path", { d: "M0 -22 L6 -7 L22 -7 L9 3 L14 19 L0 9 L-14 19 L-9 3 L-22 -7 L-6 -7 Z", fill: "#f2b544", stroke: "#b8801c", "stroke-width": 1.5 }));
        break;
      case "red":
      case "gold": {
        const c = type === "red" ? ["#c2413b", "#e2766f"] : ["#e0a531", "#f7d680"];
        g.append(el("rect", { x: -2.5, y: -12, width: 5, height: 4, fill: "#8d8d8d" }));
        g.append(el("circle", { r: 9, fill: c[0] }));
        g.append(el("circle", { cx: -3, cy: -3, r: 2.6, fill: c[1] }));
        break;
      }
      case "bell":
        g.append(el("path", { d: "M-8 6 Q-8 -10 0 -10 Q8 -10 8 6 Z", fill: "#e0a531" }));
        g.append(el("circle", { cy: 8, r: 2.5, fill: "#b8801c" }));
        break;
      case "light": {
        const colors = ["#f2b544", "#f7f2d0", "#e2766f", "#9fd3e6"];
        g.append(el("circle", { r: 4, fill: colors[Math.floor(Math.abs(x * 7 + y)) % colors.length], class: "bulb", style: `animation-delay:${((x + y) % 24) / 10}s` }));
        break;
      }
      case "cane":
        g.append(el("path", { d: "M2 12 V-6 Q2 -12 -3 -12 Q-8 -12 -8 -7", fill: "none", stroke: "#fff", "stroke-width": 4, "stroke-linecap": "round" }));
        g.append(el("path", { d: "M2 12 V-6 Q2 -12 -3 -12 Q-8 -12 -8 -7", fill: "none", stroke: "#c2413b", "stroke-width": 4, "stroke-dasharray": "3 4", "stroke-linecap": "round" }));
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

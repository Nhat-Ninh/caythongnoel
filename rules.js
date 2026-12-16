// Luật chăm cây dùng chung cho trình duyệt và server.
// Mọi mốc thời gian tính theo giờ Việt Nam (UTC+7), để hai người ở hai máy luôn thấy cùng một "hôm nay".
//
// Mỗi ngày có hai buổi 12 tiếng: buổi sáng 0:00–11:59 và buổi tối 12:00–23:59.
// Trong mỗi buổi, MỖI người chăm cây phải tự tưới một lần, mực nước nằm trong vạch của buổi đó.
// Quên hoặc chăm sai chỉ được ghi lại trong sổ: cây vẫn lớn theo ngày và tối 23/12 vẫn trang trí được.
// Bón phân thì một lần mỗi ngày, ai bón cũng được, và chỉ bón vào ngày lá kim ngả vàng.

const VN_OFFSET = 7 * 3600 * 1000;
const HOUR = 3600 * 1000;
export const MAX_MEMBERS = 2;
export const SLOT_NAMES = ["buổi sáng", "buổi tối"];
// Vào cây khi buổi chỉ còn dưới 2 tiếng thì buổi đó chưa tính cho bạn.
const MIN_LEFT = 2 * HOUR;

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(date) {
  const v = new Date(date.getTime() + VN_OFFSET);
  return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
}

// Ngày dạng Date ở 00:00 UTC; chỉ đọc bằng getUTC*.
export function parseKey(k) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// Tối 23/12, 18:00 giờ Việt Nam.
export function seasonEnd(year) {
  return new Date(Date.UTC(year, 11, 23, 18) - VN_OFFSET);
}

export function slotOf(date) {
  const v = new Date(date.getTime() + VN_OFFSET);
  return { k: dayKey(date), s: v.getUTCHours() < 12 ? 0 : 1 };
}

// [bắt đầu, kết thúc) của một buổi, tính bằng mili giây; buổi cuối bị cắt ở 18:00 ngày 23/12.
export function slotRange(k, s) {
  const d = parseKey(k);
  const start = d.getTime() + s * 12 * HOUR - VN_OFFSET;
  const end = Math.min(start + 12 * HOUR, seasonEnd(d.getUTCFullYear()).getTime());
  return [start, end];
}

// Mực nước cần cho mỗi buổi khác nhau, nằm trong một vạch rộng 14%.
export function waterBand(k, s = 0) {
  const d = parseKey(k).getUTCDate();
  const lo = 30 + ((d * 17 + s * 11) % 33);
  return { lo, hi: lo + 14 };
}

// Lá kim ngả vàng vào các ngày 15, 18, 21: chỉ những ngày đó mới cần bón phân.
export function isFeedDay(k) {
  return parseKey(k).getUTCDate() % 3 === 0;
}

export function seasonStartFor(now) {
  // Sau tối 23/12 thì mùa trồng tính sang năm sau, bắt đầu từ 1/12.
  const year = Number(dayKey(now).slice(0, 4));
  if (now >= seasonEnd(year)) return `${year + 1}-12-01`;
  return dayKey(now);
}

export function seasonDays(start) {
  const out = [];
  const d = parseKey(start);
  const last = parseKey(dayKey(seasonEnd(d.getUTCFullYear())));
  while (d <= last) {
    out.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export const pourKey = (s, name) => `${s}:${name}`;

// Những lượt tưới bắt buộc trong ngày k: mỗi buổi × mỗi người đã vào cây kịp buổi đó.
export function requiredPours(tree, k) {
  const out = [];
  for (const s of [0, 1]) {
    const [a, b] = slotRange(k, s);
    if (b <= a) continue;
    for (const [name, joinedAt] of Object.entries(tree.members || {})) {
      if (Number(joinedAt) <= b - MIN_LEFT) out.push({ s, name });
    }
  }
  return out;
}

export function pourState(k, s, p) {
  if (!p || !p.water) return "none";
  if (p.over) return "over";
  const b = waterBand(k, s);
  return p.water >= b.lo && p.water <= b.hi ? "ok" : "low";
}

// Chấm một ngày: good | bad | today | future, kèm những lượt quên hoặc sai.
// name là người quên/sai; rỗng nghĩa là việc chung của cả hai.
export function evaluateDay(tree, k, nowMs) {
  const [dayStart] = slotRange(k, 0);
  const [, dayEnd] = slotRange(k, 1);
  if (nowMs < dayStart) return { status: "future", reasons: [] };
  const r = (tree.days && tree.days[k]) || {};
  const pours = r.pours || {};
  const reasons = [];
  let allPoured = true;
  for (const { s, name } of requiredPours(tree, k)) {
    const st = pourState(k, s, pours[pourKey(s, name)]);
    if (st === "over") reasons.push({ name, text: `tưới quá tay ${SLOT_NAMES[s]}` });
    else if (st !== "ok") {
      allPoured = false;
      if (nowMs >= slotRange(k, s)[1]) reasons.push({ name, text: `${st === "low" ? "tưới chưa đủ" : "quên tưới"} ${SLOT_NAMES[s]}` });
    }
  }
  if (r.fed && !isFeedDay(k)) reasons.push({ name: r.fedBy || "Ai đó", text: "bón phân thừa" });
  const fedOk = isFeedDay(k) ? !!r.fed : !r.fed;
  if (isFeedDay(k) && !r.fed && nowMs >= dayEnd) reasons.push({ name: "", text: "quên bón phân" });
  if (reasons.length) return { status: "bad", reasons };
  if (allPoured && fedOk) return { status: "good", reasons: [] };
  return { status: nowMs >= dayEnd ? "bad" : "today", reasons: [] };
}

// Cây lớn theo ngày, không phụ thuộc có ai quên hay không (0..1).
// Ngày đã qua luôn được tính; hôm nay được tính ngay khi có một lượt tưới đúng.
export function growthOf(tree, nowMs) {
  const days = seasonDays(tree.start);
  if (nowMs >= seasonEnd(parseKey(tree.start).getUTCFullYear()).getTime()) return 1;
  const today = dayKey(new Date(nowMs));
  const past = days.filter((k) => k < today).length;
  const pours = ((tree.days && tree.days[today]) || {}).pours || {};
  const watered = days.includes(today) && Object.entries(pours).some(([pk, p]) => pourState(today, Number(pk[0]), p) === "ok");
  return (past + (watered ? 1 : 0)) / days.length;
}

// Sổ ghi lại: ai quên hoặc chăm sai vào hôm nào, mới nhất trước.
export function careLog(tree, nowMs) {
  return seasonDays(tree.start)
    .flatMap((k) => evaluateDay(tree, k, nowMs).reasons.map((r) => ({ k, ...r })))
    .reverse();
}

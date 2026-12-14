import { redis, keys, newCode, cleanName, readTree, publish, touch, seasonInfo, allGood, CODE_RE } from "./_store.js";
import { seasonStartFor, waterBand, isFeedDay, pourKey, MAX_MEMBERS } from "../rules.js";

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (message, status = 400) => json({ error: message }, status);

export async function GET(request) {
  const code = (new URL(request.url).searchParams.get("code") || "").toUpperCase();
  if (!CODE_RE.test(code)) return fail("Mã cây gồm 6 ký tự chữ và số.");
  const tree = await readTree(code);
  if (!tree) return fail("Không tìm thấy cây với mã này. Kiểm tra lại mã người kia gửi.", 404);
  return json(tree);
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return fail("Yêu cầu không hợp lệ."); }
  const name = cleanName(body.name);
  if (!name) return fail("Hãy nhập tên của bạn trước.");

  if (body.action === "create") {
    let code;
    for (let i = 0; i < 5; i++) {
      code = newCode();
      const ok = await redis.hsetnx(keys(code).meta, "start", seasonStartFor(new Date()));
      if (ok) break;
      code = null;
    }
    if (!code) return fail("Chưa tạo được cây, hãy thử lại.", 500);
    await redis.hset(keys(code).meta, { created: Date.now(), owner: name });
    await redis.hset(keys(code).members, { [name]: Date.now() });
    await touch(code);
    return json(await readTree(code));
  }

  const code = String(body.code || "").toUpperCase();
  if (!CODE_RE.test(code)) return fail("Mã cây gồm 6 ký tự chữ và số.");
  const k = keys(code);
  const start = await redis.hget(k.meta, "start");
  if (!start) return fail("Không tìm thấy cây với mã này.", 404);
  const s = seasonInfo(start);

  if (body.action === "join") {
    const members = (await redis.hgetall(k.members)) || {};
    if (!(name in members)) {
      if (Object.keys(members).length >= MAX_MEMBERS) {
        return fail(`Cây này đã đủ ${MAX_MEMBERS} người chăm: ${Object.keys(members).join(" và ")}. Nếu bạn là một trong hai người, hãy nhập đúng tên đã dùng.`, 409);
      }
      await redis.hset(k.members, { [name]: Date.now() });
    }
    await touch(code);
    return json(await publish(code));
  }

  const isMember = await redis.hexists(k.members, name);
  if (!isMember) return fail("Bạn chưa vào cây này. Hãy vào lại bằng mã cây.", 403);

  switch (body.action) {
    case "pour": {
      if (!s.active) return fail("Hôm nay không phải ngày chăm cây.", 409);
      const raw = await redis.hget(k.days, s.today);
      const day = (typeof raw === "string" ? JSON.parse(raw) : raw) || { pours: {} };
      day.pours = day.pours || {};
      const pk = pourKey(s.slot, name);
      const p = day.pours[pk] || { water: 0 };
      if (p.over || p.locked) return json(await readTree(code));
      const level = Math.max(0, Math.min(100, Number(body.level) || 0));
      const b = waterBand(s.today, s.slot);
      p.water = Math.max(p.water || 0, level);
      p.pourAt = Date.now();
      if (p.water > b.hi) p.over = true;
      if (body.final) {
        p.pourAt = 0;
        if (p.water >= b.lo && p.water <= b.hi) p.locked = true;
      }
      p.at = Date.now();
      day.pours[pk] = p;
      await redis.hset(k.days, { [s.today]: JSON.stringify(day) });
      break;
    }
    case "feed": {
      if (!s.active) return fail("Hôm nay không phải ngày chăm cây.", 409);
      const raw = await redis.hget(k.days, s.today);
      const r = (typeof raw === "string" ? JSON.parse(raw) : raw) || { pours: {} };
      if (!r.fed) {
        r.fed = true;
        r.fedBy = name;
        r.fedRight = isFeedDay(s.today);
        await redis.hset(k.days, { [s.today]: JSON.stringify(r) });
      }
      break;
    }
    case "decor-add":
    case "decor-remove":
    case "decor-clear": {
      if (!s.ended) return fail("Tối 23/12 mới được trang trí.", 409);
      const tree = await readTree(code);
      if (!allGood(tree, Date.now())) return fail("Cây chưa được chăm đúng đủ các ngày nên chưa trang trí được.", 409);
      if (body.action === "decor-clear") await redis.del(k.decor);
      else if (body.action === "decor-remove") await redis.hdel(k.decor, String(body.id || ""));
      else {
        const t = String(body.t || "");
        if (!["star", "red", "gold", "bell", "light", "cane"].includes(t)) return fail("Món trang trí không hợp lệ.");
        const x = Math.round(Number(body.x)), y = Math.round(Number(body.y));
        if (!(x >= 0 && x <= 400 && y >= 0 && y <= 560)) return fail("Vị trí không hợp lệ.");
        if (t === "star") {
          const all = await redis.hvals(k.decor);
          if (all.some((v) => (typeof v === "string" ? JSON.parse(v) : v).t === "star")) return json(await readTree(code));
        }
        const count = await redis.hlen(k.decor);
        if (count >= 300) return fail("Cây đã treo đủ đồ rồi.", 409);
        const id = Math.random().toString(36).slice(2, 10);
        await redis.hset(k.decor, { [id]: JSON.stringify({ t, x, y, by: name, at: Date.now() }) });
      }
      break;
    }
    default:
      return fail("Thao tác không hợp lệ.");
  }

  await touch(code);
  return json(await publish(code));
}

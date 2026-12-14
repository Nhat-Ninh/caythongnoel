import { Redis } from "@upstash/redis";
import { dayKey, seasonDays, seasonEnd, parseKey, allGood, slotOf } from "../rules.js";

export const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

export const CODE_RE = /^[A-Z2-9]{6}$/;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TTL = 60 * 60 * 24 * 120; // giữ cây 120 ngày
export const ONLINE_MS = 75 * 1000;

export const keys = (code) => ({
  meta: `tree:${code}`,
  days: `tree:${code}:days`,
  decor: `tree:${code}:decor`,
  online: `tree:${code}:online`,
  members: `tree:${code}:members`,
  channel: `tree:${code}:events`,
});

export function newCode() {
  let s = "";
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

export function cleanName(n) {
  return String(n || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24);
}

const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);

export async function readTree(code) {
  const k = keys(code);
  const [meta, days, decor, online, members] = await Promise.all([
    redis.hgetall(k.meta),
    redis.hgetall(k.days),
    redis.hgetall(k.decor),
    redis.hgetall(k.online),
    redis.hgetall(k.members),
  ]);
  if (!meta || !meta.start) return null;
  const t = Date.now();
  const dayMap = {};
  for (const [d, v] of Object.entries(days || {})) dayMap[d] = parse(v);
  const decorList = Object.entries(decor || {})
    .map(([id, v]) => ({ id, ...parse(v) }))
    .sort((a, b) => a.at - b.at);
  const onlineList = Object.entries(online || {})
    .filter(([, ts]) => t - Number(ts) < ONLINE_MS)
    .map(([name]) => name);
  return { code, start: meta.start, owner: meta.owner || "", created: Number(meta.created), members: members || {}, days: dayMap, decor: decorList, online: onlineList, now: t };
}

export async function touch(code) {
  const k = keys(code);
  await Promise.all([k.meta, k.days, k.decor, k.online, k.members].map((x) => redis.expire(x, TTL)));
}

export async function publish(code) {
  const tree = await readTree(code);
  if (tree) await redis.publish(keys(code).channel, JSON.stringify(tree));
  return tree;
}

export function seasonInfo(start, now = new Date()) {
  const end = seasonEnd(parseKey(start).getUTCFullYear());
  const today = dayKey(now);
  const days = seasonDays(start);
  return { end, today, slot: slotOf(now).s, days, ended: now >= end, active: now < end && days.includes(today) };
}

export { allGood };

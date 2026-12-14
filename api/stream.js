import IORedis from "ioredis";
import { redis, keys, cleanName, readTree, publish, CODE_RE } from "./_store.js";

// Luồng sự kiện (SSE): giữ kết nối mở, mỗi khi người kia chăm cây thì đẩy trạng thái mới xuống ngay.
// Kết nối tự đóng trước giới hạn thời gian của hàm; EventSource ở trình duyệt sẽ tự nối lại.
const LIFETIME_MS = 280 * 1000;
const HEARTBEAT_MS = 25 * 1000;

export async function GET(request) {
  const url = new URL(request.url);
  const code = (url.searchParams.get("code") || "").toUpperCase();
  const name = cleanName(url.searchParams.get("name"));
  if (!CODE_RE.test(code)) return new Response("Mã cây không hợp lệ.", { status: 400 });
  const first = await readTree(code);
  if (!first) return new Response("Không tìm thấy cây.", { status: 404 });

  const k = keys(code);
  const enc = new TextEncoder();
  const sub = new IORedis(process.env.REDIS_URL || process.env.KV_URL, { lazyConnect: true, maxRetriesPerRequest: 2 });
  let closed = false;
  let beat, life;

  const cleanup = async (leaving = true) => {
    if (closed) return;
    closed = true;
    clearInterval(beat);
    clearTimeout(life);
    sub.disconnect();
    if (name && leaving) {
      await redis.hdel(k.online, name).catch(() => {});
      await publish(code).catch(() => {});
    }
  };

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(`event: ${event}\ndata: ${data}\n\n`)); } catch { cleanup(); }
      };
      controller.enqueue(enc.encode("retry: 800\n\n"));

      sub.on("message", (_ch, msg) => send("tree", msg));
      await sub.connect();
      await sub.subscribe(k.channel);

      if (name) {
        await redis.hset(k.online, { [name]: Date.now() });
        await redis.expire(k.online, 60 * 60 * 24);
        await publish(code); // báo cho người kia biết mình vừa mở cây
      } else {
        send("tree", JSON.stringify(first));
      }

      beat = setInterval(async () => {
        send("ping", String(Date.now()));
        if (name) await redis.hset(k.online, { [name]: Date.now() }).catch(() => {});
      }, HEARTBEAT_MS);

      life = setTimeout(async () => {
        await cleanup(false); // nối lại ngay sau đó, không báo là đã rời đi
        try { controller.close(); } catch {}
      }, LIFETIME_MS);

      request.signal.addEventListener("abort", () => { cleanup(); try { controller.close(); } catch {} });
    },
    cancel() { return cleanup(); },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

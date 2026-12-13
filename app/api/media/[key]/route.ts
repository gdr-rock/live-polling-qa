import { env } from "cloudflare:workers";

export const dynamic = "force-dynamic";
export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^[0-9a-f-]{36}$/.test(key) || !env.BUCKET) return new Response(null, { status: 404 });
  const range = request.headers.get("range");
  const match = range?.match(/^bytes=(\d+)-(\d*)$/);
  const head = match ? await env.BUCKET.head(key) : null;
  if (match && !head) return new Response(null, { status: 404 });
  const start = match ? Number(match[1]) : 0;
  const end = match && head ? (match[2] ? Math.min(Number(match[2]), head.size - 1) : head.size - 1) : 0;
  if (match && head && (!Number.isSafeInteger(start) || start >= head.size || end < start)) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${head.size}` } });
  const object = await env.BUCKET.get(key, match ? { range: { offset: start, length: end - start + 1 } } : undefined);
  if (!object) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
    "Content-Length": String(match ? end - start + 1 : object.size),
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  });
  if (match) headers.set("Content-Range", `bytes ${start}-${end}/${object.size}`);
  return new Response(object.body, { status: match ? 206 : 200, headers });
}

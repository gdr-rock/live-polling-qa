import { env } from "cloudflare:workers";
import { isHost } from "@/lib/host";
import { json, sameOrigin } from "@/lib/room";
import { uploadTypes } from "@/lib/media";

export const dynamic = "force-dynamic";
// Check authorization, validate upload size and MIME type, then store in the R2 bucket.
export async function POST(request: Request) {
  if (!(await isHost())) return json({ error: "Host access required" }, 401);
  if (!sameOrigin(request)) return json({ error: "Invalid request" }, 403);
  if (!env.BUCKET) return json({ error: "Media storage is unavailable" }, 503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 26 * 1024 * 1024) return json({ error: "File is too large" }, 413);
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Select a file" }, 400);
    const allowed = uploadTypes[file.type];
    if (!allowed || file.size === 0 || file.size > allowed.max) return json({ error: "Use a JPG, PNG, WebP or GIF up to 8 MB, or MP4/WebM up to 25 MB" }, 400);
    const key = crypto.randomUUID();
    await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
    return json({ mediaType: allowed.type, mediaUrl: `/api/media/${key}` });
  } catch (error) { console.error(error); return json({ error: "Could not upload the file" }, 503); }
}

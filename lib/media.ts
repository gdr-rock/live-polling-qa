export type MediaType = "" | "image" | "video";

export function validMedia(type: MediaType, url: string) {
  if (!type) return !url;
  if (!url) return false;
  if (/^\/api\/media\/[0-9a-f-]{36}$/.test(url)) return true;
  try { return new URL(url).protocol === "https:"; }
  catch { return false; }
}

export const uploadTypes: Record<string, { type: Exclude<MediaType, "">; max: number }> = {
  "image/jpeg": { type: "image", max: 8 * 1024 * 1024 },
  "image/png": { type: "image", max: 8 * 1024 * 1024 },
  "image/webp": { type: "image", max: 8 * 1024 * 1024 },
  "image/gif": { type: "image", max: 8 * 1024 * 1024 },
  "video/mp4": { type: "video", max: 25 * 1024 * 1024 },
  "video/webm": { type: "video", max: 25 * 1024 * 1024 },
};

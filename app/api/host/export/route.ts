import { isHost } from "@/lib/host";
import { db, getRoom, json, roomId } from "@/lib/room";

export const dynamic = "force-dynamic";
// Escape quotes and neutralize spreadsheet formula prefixes in user-provided text.
const safe = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
  return `"${text.replaceAll('"', '""')}"`;
};
export async function GET(request: Request) {
  if (!(await isHost())) return json({ error: "Host access required" }, 401);
  try {
    const id = roomId(request);
    const room = id && await getRoom(id);
    if (!room) return json({ error: "Workspace not found" }, 404);
    const all = new URL(request.url).searchParams.get("scope") === "all";
    const [regular, ratings] = await Promise.all([
      db().prepare(`SELECT r.title AS workspace, r.created_at AS room_created, q.sort_order, q.prompt, q.type, q.options, q.media_type, q.media_url, q.media_alt, NULL AS item, 0 AS item_index, a.value, p.name, a.hidden, a.created_at FROM questions q JOIN rooms r ON r.id = q.room_id LEFT JOIN answers a ON a.question_id = q.id LEFT JOIN participants p ON p.id = a.participant_id WHERE q.type != 'rating' AND (? = 1 OR q.room_id = ?)`).bind(all ? 1 : 0, room.id).all<Record<string, unknown>>(),
      db().prepare(`SELECT r.title AS workspace, r.created_at AS room_created, q.sort_order, q.prompt, q.type, (CAST(q.rating_min AS TEXT) || '–' || CAST(q.rating_max AS TEXT)) AS options, q.media_type, q.media_url, q.media_alt, item.value AS item, CAST(item.key AS INTEGER) AS item_index, a.value, p.name, 0 AS hidden, a.created_at FROM questions q JOIN rooms r ON r.id = q.room_id JOIN json_each(q.options) item LEFT JOIN rating_answers a ON a.question_id = q.id AND a.item_index = CAST(item.key AS INTEGER) LEFT JOIN participants p ON p.id = a.participant_id WHERE q.type = 'rating' AND (? = 1 OR q.room_id = ?)`).bind(all ? 1 : 0, room.id).all<Record<string, unknown>>(),
    ]);
    const header = ["Workspace", "Question order", "Question", "Type", "Item", "Options or range", "Media type", "Media URL", "Media caption", "Answer", "Nickname", "Hidden", "Submitted at"];
    const lines = [...(regular.results ?? []), ...(ratings.results ?? [])].sort((a, b) => Number(a.room_created) - Number(b.room_created) || Number(a.sort_order) - Number(b.sort_order) || Number(a.item_index) - Number(b.item_index) || Number(a.created_at ?? 0) - Number(b.created_at ?? 0)).map(r => [r.workspace, Number(r.sort_order) + 1, r.prompt, r.type, r.item, r.type === "rating" ? r.options : (JSON.parse(String(r.options ?? "[]")) as string[]).join(" | "), r.media_type, String(r.media_url ?? "").startsWith("/") ? new URL(String(r.media_url), request.url).href : r.media_url, r.media_alt, r.value, r.name, r.value == null ? "" : r.hidden ? "Yes" : "No", r.created_at == null ? "" : new Date(Number(r.created_at)).toISOString()].map(safe).join(","));
    const csv = "\ufeff" + [header.map(safe).join(","), ...lines].join("\r\n") + "\r\n";
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="wow-utn-answers-${all ? "all" : room.id}.csv"`, "Cache-Control": "no-store" } });
  } catch (error) { console.error(error); return json({ error: "Could not export answers" }, 503); }
}

import { db, getParticipantState, getRoom, json, roomId, sameOrigin } from "@/lib/room";

export const dynamic = "force-dynamic";
const emojis = ["👏", "🎉", "❤️", "🤯", "🙌", "✨"];
// The browser-generated, room-specific participant ID associates answers with a session.
function identify(request: Request) {
  const id = request.headers.get("X-Participant-ID");
  return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}
export async function GET(request: Request) {
  try {
    const id = roomId(request);
    const room = id && await getRoom(id);
    return room ? json(await getParticipantState(room, identify(request) ?? undefined)) : json({ error: "Workspace not found" }, 404);
  } catch (error) { console.error(error); return json({ error: "The room is temporarily unavailable. Please try again." }, 503); }
}
// Validate the workspace and participant before applying any state-changing action.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Invalid request" }, 403);
  try {
    const roomKey = roomId(request);
    const room = roomKey && await getRoom(roomKey);
    if (!room) return json({ error: "Workspace not found" }, 404);
    if (room.closed) return json({ error: "This poll is closed" }, 409);
    const id = identify(request);
    if (!id) return json({ error: "Please join the round first" }, 400);
    const body = await request.json() as Record<string, unknown>;
        // Joining registers the participant explicitly; browsing alone does not count as joining.
    if (body.action === "join") {
      const name = String(body.name ?? "").trim().slice(0, 32);
      const now = Date.now();
      await db().prepare("INSERT INTO participants (id, room_id, name, joined_at, last_seen, joined_explicit) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET name = excluded.name, last_seen = excluded.last_seen, joined_explicit = 1 WHERE room_id = excluded.room_id").bind(id, room.id, name || null, now, now).run();
      return json(await getParticipantState(room, id));
    }
    const member = await db().prepare("SELECT id FROM participants WHERE id = ? AND room_id = ? AND joined_explicit = 1").bind(id, room.id).first();
    if (!member) return json({ error: "Please join the round first" }, 403);
    if (body.action === "name") {
      const name = String(body.name ?? "").trim().slice(0, 32);
      await db().prepare("UPDATE participants SET name = ? WHERE id = ? AND room_id = ?").bind(name || null, id, room.id).run();
    } else if (body.action === "reaction") {
      const emoji = String(body.emoji ?? "");
      if (!emojis.includes(emoji)) return json({ error: "Choose a reaction from the list" }, 400);
      const last = await db().prepare("SELECT created_at FROM reactions WHERE room_id = ? AND participant_id = ? ORDER BY created_at DESC LIMIT 1").bind(room.id, id).first<{ created_at: number }>();
      if (last && Date.now() - last.created_at < 1200) return json({ error: "Please wait a moment" }, 429);
      await db().prepare("INSERT INTO reactions (id, room_id, participant_id, emoji, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), room.id, id, emoji, Date.now()).run();
      return json({ ok: true });
        // Re-read the active question: a host might have advanced it since the browser last polled.
    } else if (body.action === "answer") {
      const current = await getRoom(room.id);
      if (current?.closed || current?.phase !== "question" || !current.accepting || !current.active_question_id) return json({ error: "Answers are closed for now" }, 409);
      const row = await db().prepare("SELECT id, type, options, rating_min, rating_max FROM questions WHERE id = ? AND room_id = ?").bind(current.active_question_id, room.id).first<{ id: string; type: string; options: string; rating_min: number; rating_max: number }>();
      if (!row) return json({ error: "No active question" }, 409);
      const options = JSON.parse(row.options) as string[];
            // Rating answers are stored per item; reject stale item selections.
      if (row.type === "rating") {
        if (body.itemIndex !== current.rating_item_index || body.itemLabel !== options[current.rating_item_index]) return json({ error: "The host changed the item. Please wait for the page to update." }, 409);
        const value = String(body.value ?? "").trim();
        if (!/^\d{1,3}$/.test(value) || Number(value) < row.rating_min || Number(value) > row.rating_max || current.rating_item_index >= options.length) return json({ error: `Choose a whole number from ${row.rating_min} to ${row.rating_max}` }, 400);
        await db().prepare("INSERT INTO rating_answers (id, question_id, item_index, participant_id, value, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(question_id, item_index, participant_id) DO UPDATE SET value = excluded.value, created_at = excluded.created_at").bind(crypto.randomUUID(), row.id, current.rating_item_index, id, Number(value), Date.now()).run();
        return json(await getParticipantState(current, id));
      }
      let value = String(body.value ?? "").trim();
      if (row.type === "multi") {
        const choices = body.value;
        if (!Array.isArray(choices) || !choices.length || choices.length > options.length || !choices.every(v => typeof v === "string" && options.includes(v)) || new Set(choices).size !== choices.length) return json({ error: "Choose one or more listed options" }, 400);
        value = JSON.stringify(choices);
      }
      if (!value) return json({ error: "Please enter an answer" }, 400);
      if (row.type === "poll" && !options.includes(value)) return json({ error: "Choose one of the options" }, 400);
      if (row.type === "number" && (!/^\d{1,3}$/.test(value) || Number(value) > 999)) return json({ error: "Enter a number from 0 to 999" }, 400);
      if (row.type === "word" && value.length > 40) return json({ error: "Keep it to a short phrase" }, 400);
      if (row.type === "text" && value.length > 180) return json({ error: "Keep it under 180 characters" }, 400);
      await db().prepare("INSERT INTO answers (id, question_id, participant_id, value, hidden, created_at) VALUES (?, ?, ?, ?, 0, ?) ON CONFLICT(question_id, participant_id) DO UPDATE SET value = excluded.value, hidden = 0, created_at = excluded.created_at").bind(crypto.randomUUID(), row.id, id, value, Date.now()).run();
    } else return json({ error: "Unknown action" }, 400);
    return json(await getParticipantState(room, id));
  } catch (error) { console.error(error); return json({ error: "Could not save that. Please try again." }, 503); }
}

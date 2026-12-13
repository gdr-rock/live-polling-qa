import { isHost } from "@/lib/host";
import { db, getHostState, getQuestions, getRoom, json, roomId, sameOrigin } from "@/lib/room";
import { validMedia, type MediaType } from "@/lib/media";

export const dynamic = "force-dynamic";
// Host endpoints require the session cookie established by the login route.
export async function GET(request: Request) {
  if (!(await isHost())) return json({ error: "Host access required" }, 401);
  try {
    const id = roomId(request);
    const room = id && await getRoom(id);
    return room ? json(await getHostState(room)) : json({ error: "Workspace not found" }, 404);
  } catch (error) { console.error(error); return json({ error: "The room is temporarily unavailable" }, 503); }
}
// Central mutation endpoint for workspace management, question CRUD and presentation control.
export async function POST(request: Request) {
  if (!(await isHost())) return json({ error: "Host access required" }, 401);
  if (!sameOrigin(request)) return json({ error: "Invalid request" }, 403);
  try {
    const id = roomId(request);
    const room = id && await getRoom(id);
    if (!room) return json({ error: "Workspace not found" }, 404);
    const body = await request.json() as Record<string, any>;
    const database = db();
    if (body.action === "createRoom") {
      const title = String(body.title ?? "").trim().slice(0, 80);
      if (!title) return json({ error: "Add a workspace name" }, 400);
      const newId = `r-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
      await database.prepare("INSERT INTO rooms (id, title, phase, active_question_id, accepting, show_results, created_at) VALUES (?, ?, 'start', NULL, 0, 1, ?)").bind(newId, title, Date.now()).run();
      return json(await getHostState((await getRoom(newId))!));
    }
    if (body.action === "renameRoom") {
      const title = String(body.title ?? "").trim().slice(0, 80);
      if (!title) return json({ error: "Add a workspace name" }, 400);
      await database.prepare("UPDATE rooms SET title = ? WHERE id = ?").bind(title, room.id).run();
      return json(await getHostState((await getRoom(room.id))!));
    }
    if (body.action === "closeRoom") {
      await database.prepare("UPDATE rooms SET closed = 1, phase = 'end', accepting = 0 WHERE id = ?").bind(room.id).run();
      return json(await getHostState((await getRoom(room.id))!));
    }
    if (body.action === "reopenRoom") {
      await database.prepare("UPDATE rooms SET closed = 0, phase = 'start', accepting = 0 WHERE id = ?").bind(room.id).run();
      return json(await getHostState((await getRoom(room.id))!));
    }
    const questions = await getQuestions(room.id);
    if (body.action === "save") {
      const id = typeof body.id === "string" && questions.some(q => q.id === body.id) ? body.id : crypto.randomUUID();
      const prompt = String(body.prompt ?? "").trim().slice(0, 180);
      const type = String(body.type ?? "");
      const options = Array.isArray(body.options) ? body.options.map((v: unknown) => String(v).trim().slice(0, 80)).filter(Boolean).slice(0, type === "rating" ? 30 : 12) : [];
      const ratingMin = Number(body.ratingMin ?? 1);
      const ratingMax = Number(body.ratingMax ?? 5);
      const existing = questions.find(q => q.id === id);
      const mediaType = (body.mediaType === undefined ? existing?.media_type ?? "" : body.mediaType) as MediaType;
      const mediaUrl = body.mediaUrl === undefined ? existing?.media_url ?? "" : String(body.mediaUrl).trim();
      const mediaAlt = body.mediaAlt === undefined ? existing?.media_alt ?? "" : String(body.mediaAlt).trim();
      if (!prompt || !["poll", "multi", "word", "number", "text", "rating"].includes(type) || (["poll", "multi"].includes(type) && options.length < 2) || (type === "rating" && !options.length) || new Set(options).size !== options.length) return json({ error: "Add a question and distinct items or choices" }, 400);
      if (type === "rating" && (!Number.isInteger(ratingMin) || !Number.isInteger(ratingMax) || ratingMin < 0 || ratingMax > 100 || ratingMin >= ratingMax)) return json({ error: "Choose a whole-number range from 0 to 100" }, 400);
      if (!["", "image", "video"].includes(mediaType) || mediaUrl.length > 2048 || mediaAlt.length > 160 || !validMedia(mediaType, mediaUrl)) return json({ error: "Use an HTTPS media link or upload an image, GIF or video" }, 400);
      if (existing) {
        const answered = await database.prepare("SELECT 1 FROM answers WHERE question_id = ? UNION SELECT 1 FROM rating_answers WHERE question_id = ? LIMIT 1").bind(id, id).first();
        if (answered && (existing.type !== type || (type === "rating" && (JSON.stringify(existing.options) !== JSON.stringify(options) || existing.rating_min !== ratingMin || existing.rating_max !== ratingMax)))) return json({ error: "This question has answers. You can edit its wording and add rating items with Add item." }, 409);
        await database.prepare("UPDATE questions SET prompt = ?, type = ?, options = ?, rating_min = ?, rating_max = ?, media_type = ?, media_url = ?, media_alt = ? WHERE id = ? AND room_id = ?").bind(prompt, type, JSON.stringify(options), ratingMin, ratingMax, mediaType, mediaUrl, mediaType ? mediaAlt : "", id, room.id).run();
      } else await database.prepare("INSERT INTO questions (id, room_id, prompt, type, options, rating_min, rating_max, media_type, media_url, media_alt, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, room.id, prompt, type, JSON.stringify(options), ratingMin, ratingMax, mediaType, mediaUrl, mediaType ? mediaAlt : "", questions.length ? Math.max(...questions.map(q => q.sort_order)) + 1 : 0, Date.now()).run();
    } else if (body.action === "addRatingItem") {
      const q = questions.find(q => q.id === body.id && q.type === "rating");
      const label = String(body.label ?? "").trim().slice(0, 80);
      if (!q || !label || q.options.length >= 30 || q.options.includes(label)) return json({ error: "Add a distinct item (up to 30)" }, 400);
      await database.prepare("UPDATE questions SET options = ? WHERE id = ? AND room_id = ?").bind(JSON.stringify([...q.options, label]), q.id, room.id).run();
    } else if (body.action === "renameRatingItem") {
      const q = questions.find(q => q.id === body.id && q.type === "rating");
      const index = Number(body.index);
      const label = typeof body.label === "string" ? body.label.trim() : "";
      if (!q || !Number.isInteger(index) || index < 0 || index >= q.options.length) return json({ error: "Rating item not found" }, 404);
      if (!label || label.length > 80 || q.options.some((item, position) => position !== index && item === label)) return json({ error: "Use a distinct name of up to 80 characters" }, 400);
      const updated = [...q.options]; updated[index] = label;
      await database.prepare("UPDATE questions SET options = ? WHERE id = ? AND room_id = ?").bind(JSON.stringify(updated), q.id, room.id).run();
    } else if (body.action === "moveRatingItem") {
      const q = questions.find(q => q.id === body.id && q.type === "rating");
      const index = Number(body.index);
      if (!q || !Number.isInteger(index) || index < 0 || index >= q.options.length || !["up", "down"].includes(body.direction)) return json({ error: "Rating item not found" }, 400);
      const target = index + (body.direction === "up" ? -1 : 1);
      if (target < 0 || target >= q.options.length) return json({ error: "This item cannot move further" }, 400);
      const updated = [...q.options]; [updated[index], updated[target]] = [updated[target], updated[index]];
      await database.batch([
        database.prepare("UPDATE rating_answers SET item_index = -1 WHERE question_id = ? AND item_index = ?").bind(q.id, index),
        database.prepare("UPDATE rating_answers SET item_index = ? WHERE question_id = ? AND item_index = ?").bind(index, q.id, target),
        database.prepare("UPDATE rating_answers SET item_index = ? WHERE question_id = ? AND item_index = -1").bind(target, q.id),
        database.prepare("UPDATE questions SET options = ? WHERE id = ? AND room_id = ?").bind(JSON.stringify(updated), q.id, room.id),
        database.prepare("UPDATE rooms SET rating_item_index = CASE rating_item_index WHEN ? THEN ? WHEN ? THEN ? ELSE rating_item_index END WHERE id = ? AND active_question_id = ?").bind(index, target, target, index, room.id, q.id),
      ]);
    } else if (body.action === "removeRatingItem") {
      const q = questions.find(q => q.id === body.id && q.type === "rating");
      const index = Number(body.index);
      if (!q || !Number.isInteger(index) || index < 0 || index >= q.options.length) return json({ error: "Rating item not found" }, 404);
      if (q.options.length <= 1) return json({ error: "Keep at least one item in a rating question" }, 400);
      const remaining = q.options.filter((_, position) => position !== index);
      await database.batch([
        database.prepare("DELETE FROM rating_answers WHERE question_id = ? AND item_index = ?").bind(q.id, index),
        database.prepare("UPDATE rating_answers SET item_index = -item_index - 1 WHERE question_id = ? AND item_index > ?").bind(q.id, index),
        database.prepare("UPDATE rating_answers SET item_index = -item_index - 2 WHERE question_id = ? AND item_index < 0").bind(q.id),
        database.prepare("UPDATE questions SET options = ? WHERE id = ? AND room_id = ?").bind(JSON.stringify(remaining), q.id, room.id),
        database.prepare("UPDATE rooms SET rating_item_index = CASE WHEN rating_item_index > ? THEN rating_item_index - 1 WHEN rating_item_index = ? THEN ? ELSE rating_item_index END WHERE id = ? AND active_question_id = ?").bind(index, index, Math.min(index, remaining.length - 1), room.id, q.id),
      ]);
    } else if (body.action === "delete") {
      const id = String(body.id ?? "");
      if (!questions.some(q => q.id === id)) return json({ error: "Question not found" }, 404);
      await database.batch([
        database.prepare("DELETE FROM answers WHERE question_id = ?").bind(id),
        database.prepare("DELETE FROM rating_answers WHERE question_id = ?").bind(id),
        database.prepare("DELETE FROM questions WHERE id = ? AND room_id = ?").bind(id, room.id),
        database.prepare("UPDATE rooms SET active_question_id = NULL, accepting = 0, phase = 'transition' WHERE id = ? AND active_question_id = ?").bind(room.id, id),
      ]);
    } else if (body.action === "move") {
      const index = questions.findIndex(q => q.id === body.id);
      const target = index + (body.direction === "up" ? -1 : 1);
      if (index >= 0 && target >= 0 && target < questions.length) await database.batch([
        database.prepare("UPDATE questions SET sort_order = ? WHERE id = ? AND room_id = ?").bind(questions[target].sort_order, questions[index].id, room.id),
        database.prepare("UPDATE questions SET sort_order = ? WHERE id = ? AND room_id = ?").bind(questions[index].sort_order, questions[target].id, room.id),
      ]);
    } else if (body.action === "activate") {
      if (room.closed) return json({ error: "Reopen this workspace first" }, 409);
      const id = String(body.id ?? "");
      const q = questions.find(q => q.id === id);
      if (!q) return json({ error: "Question not found" }, 404);
      await database.prepare("UPDATE rooms SET phase = 'question', active_question_id = ?, accepting = 1, show_results = ?, rating_item_index = 0 WHERE id = ?").bind(id, q.type === "rating" ? 0 : 1, room.id).run();
    } else if (body.action === "ratingItem") {
      if (room.closed || room.active_question_id == null) return json({ error: "Open a rating question first" }, 409);
      const q = questions.find(q => q.id === room.active_question_id && q.type === "rating");
      const index = Number(body.index);
      if (!q || !Number.isInteger(index) || index < 0 || index >= q.options.length) return json({ error: "Rating item not found" }, 400);
      await database.prepare("UPDATE rooms SET phase = 'question', rating_item_index = ?, accepting = 1, show_results = 0 WHERE id = ?").bind(index, room.id).run();
    } else if (body.action === "ratingSummary") {
      if (room.closed || !questions.some(q => q.id === room.active_question_id && q.type === "rating")) return json({ error: "Open a rating question first" }, 409);
      await database.prepare("UPDATE rooms SET phase = 'rating-summary', accepting = 0, show_results = 1 WHERE id = ?").bind(room.id).run();
    } else if (body.action === "ratingSort") {
      if (!["original", "average", "median", "mode"].includes(body.sort)) return json({ error: "Choose a sort order" }, 400);
      await database.prepare("UPDATE rooms SET rating_sort = ? WHERE id = ?").bind(body.sort, room.id).run();
    } else if (body.action === "ratingRound") {
      if (!["half", "integer"].includes(body.round)) return json({ error: "Choose a rounding step" }, 400);
      await database.prepare("UPDATE rooms SET rating_round = ? WHERE id = ?").bind(body.round, room.id).run();
    } else if (body.action === "closeQuestion") {
      if (room.closed || !room.active_question_id || !["question", "rating-summary"].includes(room.phase)) return json({ error: "No open question to close" }, 409);
      await database.prepare("UPDATE rooms SET phase = 'transition', accepting = 0 WHERE id = ?").bind(room.id).run();
    } else if (body.action === "phase") {
      if (room.closed) return json({ error: "Reopen this workspace first" }, 409);
      const phase = String(body.phase ?? "");
      if (!["start", "transition", "end"].includes(phase)) return json({ error: "Invalid screen" }, 400);
      await database.prepare("UPDATE rooms SET phase = ?, accepting = 0 WHERE id = ?").bind(phase, room.id).run();
    } else if (body.action === "accepting") {
      if (room.phase !== "question") return json({ error: "Open a question first" }, 409);
      await database.prepare("UPDATE rooms SET accepting = ? WHERE id = ?").bind(body.value ? 1 : 0, room.id).run();
    } else if (body.action === "showResults") {
      await database.prepare("UPDATE rooms SET show_results = ? WHERE id = ?").bind(body.value ? 1 : 0, room.id).run();
    } else if (body.action === "hideAnswer") {
      await database.prepare("UPDATE answers SET hidden = ? WHERE id = ? AND question_id IN (SELECT id FROM questions WHERE room_id = ?)").bind(body.hidden ? 1 : 0, String(body.id ?? ""), room.id).run();
    } else if (body.action === "clearAnswers") {
      const id = String(body.id ?? "");
      if (!questions.some(q => q.id === id)) return json({ error: "Question not found" }, 404);
      await database.batch([database.prepare("DELETE FROM answers WHERE question_id = ?").bind(id), database.prepare("DELETE FROM rating_answers WHERE question_id = ?").bind(id)]);
    } else if (body.action === "resetRoom") {
      await database.batch([
        database.prepare("DELETE FROM answers WHERE question_id IN (SELECT id FROM questions WHERE room_id = ?)").bind(room.id),
        database.prepare("DELETE FROM rating_answers WHERE question_id IN (SELECT id FROM questions WHERE room_id = ?)").bind(room.id),
        database.prepare("DELETE FROM reactions WHERE room_id = ?").bind(room.id),
        database.prepare("DELETE FROM participants WHERE room_id = ?").bind(room.id),
        database.prepare("UPDATE rooms SET phase = 'start', closed = 0, active_question_id = NULL, accepting = 0, show_results = 1 WHERE id = ?").bind(room.id),
      ]);
    } else return json({ error: "Unknown action" }, 400);
    return json(await getHostState((await getRoom(room.id))!));
  } catch (error) { console.error(error); return json({ error: "Could not make that change" }, 503); }
}

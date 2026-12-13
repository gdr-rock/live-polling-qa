import { env } from "cloudflare:workers";
import { summarizeRatings } from "@/lib/rating";

export type Phase = "start" | "question" | "rating-summary" | "transition" | "end";
export type Room = { id: string; title: string; phase: Phase; closed: number; active_question_id: string | null; accepting: number; show_results: number; rating_item_index: number; rating_sort: "original" | "average" | "median" | "mode"; rating_round: "half" | "integer" };
export type Question = { id: string; prompt: string; type: "poll" | "multi" | "word" | "number" | "text" | "rating"; options: string[]; sort_order: number; rating_min: number; rating_max: number; media_type: "" | "image" | "video"; media_url: string; media_alt: string };
export type Answer = { id: string; question_id: string; participant_id: string; value: string; hidden: number; created_at: number; name: string | null };

export function db() {
  if (!env.DB) throw new Error("Room database is unavailable");
  return env.DB;
}
export function roomId(request: Request) {
  const id = new URL(request.url).searchParams.get("room") || "main";
  return /^[a-z0-9-]{1,40}$/.test(id) ? id : null;
}
const starters: Array<[string, string, string, string, number]> = [
  ["study", "Which study programme are you part of?", "poll", JSON.stringify(["AI & Robotics", "Human & Artificial Intelligence", "Doctoral researcher", "Other / guest"]), 0],
  ["from", "Where did you live before coming to Nürnberg?", "word", "[]", 1],
  ["rhythm", "Early bird 🐦 or night owl 🌙?", "poll", JSON.stringify(["Early bird 🐦", "Night owl 🌙", "Somewhere in between"]), 2],
  ["cups", "How many cups of tea or coffee do you drink on a typical study day?", "number", "[]", 3],
  ["look-forward", "What are you looking forward to in Nürnberg?", "word", "[]", 4],
  ["skill", "Which skill do you most want to develop this year?", "poll", JSON.stringify(["Collaboration", "Innovation", "Critical thinking", "Communication", "Leadership", "Other"]), 5],
  ["one-word", "What one word do you hope describes your UTN experience by the end of the year?", "word", "[]", 6],
];

// Seed sample questions only for a new database; preserve any legacy room settings.
export async function ensureMainRoom() {
  const database = db();
  const existing = await database.prepare("SELECT id FROM rooms WHERE id = 'main'").first();
  if (existing) return;
  const old = await database.prepare("SELECT active_question_id, accepting, show_results FROM room_settings WHERE id = 1").first<{active_question_id: string | null; accepting: number; show_results: number}>();
  await database.batch([
    database.prepare("INSERT OR IGNORE INTO rooms (id, title, phase, active_question_id, accepting, show_results, created_at) VALUES ('main', 'WOW@UTN 2026', ?, ?, ?, ?, ?)").bind(old?.active_question_id ? "question" : "start", old?.active_question_id ?? null, old?.accepting ?? 0, old?.show_results ?? 1, Date.now()),
    ...(!old ? starters.map(([id, prompt, type, options, sort]) => database.prepare("INSERT OR IGNORE INTO questions (id, room_id, prompt, type, options, sort_order, created_at) VALUES (?, 'main', ?, ?, ?, ?, ?)").bind(id, prompt, type, options, sort, Date.now())) : []),
  ]);
}
export async function getRoom(id: string): Promise<Room | null> {
  if (id === "main") await ensureMainRoom();
  return await db().prepare("SELECT id, title, phase, closed, active_question_id, accepting, show_results, rating_item_index, rating_sort, rating_round FROM rooms WHERE id = ?").bind(id).first<Room>();
}
export async function getQuestions(id: string): Promise<Question[]> {
  const rows = await db().prepare("SELECT id, prompt, type, options, sort_order, rating_min, rating_max, media_type, media_url, media_alt FROM questions WHERE room_id = ? ORDER BY sort_order, created_at").bind(id).all();
  return (rows.results ?? []).map((q: any) => ({ ...q, options: JSON.parse(q.options || "[]") }));
}
async function activeQuestion(room: Room, forHost = false): Promise<Question | null> {
  if ((!forHost && room.phase !== "question" && room.phase !== "rating-summary") || !room.active_question_id) return null;
  const q = await db().prepare("SELECT id, prompt, type, options, sort_order, rating_min, rating_max, media_type, media_url, media_alt FROM questions WHERE id = ? AND room_id = ?").bind(room.active_question_id, room.id).first<any>();
  return q ? { ...q, options: JSON.parse(q.options || "[]") } : null;
}
async function count(id: string) {
  const total = await db().prepare("SELECT count(*) AS count FROM participants WHERE room_id = ? AND joined_explicit = 1").bind(id).first<{ count: number }>();
  return total?.count ?? 0;
}
function base(room: Room, active: Question | null) {
  return { roomId: room.id, roomTitle: room.title, phase: room.phase, closed: !!room.closed, active, accepting: !room.closed && room.phase === "question" && !!room.accepting, showResults: !!room.show_results, ratingItemIndex: room.rating_item_index, ratingSort: room.rating_sort, ratingRound: room.rating_round };
}
// Participant responses expose the current question and their own answer, not host controls.
export async function getParticipantState(room: Room, participantId?: string) {
  if (room.closed) return { ...base(room, null), joined: false, name: null, myAnswer: null };
  const active = room.phase === "question" ? await activeQuestion(room) : null;
  const [me, mine] = await Promise.all([
    participantId ? db().prepare("SELECT name, joined_explicit FROM participants WHERE id = ? AND room_id = ?").bind(participantId, room.id).first<{ name: string | null; joined_explicit: number }>() : null,
    participantId && active ? (active.type === "rating"
      ? db().prepare("SELECT value FROM rating_answers WHERE question_id = ? AND item_index = ? AND participant_id = ?").bind(active.id, room.rating_item_index, participantId).first<{value: number}>()
      : db().prepare("SELECT value FROM answers WHERE question_id = ? AND participant_id = ?").bind(active.id, participantId).first<{value: string}>()) : null,
  ]);
  return { ...base(room, active), joined: !!me?.joined_explicit, name: me?.name ?? null, myAnswer: mine?.value == null ? null : String(mine.value) };
}
async function ratingSummary(question: Question) {
  const rows = await db().prepare("SELECT item_index, value FROM rating_answers WHERE question_id = ? ORDER BY item_index").bind(question.id).all<{item_index: number; value: number}>();
  return summarizeRatings(question.options, rows.results ?? []);
}
// Centralize the aggregate data needed to render the projector view.
export async function getDisplayState(room: Room) {
  const active = await activeQuestion(room);
  const isRating = active?.type === "rating";
  const summary = isRating && room.phase === "rating-summary";
  const [total, rows, recent, answerTotal] = await Promise.all([
    count(room.id),
    active && !summary && room.show_results ? (isRating
      ? db().prepare("SELECT id, question_id, participant_id, CAST(value AS TEXT) AS value, 0 AS hidden, created_at, NULL AS name FROM rating_answers WHERE question_id = ? AND item_index = ? ORDER BY created_at DESC LIMIT 500").bind(active.id, room.rating_item_index).all<Answer>()
      : db().prepare("SELECT a.id, a.question_id, a.participant_id, a.value, a.hidden, a.created_at, p.name FROM answers a LEFT JOIN participants p ON a.participant_id = p.id WHERE a.question_id = ? AND a.hidden = 0 ORDER BY a.created_at DESC LIMIT 500").bind(active.id).all<Answer>()) : { results: [] as Answer[] },
    db().prepare("SELECT id, emoji, created_at FROM reactions WHERE room_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 100").bind(room.id, Date.now() - 15000).all(),
    active && !summary ? db().prepare(isRating ? "SELECT count(*) AS count FROM rating_answers WHERE question_id = ? AND item_index = ?" : "SELECT count(*) AS count FROM answers WHERE question_id = ? AND hidden = 0").bind(...(isRating ? [active.id, room.rating_item_index] : [active.id])).first<{count: number}>() : null,
  ]);
  const answers = rows.results ?? [];
  return { ...base(room, active), participantCount: total, answerCount: answerTotal?.count ?? 0, answers, ratingSummary: summary && room.show_results ? await ratingSummary(active!) : undefined, reactions: recent.results ?? [] };
}
// Host state includes the question list and detailed answers for moderation.
export async function getHostState(room: Room) {
  const active = await activeQuestion(room, true);
  const isRating = active?.type === "rating";
  const [total, questions, rows, rooms] = await Promise.all([
    count(room.id), getQuestions(room.id),
    active ? (isRating
      ? db().prepare("SELECT a.id, a.question_id, a.participant_id, CAST(a.value AS TEXT) AS value, 0 AS hidden, a.created_at, p.name FROM rating_answers a LEFT JOIN participants p ON a.participant_id = p.id WHERE a.question_id = ? AND a.item_index = ? ORDER BY a.created_at DESC LIMIT 500").bind(active.id, room.rating_item_index).all<Answer>()
      : db().prepare("SELECT a.id, a.question_id, a.participant_id, a.value, a.hidden, a.created_at, p.name FROM answers a LEFT JOIN participants p ON a.participant_id = p.id WHERE a.question_id = ? ORDER BY a.created_at DESC LIMIT 500").bind(active.id).all<Answer>()) : { results: [] as Answer[] },
    db().prepare("SELECT id, title FROM rooms ORDER BY created_at, id").all<{id: string; title: string}>(),
  ]);
  const allAnswers = rows.results ?? [];
  return { ...base(room, active), selectedQuestionId: room.active_question_id, participantCount: total, questions, rooms: rooms.results ?? [], answerCount: allAnswers.filter(a => !a.hidden).length, answers: allAnswers.filter(a => !a.hidden), allAnswers, ratingSummary: isRating ? await ratingSummary(active!) : undefined };
}
export function json(data: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

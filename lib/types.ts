import type { RatingStat, RatingSort, RatingRound } from "@/lib/rating";
export type Question = { id: string; prompt: string; type: "poll" | "multi" | "word" | "number" | "text" | "rating"; options: string[]; sort_order: number; rating_min: number; rating_max: number; media_type: "" | "image" | "video"; media_url: string; media_alt: string };
export type Answer = { id: string; value: string; name: string | null; hidden: number; created_at: number };
export type RoomState = {
  roomId: string; roomTitle: string; phase: "start" | "transition" | "question" | "rating-summary" | "end";
  closed: boolean; selectedQuestionId?: string | null;
  ratingItemIndex: number; ratingSort: RatingSort; ratingRound: RatingRound; ratingSummary?: RatingStat[];
  rooms?: Array<{ id: string; title: string }>;
  questions?: Question[]; active: Question | null; accepting: boolean; showResults: boolean;
  participantCount?: number; answerCount?: number; answers?: Answer[]; allAnswers?: Answer[];
  myAnswer?: string | null; name?: string | null; joined?: boolean;
  reactions?: Array<{ id: string; emoji: string; created_at: number }>;
};
export function currentRoom() {
  if (typeof window === "undefined") return "main";
  const id = new URLSearchParams(window.location.search).get("room") || "main";
  return /^[a-z0-9-]{1,40}$/.test(id) ? id : "main";
}
export function withRoom(url: string, id: string) { return `${url}?room=${encodeURIComponent(id)}`; }
export async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (url.startsWith("/api/room") && typeof window !== "undefined") headers.set("X-Participant-ID", getParticipantId(new URL(url, window.location.origin).searchParams.get("room") || "main"));
  const response = await fetch(url, { cache: "no-store", credentials: "same-origin", ...options, headers });
  const data = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(String(data.error || "Something went wrong"));
  return data as T;
}
const fallbackIds = new Map<string, string>();
function getParticipantId(room: string) {
  try {
    const key = `wow_utn_2026_participant_id_${room}`;
    // Keep participants from the original single-room version in the main room.
    let id = localStorage.getItem(key) || (room === "main" ? localStorage.getItem("wow_utn_2026_participant_id") : null);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) id = crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    if (!fallbackIds.has(room)) fallbackIds.set(room, crypto.randomUUID());
    return fallbackIds.get(room)!;
  }
}
export function post(action: Record<string, unknown>, url = "/api/room") {
  return requestJson<RoomState>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
}

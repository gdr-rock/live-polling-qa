import { getDisplayState, getRoom, json, roomId } from "@/lib/room";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const id = roomId(request);
    const room = id && await getRoom(id);
    return room ? json(await getDisplayState(room)) : json({ error: "Workspace not found" }, 404);
  } catch (error) { console.error(error); return json({ error: "The room is temporarily unavailable" }, 503); }
}

import { clearHostCookie, isHost, setHostCookie, validCode } from "@/lib/host";
import { json, sameOrigin } from "@/lib/room";

export async function GET() { return json({ authenticated: await isHost() }); }

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Invalid request" }, 403);
  const body = await request.json() as { code?: string };
  if (!body.code || !(await validCode(body.code))) return json({ error: "That host code does not match" }, 401);
  await setHostCookie(request);
  return json({ authenticated: true });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Invalid request" }, 403);
  await clearHostCookie();
  return json({ authenticated: false });
}

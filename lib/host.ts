import { env } from "cloudflare:workers";
import { cookies } from "next/headers";

const cookieName = "welcome_host";

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

// Keep the host code in a runtime secret and derive an opaque cookie value from it.
export async function hostToken() {
  const code = (env as unknown as { HOST_CODE?: string }).HOST_CODE;
  if (!code) throw new Error("Host code is not configured");
  return digest(code + ":utn-welcome-host-v1");
}

// Compare digests without returning early on mismatched characters.
export async function validCode(value: string) {
  const expected = await hostToken();
  const actual = await digest(value.trim() + ":utn-welcome-host-v1");
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return mismatch === 0;
}

export async function isHost() {
  const jar = await cookies();
  const provided = jar.get(cookieName)?.value;
  if (!provided) return false;
  const expected = await hostToken();
  if (provided.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0;
}

export async function setHostCookie(request: Request) {
  const jar = await cookies();
  jar.set(cookieName, await hostToken(), { httpOnly: true, secure: new URL(request.url).protocol === "https:", sameSite: "strict", path: "/", maxAge: 60 * 60 * 24 * 7 });
}

export async function clearHostCookie() {
  const jar = await cookies();
  jar.delete(cookieName);
}

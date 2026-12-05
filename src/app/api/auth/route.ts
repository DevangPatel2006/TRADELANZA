import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/infra/resilience";
import {
  authenticateUser,
  createSessionToken,
  getCookieFromHeader,
  hasRegisteredUsers,
  registerUser,
  verifySessionToken,
} from "@/lib/infra/security";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const token = getCookieFromHeader(req.headers.get("cookie"), "tl_session");
  const session = verifySessionToken(token);
  return NextResponse.json({
    authEnabled: hasRegisteredUsers(),
    authenticated: Boolean(session),
    username: session?.username ?? null,
  });
}

export async function POST(req: Request) {
  const rl = checkRateLimit("auth_post", 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  }

  const body = (await req.json()) as {
    action?: "register" | "login" | "logout";
    username?: string;
    password?: string;
  };

  if (body.action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.set("tl_session", "", { httpOnly: true, path: "/", maxAge: 0 });
    return res;
  }

  const username = body.username || "";
  const password = body.password || "";

  if (body.action === "register") {
    const result = registerUser(username, password);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const token = createSessionToken(username.trim().toLowerCase());
    const res = NextResponse.json({ ok: true, username: username.trim().toLowerCase() });
    res.cookies.set("tl_session", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
    return res;
  }

  if (body.action === "login") {
    const ok = authenticateUser(username, password);
    if (!ok) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }
    const token = createSessionToken(username.trim().toLowerCase());
    const res = NextResponse.json({ ok: true, username: username.trim().toLowerCase() });
    res.cookies.set("tl_session", token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 86400,
    });
    return res;
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}

// POST /api/auth/session — troca um ID token do Firebase Auth por um
// cookie de sessão do dono (5 dias). Só a conta do dono consegue criar
// a sessão; qualquer outra conta recebe 401.

import { NextResponse } from "next/server";
import {
  createOwnerSessionCookie,
  SESSION_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  verifyOwnerIdToken,
} from "@/lib/auth";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const idToken =
    typeof body?.idToken === "string" ? body.idToken : "";
  if (!idToken) {
    return NextResponse.json(
      { error: "idToken é obrigatório" },
      { status: 401 },
    );
  }
  const owner = await verifyOwnerIdToken(idToken);
  if (!owner) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  const sessionCookie = await createOwnerSessionCookie(idToken);
  if (!sessionCookie) {
    return NextResponse.json(
      { error: "Não foi possível criar a sessão" },
      { status: 401 },
    );
  }
  const res = NextResponse.json({ ok: true, email: owner.email });
  res.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
  return res;
}

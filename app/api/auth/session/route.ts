// POST /api/auth/session — troca um ID token do Firebase Auth pelo
// cookie de sessão do dono (1h, a validade do ID token). O cookie guarda
// o próprio ID token; o servidor o verifica a cada requisição com as
// chaves públicas do Google. Só a conta do dono consegue criar a sessão;
// qualquer outra conta recebe 401.

import { NextResponse } from "next/server";
import {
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
  // Diagnóstico temporário (remover após resolver o login).
  console.warn("[auth/session] POST recebido, token presente:", Boolean(idToken));
  if (!idToken) {
    return NextResponse.json(
      { error: "idToken é obrigatório" },
      { status: 401 },
    );
  }
  const owner = await verifyOwnerIdToken(idToken);
  if (!owner) {
    // Diagnóstico temporário (remover após resolver o login).
    console.warn("[auth/session] verifyOwnerIdToken retornou null");
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  // Diagnóstico temporário (remover após resolver o login).
  console.warn("[auth/session] sessão criada para", owner.email);
  const res = NextResponse.json({ ok: true, email: owner.email });
  res.cookies.set(SESSION_COOKIE_NAME, idToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
  return res;
}

// POST /api/auth/session — troca um ID token do Firebase Auth pelo
// cookie de sessão do dono (1h, a validade do ID token). O cookie guarda
// o próprio ID token; o servidor o verifica a cada requisição com as
// chaves públicas do Google. Só a conta do dono consegue criar a sessão;
// qualquer outra conta recebe 401.

import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  verifyOwnerIdTokenDetailed,
} from "@/lib/auth";

/** O cookie só é `secure` quando a requisição chegou por HTTPS. */
function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0].trim() === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const idToken =
    typeof body?.idToken === "string" ? body.idToken : "";
  if (!idToken) {
    return NextResponse.json(
      { error: "idToken é obrigatório", code: "token_ausente" },
      { status: 401 },
    );
  }
  const result = await verifyOwnerIdTokenDetailed(idToken);
  if (!result.ok) {
    const message =
      result.reason === "nao_e_dono"
        ? "Essa conta Google não é a dona do hub."
        : "Não foi possível validar o login do Google.";
    return NextResponse.json(
      { error: message, code: result.reason },
      { status: 401 },
    );
  }
  const res = NextResponse.json({ ok: true, email: result.session.email });
  res.cookies.set(SESSION_COOKIE_NAME, idToken, {
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
  return res;
}

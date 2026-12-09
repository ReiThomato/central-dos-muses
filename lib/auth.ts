// Autenticação do dono da Central dos Muses (servidor).
// "server-only" — NUNCA importe este arquivo em componentes do navegador.
// O hub é pessoal: só a conta Google do dono entra no site, e só o dono
// chama as rotas de API. Falhe fechado: sem Admin configurado, sem lista
// de donos ou sem credencial válida, tudo é negado.

import "server-only";
import { cookies } from "next/headers";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import { getAdminApp } from "./firebase-admin";

export const SESSION_COOKIE_NAME = "cdm_session";
/** Duração do cookie de sessão: 5 dias (em segundos). */
export const SESSION_COOKIE_MAX_AGE = 5 * 24 * 60 * 60;

export type OwnerSession = { uid: string; email: string };

/** E-mails donos do hub, de HUB_OWNER_EMAIL (separados por vírgula). */
export function getOwnerEmails(): string[] {
  const raw = process.env.HUB_OWNER_EMAIL ?? "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isOwnerEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return getOwnerEmails().includes(email.toLowerCase());
}

function toSession(decoded: DecodedIdToken): OwnerSession | null {
  if (!isOwnerEmail(decoded.email)) return null;
  return { uid: decoded.uid, email: decoded.email ?? "" };
}

async function verifyIdTokenRaw(
  idToken: string,
): Promise<DecodedIdToken | null> {
  const app = getAdminApp();
  if (!app) return null;
  try {
    return await getAuth(app).verifyIdToken(idToken);
  } catch {
    return null;
  }
}

/**
 * Verifica um ID token do Firebase Auth e confere se é do dono.
 * Devolve a sessão ou null (token inválido, expirado ou não-dono).
 */
export async function verifyOwnerIdToken(
  idToken: string,
): Promise<OwnerSession | null> {
  if (getOwnerEmails().length === 0) return null;
  const decoded = await verifyIdTokenRaw(idToken);
  if (!decoded) return null;
  return toSession(decoded);
}

/** Cria um cookie de sessão do Firebase (5 dias) para um ID token válido. */
export async function createOwnerSessionCookie(
  idToken: string,
): Promise<string | null> {
  const app = getAdminApp();
  if (!app) return null;
  try {
    return await getAuth(app).createSessionCookie(idToken, {
      expiresIn: SESSION_COOKIE_MAX_AGE * 1000,
    });
  } catch {
    return null;
  }
}

async function verifySessionCookieValue(
  value: string,
): Promise<OwnerSession | null> {
  const app = getAdminApp();
  if (!app || getOwnerEmails().length === 0) return null;
  try {
    const decoded = await getAuth(app).verifySessionCookie(value, true);
    return toSession(decoded);
  } catch {
    return null;
  }
}

/**
 * Lê o cookie de sessão da requisição (Server Components / Route Handlers)
 * e verifica se é do dono. Devolve a sessão ou null.
 */
export async function getOwnerSession(): Promise<OwnerSession | null> {
  let value: string | undefined;
  try {
    value = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  } catch {
    return null;
  }
  if (!value) return null;
  return verifySessionCookieValue(value);
}

export type AuthResult =
  | { ok: true; session: OwnerSession }
  | { ok: false; status: 401 | 403 };

/** Resposta padrão de negação do guarda. */
export function authErrorResponse(status: 401 | 403): Response {
  return Response.json(
    { error: status === 401 ? "Não autenticado" : "Acesso negado" },
    { status },
  );
}

function parseCookie(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * Guarda compartilhado das rotas de API. Aceita o cookie de sessão do dono
 * OU `Authorization: Bearer <ID token do Firebase>`.
 * Sem credencial → 401; credencial válida de quem não é dono → 403.
 */
export async function requireOwner(req: Request): Promise<AuthResult> {
  // 1. Cookie de sessão (o navegador envia sozinho nas chamadas do site).
  const cookieValue = parseCookie(
    req.headers.get("cookie") ?? "",
    SESSION_COOKIE_NAME,
  );
  if (cookieValue) {
    const app = getAdminApp();
    if (app) {
      try {
        const decoded = await getAuth(app).verifySessionCookie(
          cookieValue,
          true,
        );
        const session = toSession(decoded);
        if (session) return { ok: true, session };
        // Cookie válido, mas não é do dono.
        return { ok: false, status: 403 };
      } catch {
        // Cookie inválido/expirado: tenta o Bearer abaixo.
      }
    }
  }

  // 2. Bearer ID token.
  const authHeader = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return { ok: false, status: 401 };
  const decoded = await verifyIdTokenRaw(match[1]);
  if (!decoded) return { ok: false, status: 401 };
  const session = toSession(decoded);
  if (!session) return { ok: false, status: 403 };
  return { ok: true, session };
}

// Autenticação do dono da Central dos Muses (servidor).
// "server-only" — NUNCA importe este arquivo em componentes do navegador.
// O hub é pessoal: só a conta Google do dono entra no site, e só o dono
// chama as rotas de API. Falhe fechado: sem lista de donos, sem ID do
// projeto ou sem credencial válida, tudo é negado.
//
// POR QUE SEM firebase-admin/auth: o Admin Auth não carrega no runtime da
// Vercel — o jwks-rsa faz require() do jose (ESM) e o runtime devolve
// ERR_REQUIRE_ESM, nas versões 22 e 26 do Node. A verificação aqui é
// feita direto com o jose (ESM, empacotado pelo Turbopack) e as chaves
// públicas do Google (JWKS). O cookie de sessão guarda o próprio ID token
// do Firebase (válido por 1h); o cliente renova sozinho antes de expirar.

import "server-only";
import { cookies } from "next/headers";
import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTPayload,
} from "jose";
import { isAdminConfigured } from "./firebase-admin";

export const SESSION_COOKIE_NAME = "cdm_session";
/** Duração do cookie de sessão: 1h — a validade do ID token. */
export const SESSION_COOKIE_MAX_AGE = 3600;

/**
 * Dono padrão do hub. O e-mail fica aqui de propósito: o hub é pessoal e
 * precisa continuar acessível mesmo se a variável HUB_OWNER_EMAIL faltar
 * no deploy (foi o que travou o login antes). HUB_OWNER_EMAIL pode somar
 * outros e-mails, separados por vírgula.
 */
export const DEFAULT_OWNER_EMAIL = "hyago.my@gmail.com";

export type OwnerSession = { uid: string; email: string };

/** E-mails donos do hub: o padrão + os de HUB_OWNER_EMAIL (vírgula). */
export function getOwnerEmails(): string[] {
  const raw = process.env.HUB_OWNER_EMAIL ?? "";
  const configured = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([DEFAULT_OWNER_EMAIL, ...configured])];
}

function getProjectId(): string {
  return (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??
    process.env.FIREBASE_PROJECT_ID ??
    ""
  );
}

/** Chaves públicas do Google para ID tokens do Firebase (com cache). */
const jwks = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

/**
 * Verifica a assinatura e as claims de um ID token do Firebase Auth.
 * Devolve o payload ou null (assinatura inválida, expirado, emissor ou
 * público errado).
 */
async function verifyIdToken(idToken: string): Promise<JWTPayload | null> {
  const projectId = getProjectId();
  if (!projectId) {
    // Diagnóstico temporário (remover após resolver o login): sem projectId.
    console.warn("[auth] verifyIdToken sem projectId");
    return null;
  }
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    return payload;
  } catch (err) {
    // Diagnóstico temporário (remover após resolver o login): só o tipo
    // do erro, nunca o token.
    console.warn(
      "[auth] jwtVerify falhou:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

function toSession(payload: JWTPayload): OwnerSession | null {
  const email =
    typeof payload.email === "string" ? payload.email : null;
  const uid = typeof payload.sub === "string" ? payload.sub : "";
  if (!email || !uid) {
    // Diagnóstico temporário (remover após resolver o login).
    console.warn("[auth] toSession sem email ou uid:", {
      hasEmail: Boolean(email),
      hasUid: Boolean(uid),
    });
    return null;
  }
  const owners = getOwnerEmails();
  if (!owners.includes(email.toLowerCase())) {
    // Diagnóstico temporário (remover após resolver o login).
    console.warn("[auth] email fora da lista de donos:", {
      email,
      ownerListEmpty: owners.length === 0,
    });
    return null;
  }
  return { uid, email };
}

export type OwnerVerification =
  | { ok: true; session: OwnerSession }
  | { ok: false; reason: "token_invalido" | "nao_e_dono" };

/**
 * Verifica um ID token do Firebase Auth e confere se é do dono.
 * Devolve a sessão ou null (token inválido, expirado ou não-dono).
 */
export async function verifyOwnerIdToken(
  idToken: string,
): Promise<OwnerSession | null> {
  const result = await verifyOwnerIdTokenDetailed(idToken);
  return result.ok ? result.session : null;
}

/**
 * Igual a `verifyOwnerIdToken`, mas diz POR QUE falhou — a tela de login
 * usa isso para mostrar uma mensagem útil em vez de "não autorizado".
 */
export async function verifyOwnerIdTokenDetailed(
  idToken: string,
): Promise<OwnerVerification> {
  const payload = await verifyIdToken(idToken);
  if (!payload) return { ok: false, reason: "token_invalido" };
  const session = toSession(payload);
  if (!session) return { ok: false, reason: "nao_e_dono" };
  return { ok: true, session };
}

/**
 * Lê o cookie de sessão da requisição (Server Components / Route Handlers)
 * e verifica se é do dono. O cookie guarda o ID token do Firebase.
 * Devolve a sessão ou null.
 */
export async function getOwnerSession(): Promise<OwnerSession | null> {
  let value: string | undefined;
  try {
    value = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  } catch {
    return null;
  }
  if (!value) return null;
  return verifyOwnerIdToken(value);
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
  // Modo demonstração (sem Firebase Admin): não há dados reais para
  // proteger e o README promete o hub funcionando sem nenhuma conta.
  // Assim que o Firebase Admin está configurado, o guarda volta a exigir
  // a sessão do dono em todas as rotas.
  if (!isAdminConfigured) {
    return { ok: true, session: { uid: "demo", email: "demo@local" } };
  }

  // 1. Cookie de sessão (o navegador envia sozinho nas chamadas do site).
  const cookieValue = parseCookie(
    req.headers.get("cookie") ?? "",
    SESSION_COOKIE_NAME,
  );
  if (cookieValue) {
    const payload = await verifyIdToken(cookieValue);
    if (payload) {
      const session = toSession(payload);
      if (session) return { ok: true, session };
      // Token válido, mas não é do dono.
      return { ok: false, status: 403 };
    }
    // Cookie inválido/expirado: tenta o Bearer abaixo.
  }

  // 2. Bearer ID token.
  const authHeader = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return { ok: false, status: 401 };
  const payload = await verifyIdToken(match[1]);
  if (!payload) return { ok: false, status: 401 };
  const session = toSession(payload);
  if (!session) return { ok: false, status: 403 };
  return { ok: true, session };
}

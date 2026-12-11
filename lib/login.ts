// Ajuda do login no navegador: códigos de erro legíveis e a troca do ID
// token do Firebase pelo cookie de sessão do dono. Sem segredos: o token
// vai no corpo do POST e o servidor é quem valida.

export type SessionResult = { ok: boolean; status: number; code?: string };

/** Código cru do erro do Firebase (ex.: auth/unauthorized-domain). */
export function errorCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : "sem-codigo";
}

/** Mensagem legível para os erros do login com Google. */
export function loginErrorMessage(err: unknown): string {
  const code = errorCode(err);
  if (code === "auth/unauthorized-domain") {
    return "O domínio do site ainda não está autorizado no Firebase. Avise o Teo para liberar o domínio.";
  }
  if (code === "auth/operation-not-allowed") {
    return "O login com Google está desativado no Firebase. Avise o Teo.";
  }
  if (code === "auth/account-exists-with-different-credential") {
    return "Essa conta Google já está ligada a outro login. Tente outra conta.";
  }
  if (code === "auth/popup-blocked") {
    return "O navegador bloqueou a janela do Google. Libere popups para este site e tente de novo.";
  }
  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request"
  ) {
    return "A janela do Google foi fechada antes de terminar. Tente de novo.";
  }
  if (code === "auth/network-request-failed") {
    return "Não consegui falar com o Google. Confira a internet e tente de novo.";
  }
  return "Não foi possível entrar com o Google. Tente de novo.";
}

/** Troca o ID token pela sessão do dono. */
export async function createOwnerSession(
  idToken: string,
): Promise<SessionResult> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  let code: string | undefined;
  try {
    const data = (await res.json()) as { code?: unknown };
    code = typeof data.code === "string" ? data.code : undefined;
  } catch {
    // Resposta sem JSON: usa só o status.
  }
  return { ok: res.ok, status: res.status, code };
}

/** Mensagem legível para a falha ao criar a sessão. */
export function sessionErrorMessage(result: SessionResult): string {
  if (result.code === "nao_e_dono") {
    return "Essa conta Google não é a dona do hub. Entre com hyago.my@gmail.com.";
  }
  if (result.code === "token_invalido") {
    return "O login do Google expirou ou não foi validado. Tente de novo.";
  }
  return `Não consegui criar a sessão no hub (erro ${result.status}). Tente de novo.`;
}

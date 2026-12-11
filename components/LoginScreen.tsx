// Tela de login da Central dos Muses (cliente).
// Só a conta Google do dono entra no hub. Após o login com Google, o
// ID token vai para /api/auth/session, que cria o cookie de sessão;
// sem ele, a página inicial não renderiza nenhum dado do hub.

"use client";

import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  getFirebaseAuth,
  getGoogleRedirectResult,
  signInWithGoogle,
  signOut,
} from "@/lib/firebase";

/** Código cru do erro do Firebase (ex.: auth/unauthorized-domain). */
function errorCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : "sem-codigo";
}

// TEMPORÁRIO: manda o diagnóstico do login para o log do servidor, para
// ler o erro mesmo quando ele some da tela rápido demais. Sem segredos:
// só estados e códigos de erro. keepalive para sobreviver ao reload.
async function reportDiag(report: Record<string, string>): Promise<void> {
  try {
    await fetch("/api/auth/diag", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
      keepalive: true,
    });
  } catch {
    // Diagnóstico não pode quebrar o login.
  }
}

const LAST_ERROR_KEY = "cdm-ultimo-erro-login";

/** Mensagem legível para os erros do login com Google. */
function loginErrorMessage(err: unknown): string {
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
  if (code === "auth/popup-blocked" || code === "auth/popup-closed-by-user") {
    return "A janela do Google foi bloqueada ou fechada. Tente de novo.";
  }
  return "Não foi possível entrar com o Google. Tente de novo.";
}

// TEMPORÁRIO (remover quando o login estiver resolvido): estado visível do
// fluxo na tela, para diagnosticar onde o login trava sem mensagem de erro.
type Diag = {
  redirect: string;
  usuario: string;
  sessao: string;
  // Só os NOMES das chaves do Firebase no sessionStorage (nunca os valores,
  // que podem conter credenciais) + se a URL voltou com hash/query do Google.
  ss: string;
  url: string;
};

/** Lê só metadados seguros para o diagnóstico (nomes de chaves, não valores). */
function readDiagExtras(): { ss: string; url: string } {
  let ss = "vazio";
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.toLowerCase().includes("firebase")) keys.push(k);
    }
    if (keys.length > 0) ss = keys.join(",");
  } catch {
    ss = "inacessível";
  }
  const url =
    window.location.hash.length > 0
      ? "com-hash"
      : window.location.search.length > 0
        ? "com-query"
        : "limpa";
  return { ss, url };
}

type SessionResult = { ok: boolean; status: number; code?: string };

/** Troca o ID token pela sessão do dono. */
async function createOwnerSession(idToken: string): Promise<SessionResult> {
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
function sessionErrorMessage(result: SessionResult): string {
  if (result.code === "nao_e_dono") {
    return "Essa conta Google não é a dona do hub. Entre com hyago.my@gmail.com.";
  }
  if (result.code === "token_invalido") {
    return "O login do Google expirou ou não foi validado. Tente de novo.";
  }
  return `Não consegui criar a sessão no hub (erro ${result.status}). Tente de novo.`;
}

export default function LoginScreen() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // TEMPORÁRIO: último erro guardado, para não sumir com o reload.
  const [lastError, setLastError] = useState<string | null>(null);
  const [diag, setDiag] = useState<Diag>({
    redirect: "aguardando",
    usuario: "nenhum",
    sessao: "não tentada",
    ss: "?",
    url: "?",
  });
  const tried = useRef(false);

  // Uma tentativa completa de sessão: primeiro o resultado do redirect
  // (volta do Google), depois o usuário já logado no navegador.
  async function attemptSession(origin: string): Promise<boolean> {
    if (tried.current) return false;
    tried.current = true;
    // TEMPORÁRIO: relatório do diagnóstico para o log do servidor.
    const extras = readDiagExtras();
    const report: Record<string, string> = {
      origin,
      redirect: "aguardando",
      usuario: "nenhum",
      sessao: "não tentada",
      ss: extras.ss,
      url: extras.url,
      erro: "",
    };
    const fail = (message: string): false => {
      report.erro = message;
      try {
        window.sessionStorage.setItem(LAST_ERROR_KEY, message);
      } catch {
        // Sem sessionStorage, o erro fica só na tela e no log.
      }
      setError(message);
      void reportDiag(report);
      return false;
    };
    try {
      const result = await getGoogleRedirectResult();
      if (result) {
        report.redirect = "ok";
        setDiag((d) => ({ ...d, redirect: "ok" }));
        const idToken = await result.user.getIdToken();
        report.usuario = result.user.email ?? "sem e-mail";
        report.sessao = "criando…";
        setDiag((d) => ({
          ...d,
          usuario: result.user.email ?? "sem e-mail",
          sessao: "criando…",
        }));
        const session = await createOwnerSession(idToken);
        if (session.ok) {
          report.sessao = "ok";
          setDiag((d) => ({ ...d, sessao: "ok" }));
          await reportDiag(report);
          window.location.reload();
          return true;
        }
        report.sessao = `falhou ${session.status}`;
        setDiag((d) => ({ ...d, sessao: `falhou ${session.status}` }));
        // Conta válida no Google, mas não é a dona do hub: sai e avisa.
        const auth = getFirebaseAuth();
        if (auth) await signOut(auth);
        return fail(sessionErrorMessage(session));
      }
      report.redirect = "sem resultado";
      setDiag((d) => ({ ...d, redirect: "sem resultado" }));
    } catch (err) {
      report.redirect = `erro ${errorCode(err)}`;
      setDiag((d) => ({
        ...d,
        redirect: `erro ${loginErrorMessage(err)}`,
      }));
      return fail(`${errorCode(err)}: ${loginErrorMessage(err)}`);
    }

    // Sem resultado de redirect: tenta o usuário já logado no navegador.
    const auth = getFirebaseAuth();
    const user = auth?.currentUser ?? null;
    if (!user) {
      setDiag((d) => ({ ...d, usuario: "nenhum" }));
      void reportDiag(report);
      return false;
    }
    report.usuario = user.email ?? "sem e-mail";
    report.sessao = "criando…";
    setDiag((d) => ({
      ...d,
      usuario: user.email ?? "sem e-mail",
      sessao: "criando…",
    }));
    try {
      const idToken = await user.getIdToken();
      const session = await createOwnerSession(idToken);
      if (session.ok) {
        report.sessao = "ok";
        setDiag((d) => ({ ...d, sessao: "ok" }));
        await reportDiag(report);
        window.location.reload();
        return true;
      }
      report.sessao = `falhou ${session.status}`;
      setDiag((d) => ({ ...d, sessao: `falhou ${session.status}` }));
      return fail(sessionErrorMessage(session));
    } catch (err) {
      report.sessao = "falhou rede";
      setDiag((d) => ({ ...d, sessao: "falhou rede" }));
      return fail(
        `${errorCode(err)}: Não consegui falar com o hub. Tente de novo.`,
      );
    }
  }

  // Volta do Google (login por redirect) e usuário já logado: tenta a sessão.
  useEffect(() => {
    setDiag((d) => ({ ...d, ...readDiagExtras() }));
    try {
      setLastError(window.sessionStorage.getItem(LAST_ERROR_KEY));
    } catch {
      // Sem sessionStorage, segue sem o último erro.
    }
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      await attemptSession("mount");
      setDiag((d) => ({ ...d, ...readDiagExtras() }));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quem já entrou antes continua logado no Google no navegador.
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, () => {
      void attemptSession("auth-state");
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O retorno do Google pode restaurar a página do cache do navegador
  // (bfcache) sem recarregar: nesse caso os efeitos acima não rodam de
  // novo, e o resultado do redirect nunca é lido. Pior: o SDK do
  // Firebase guarda o resultado de getRedirectResult() num mapa
  // em memória (redirectOutcomeMap) pelo tempo de vida da página —
  // depois da primeira chamada, qualquer nova chamada devolve o
  // null guardado sem nem olhar a flag do sessionStorage. Por isso
  // tentar de novo no lugar não adianta: é preciso recarregar de
  // verdade, para zerar o mapa do SDK e ler a flag do zero.
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        window.location.reload();
      }
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogin() {
    setError(null);
    setLastError(null);
    try {
      window.sessionStorage.removeItem(LAST_ERROR_KEY);
    } catch {
      // Sem sessionStorage, segue o login.
    }
    setBusy(true);
    try {
      // Redirect: a página sai para o Google e volta sozinha; o resultado
      // é lido pela tentativa acima. Se o redirect falhar, cai no catch.
      await signInWithGoogle();
    } catch (err) {
      const message = `${errorCode(err)}: ${loginErrorMessage(err)}`;
      try {
        window.sessionStorage.setItem(LAST_ERROR_KEY, message);
      } catch {
        // Sem sessionStorage, o erro fica só na tela e no log.
      }
      setError(message);
      void reportDiag({
        origin: "click",
        redirect: "erro no clique",
        usuario: "nenhum",
        sessao: "não tentada",
        ...readDiagExtras(),
        erro: message,
      });
      setBusy(false);
    }
  }

  return (
    <div className="app-viewport flex w-full flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-gray-900">
      <div className="text-center">
        <h1 className="text-xl font-semibold">Central dos Muses</h1>
        <p className="mt-1 text-sm text-gray-500">
          Hub particular. Só o dono entra aqui.
        </p>
      </div>
      <button
        onClick={handleLogin}
        disabled={busy}
        className="rounded-md bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
      >
        {busy ? "Entrando…" : "Entrar com Google"}
      </button>
      {error && (
        <p className="max-w-xs text-center text-sm text-red-600">{error}</p>
      )}
      {/* TEMPORÁRIO: último erro guardado (sobrevive ao reload). */}
      {!error && lastError && (
        <p className="max-w-xs text-center text-sm text-red-600">
          último erro: {lastError}
        </p>
      )}
      {/* TEMPORÁRIO: detalhes do fluxo, escondidos até serem necessários. */}
      <details className="max-w-xs text-center text-xs text-gray-400">
        <summary className="cursor-pointer select-none">
          Detalhes do login
        </summary>
        <p className="mt-1">
          redirect: {diag.redirect} · usuário: {diag.usuario} · sessão:{" "}
          {diag.sessao} · ss: {diag.ss} · url: {diag.url}
        </p>
      </details>
    </div>
  );
}

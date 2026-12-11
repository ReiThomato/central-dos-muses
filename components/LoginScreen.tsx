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

/** Mensagem legível para os erros do login com Google. */
function loginErrorMessage(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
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

/** Troca o ID token pela sessão do dono; devolve o status HTTP. */
async function createOwnerSession(idToken: string): Promise<number> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  return res.status;
}

export default function LoginScreen() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
    try {
      const result = await getGoogleRedirectResult();
      if (result) {
        setDiag((d) => ({ ...d, redirect: "ok" }));
        const idToken = await result.user.getIdToken();
        setDiag((d) => ({
          ...d,
          usuario: result.user.email ?? "sem e-mail",
          sessao: "criando…",
        }));
        const status = await createOwnerSession(idToken);
        if (status === 200) {
          setDiag((d) => ({ ...d, sessao: "ok" }));
          window.location.reload();
          return true;
        }
        setDiag((d) => ({ ...d, sessao: `falhou ${status}` }));
        // Conta válida no Google, mas não é a dona do hub: sai e avisa.
        const auth = getFirebaseAuth();
        if (auth) await signOut(auth);
        setError("Essa conta Google não é a dona do hub. Entre com a conta do dono.");
        return false;
      }
      setDiag((d) => ({ ...d, redirect: "sem resultado" }));
    } catch (err) {
      setDiag((d) => ({
        ...d,
        redirect: `erro ${loginErrorMessage(err)}`,
      }));
      setError(loginErrorMessage(err));
      return false;
    }

    // Sem resultado de redirect: tenta o usuário já logado no navegador.
    const auth = getFirebaseAuth();
    const user = auth?.currentUser ?? null;
    if (!user) {
      setDiag((d) => ({ ...d, usuario: "nenhum" }));
      return false;
    }
    setDiag((d) => ({
      ...d,
      usuario: user.email ?? "sem e-mail",
      sessao: "criando…",
    }));
    try {
      const idToken = await user.getIdToken();
      const status = await createOwnerSession(idToken);
      if (status === 200) {
        setDiag((d) => ({ ...d, sessao: "ok" }));
        window.location.reload();
        return true;
      }
      setDiag((d) => ({ ...d, sessao: `falhou ${status}` }));
      setError(
        `Não consegui criar a sessão no hub (erro ${status}). Avise o Teo.`,
      );
      return false;
    } catch {
      setDiag((d) => ({ ...d, sessao: "falhou rede" }));
      setError("Não consegui falar com o hub. Tente de novo.");
      return false;
    }
  }

  // Volta do Google (login por redirect) e usuário já logado: tenta a sessão.
  useEffect(() => {
    setDiag((d) => ({ ...d, ...readDiagExtras() }));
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
    setBusy(true);
    try {
      // Redirect: a página sai para o Google e volta sozinha; o resultado
      // é lido pela tentativa acima. Se o redirect falhar, cai no catch.
      await signInWithGoogle();
    } catch (err) {
      setError(loginErrorMessage(err));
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
      {/* TEMPORÁRIO: diagnóstico visível do login (remover depois). */}
      <p className="max-w-xs text-center text-xs text-gray-400">
        diagnóstico: redirect: {diag.redirect} · usuário: {diag.usuario} ·
        sessão: {diag.sessao} · ss: {diag.ss} · url: {diag.url}
      </p>
    </div>
  );
}

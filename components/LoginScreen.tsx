// Tela de login da Central dos Muses (cliente).
// Só a conta Google do dono entra no hub. Após o login com Google, o
// ID token vai para /api/auth/session, que cria o cookie de sessão;
// sem ele, a página inicial não renderiza nenhum dado do hub.
//
// O login tenta POPUP primeiro (confiável no computador e no celular) e
// só cai para redirect se o navegador bloquear a janela. O resultado do
// redirect é lido ao voltar e, se ele se perder no caminho, a tela avisa
// em vez de voltar silenciosamente para o login. Se o usuário já está
// logado no navegador, a sessão é recriada sozinha, sem exigir clique.

"use client";

import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type UserCredential } from "firebase/auth";
import {
  clearPendingRedirect,
  getFirebaseAuth,
  getGoogleRedirectResult,
  hasPendingRedirect,
  signInWithGoogle,
  signOut,
} from "@/lib/firebase";
import {
  createOwnerSession,
  errorCode,
  loginErrorMessage,
  sessionErrorMessage,
} from "@/lib/login";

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

// TEMPORÁRIO (remover quando o login estiver resolvido): estado visível do
// fluxo na tela, para diagnosticar onde o login trava sem mensagem de erro.
type Diag = {
  fluxo: string;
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

export default function LoginScreen() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // TEMPORÁRIO: último erro guardado, para não sumir com o reload.
  const [lastError, setLastError] = useState<string | null>(null);
  const [diag, setDiag] = useState<Diag>({
    fluxo: "aguardando",
    usuario: "nenhum",
    sessao: "não tentada",
    ss: "?",
    url: "?",
  });
  // Uma tentativa por vez: mount, onAuthStateChanged e o clique do popup
  // não podem criar a sessão em paralelo. Dois POSTs ao mesmo tempo
  // faziam um reload abortar o fetch do outro, e a tela mostrava
  // "não consegui falar com o hub" mesmo com o login já concluído.
  const inFlight = useRef<Promise<boolean> | null>(null);
  // Enquanto o popup do clique está aberto, o onAuthStateChanged não
  // dispara outra tentativa: quem cria a sessão é o próprio clique.
  const clicking = useRef(false);

  function attemptSession(
    origin: string,
    credential?: UserCredential,
  ): Promise<boolean> {
    if (!inFlight.current) return startAttempt(origin, credential);
    if (!credential) return inFlight.current;
    // Chegou a credencial do popup com uma tentativa passiva em curso:
    // espera ela terminar e só repete se ela não criou a sessão.
    return inFlight.current.then((ok) =>
      ok ? true : startAttempt(origin, credential),
    );
  }

  function startAttempt(
    origin: string,
    credential?: UserCredential,
  ): Promise<boolean> {
    const run = runAttempt(origin, credential);
    inFlight.current = run;
    void run.finally(() => {
      if (inFlight.current === run) inFlight.current = null;
    });
    return run;
  }

  // Uma tentativa completa de sessão: usa a credencial do popup (quando
  // veio do clique), o resultado do redirect (volta do Google) ou o
  // usuário já logado no navegador — e troca o ID token pelo cookie.
  async function runAttempt(
    origin: string,
    credential?: UserCredential,
  ): Promise<boolean> {
    const extras = readDiagExtras();
    const report: Record<string, string> = {
      origin,
      fluxo: "iniciando",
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

    let user = credential?.user ?? null;
    if (credential) {
      report.fluxo = "popup ok";
      setDiag((d) => ({ ...d, fluxo: "popup ok" }));
    }

    if (!user) {
      try {
        const result = await getGoogleRedirectResult();
        if (result) {
          user = result.user;
          report.fluxo = "redirect ok";
          setDiag((d) => ({ ...d, fluxo: "redirect ok" }));
        } else if (hasPendingRedirect()) {
          // A página saiu para o Google por redirect e voltou sem
          // resultado: o handler perdeu o estado. Avisa em vez de deixar
          // a pessoa presa num loop silencioso.
          clearPendingRedirect();
          report.fluxo = "redirect sem resultado";
          setDiag((d) => ({ ...d, fluxo: "redirect sem resultado" }));
          return fail(
            "O Google não devolveu o login neste navegador. Tente de novo: o botão abre uma janela do Google.",
          );
        } else {
          report.fluxo = "sem redirect";
          setDiag((d) => ({ ...d, fluxo: "sem redirect" }));
        }
      } catch (err) {
        clearPendingRedirect();
        report.fluxo = `erro ${errorCode(err)}`;
        setDiag((d) => ({
          ...d,
          fluxo: `erro ${errorCode(err)}`,
        }));
        return fail(`${errorCode(err)}: ${loginErrorMessage(err)}`);
      }
    }

    if (!user) {
      user = getFirebaseAuth()?.currentUser ?? null;
      if (user) {
        report.fluxo = `usuário ${origin}`;
        setDiag((d) => ({ ...d, fluxo: `usuário ${origin}` }));
      }
    }

    // Ninguém logado: é o estado normal da tela, não é erro.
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
        try {
          window.sessionStorage.removeItem(LAST_ERROR_KEY);
        } catch {
          // Sem sessionStorage, não há erro guardado para limpar.
        }
        await reportDiag(report);
        window.location.reload();
        return true;
      }
      report.sessao = `falhou ${session.status}`;
      setDiag((d) => ({ ...d, sessao: `falhou ${session.status}` }));
      // Conta válida no Google, mas sem direito à sessão: sai do Firebase
      // para não repetir a tentativa a cada mudança de estado.
      if (session.code === "nao_e_dono" || session.code === "token_invalido") {
        const auth = getFirebaseAuth();
        if (auth) await signOut(auth);
      }
      return fail(sessionErrorMessage(session));
    } catch (err) {
      report.sessao = "falhou rede";
      setDiag((d) => ({ ...d, sessao: "falhou rede" }));
      return fail(
        `${errorCode(err)}: Não consegui falar com o hub. Tente de novo.`,
      );
    }
  }

  // Ao abrir a tela: lê o resultado do redirect (se a página voltou do
  // Google) e, na falta dele, aproveita quem já está logado no navegador.
  useEffect(() => {
    setDiag((d) => ({ ...d, ...readDiagExtras() }));
    try {
      setLastError(window.sessionStorage.getItem(LAST_ERROR_KEY));
    } catch {
      // Sem sessionStorage, segue sem o último erro.
    }
    void attemptSession("mount");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quem já entrou antes continua logado no Google no navegador. Só age
  // quando existe usuário: o disparo inicial com null é ignorado (quem
  // trata o redirect é o efeito de mount acima).
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u && !clicking.current) void attemptSession("auth-state");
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
  // null guardado. Por isso tentar de novo no lugar não adianta: é
  // preciso recarregar de verdade. (O popup, caminho principal, não
  // passa por isso.)
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        window.location.reload();
      }
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function handleLogin() {
    setError(null);
    setLastError(null);
    try {
      window.sessionStorage.removeItem(LAST_ERROR_KEY);
    } catch {
      // Sem sessionStorage, segue o login.
    }
    clicking.current = true;
    setBusy(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome.method === "popup") {
        // O popup já autenticou no Firebase: troca o token pela sessão
        // e recarrega. Se falhar, a mensagem fica na tela.
        await attemptSession("popup", outcome.credential);
      }
      // Redirect: a página saiu para o Google e volta sozinha; o
      // resultado é lido pelo efeito de mount no retorno.
    } catch (err) {
      clearPendingRedirect();
      const message = `${errorCode(err)}: ${loginErrorMessage(err)}`;
      try {
        window.sessionStorage.setItem(LAST_ERROR_KEY, message);
      } catch {
        // Sem sessionStorage, o erro fica só na tela e no log.
      }
      setError(message);
      void reportDiag({
        origin: "click",
        fluxo: `erro ${errorCode(err)}`,
        usuario: "nenhum",
        sessao: "não tentada",
        ...readDiagExtras(),
        erro: message,
      });
    } finally {
      clicking.current = false;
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
          fluxo: {diag.fluxo} · usuário: {diag.usuario} · sessão:{" "}
          {diag.sessao} · ss: {diag.ss} · url: {diag.url}
        </p>
      </details>
    </div>
  );
}

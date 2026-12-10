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

/** Troca o ID token pela sessão do dono; devolve true se entrou. */
async function createOwnerSession(idToken: string): Promise<boolean> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  return res.ok;
}

export default function LoginScreen() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoTried = useRef(false);

  // Volta do Google (login por redirect): lê o resultado e cria a sessão.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await getGoogleRedirectResult();
        if (cancelled || !result) return;
        const idToken = await result.user.getIdToken();
        if (await createOwnerSession(idToken)) {
          window.location.reload();
          return;
        }
        // Conta válida no Google, mas não é a dona do hub: sai e avisa.
        const auth = getFirebaseAuth();
        if (auth) await signOut(auth);
        setError("Essa conta Google não é a dona do hub. Entre com a conta do dono.");
      } catch (err) {
        if (!cancelled) setError(loginErrorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Quem já entrou antes continua logado no Google no navegador: tenta
  // refazer a sessão sozinho, sem pedir o botão de novo.
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || autoTried.current) return;
      autoTried.current = true;
      try {
        const idToken = await user.getIdToken();
        if (await createOwnerSession(idToken)) window.location.reload();
      } catch {
        // Fica na tela de login com o botão.
      }
    });
    return unsub;
  }, []);

  async function handleLogin() {
    setError(null);
    setBusy(true);
    try {
      // Redirect: a página sai para o Google e volta sozinha; o resultado
      // é lido pelo efeito acima. Se o redirect falhar, cai no catch.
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
    </div>
  );
}

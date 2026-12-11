// Firebase do lado do navegador (cliente).
// Só é inicializado quando as variáveis NEXT_PUBLIC_FIREBASE_* existem.
// Sem elas, o app roda em modo demonstração com os dados de exemplo.

import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
} from "firebase/app";
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type UserCredential,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

export const isFirebaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
);

function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured) return null;
  if (getApps().length > 0) return getApp();
  return initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });
}

export function getDb(): Firestore | null {
  const app = getFirebaseApp();
  return app ? getFirestore(app) : null;
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseApp();
  return app ? getAuth(app) : null;
}

/**
 * Marca que a página está saindo para o Google pelo fluxo de redirect.
 * Se ela voltar sem resultado (o handler perdeu o estado no caminho), a
 * tela de login usa a marca para avisar em vez de voltar em silêncio.
 */
const REDIRECT_PENDING_KEY = "cdm-login-redirect-pendente";

function markRedirectPending(): void {
  try {
    window.sessionStorage.setItem(REDIRECT_PENDING_KEY, "1");
  } catch {
    // Sem sessionStorage, o aviso específico não é possível.
  }
}

/** Se a página saiu para o Google por redirect e ainda não voltou. */
export function hasPendingRedirect(): boolean {
  try {
    return window.sessionStorage.getItem(REDIRECT_PENDING_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearPendingRedirect(): void {
  try {
    window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    // Nada a limpar sem sessionStorage.
  }
}

/** Códigos do popup em que vale a pena tentar o redirect. */
const REDIRECT_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
  "auth/web-storage-unsupported",
]);

function errorCode(err: unknown): string {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : "";
}

export type GoogleSignInOutcome =
  | { method: "popup"; credential: UserCredential }
  | { method: "redirect" };

/**
 * Login com Google (Firebase Auth) por POPUP, com redirect só como
 * último recurso.
 *
 * POR QUE POPUP PRIMEIRO: no fluxo de redirect, o SDK grava o estado
 * inicial num iframe de `firebaseapp.com`, um domínio diferente do site.
 * Com o particionamento de armazenamento dos navegadores atuais, esse
 * estado não chega ao handler (ele acusa "missing initial state"), o
 * código do Google nunca é trocado por um usuário e a pessoa volta para
 * a tela de login sem erro — a origem dos 0 usuários no Firebase Auth.
 * O popup é uma janela de primeiro nível no domínio do Firebase, então
 * grava e lê o próprio estado sem depender do iframe. Se o navegador
 * bloquear o popup (comum em webview de celular), aí sim cai para o
 * redirect, e a página marca a saída para conseguir avisar caso o
 * resultado se perca.
 */
export async function signInWithGoogle(): Promise<GoogleSignInOutcome> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error("Firebase não configurado");
  const provider = new GoogleAuthProvider();
  // Sempre mostra o seletor: evita entrar com a conta errada quando o
  // navegador tem mais de uma conta Google logada.
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const credential = await signInWithPopup(auth, provider);
    clearPendingRedirect();
    return { method: "popup", credential };
  } catch (err) {
    const code = errorCode(err);
    if (REDIRECT_FALLBACK_CODES.has(code)) {
      markRedirectPending();
      await signInWithRedirect(auth, provider);
      return { method: "redirect" };
    }
    throw err;
  }
}

/** Resultado do login por redirect, ao voltar do Google (ou null). */
export async function getGoogleRedirectResult(): Promise<UserCredential | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  const result = await getRedirectResult(auth);
  if (result) clearPendingRedirect();
  return result;
}

export { signOut };

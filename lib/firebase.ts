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
 * Login com Google (Firebase Auth) por REDIRECIONAMENTO.
 * O login por popup (signInWithPopup) falha no celular: o Chrome mobile
 * bloqueia ou perde a janela do popup e o login nunca volta. O redirect
 * funciona no celular e no computador — o Google devolve o usuário para
 * o site, e a LoginScreen lê o resultado com getGoogleRedirectResult().
 * Exige o domínio do site na lista de domínios autorizados do Firebase
 * Auth (Authentication → Settings → Authorized domains).
 */
export async function signInWithGoogle() {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error("Firebase não configurado");
  const provider = new GoogleAuthProvider();
  return signInWithRedirect(auth, provider);
}

/** Resultado do login por redirect, ao voltar do Google (ou null). */
export async function getGoogleRedirectResult(): Promise<UserCredential | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  return getRedirectResult(auth);
}

export { signOut };

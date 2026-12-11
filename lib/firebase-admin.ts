// Firebase Admin SDK (servidor). Usado pelas rotas de API e pelo MCP.
// NUNCA importe este arquivo em componentes do navegador ("server-only").
// A service account vem das variáveis de ambiente — nenhuma credencial real
// fica no código. Duas formas aceitas:
//   1. FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
//   2. FIREBASE_SERVICE_ACCOUNT_JSON com o JSON inteiro da service account

import "server-only";
import {
  cert,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export const isAdminConfigured = Boolean(
  (process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY) ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
);

let adminApp: App | null = null;

export function getAdminApp(): App | null {
  if (!isAdminConfigured) return null;
  if (adminApp) return adminApp;
  if (getApps().length > 0) {
    adminApp = getApps()[0];
    return adminApp;
  }
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const serviceAccount = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    );
    adminApp = initializeApp({ credential: cert(serviceAccount) });
    return adminApp;
  }
  adminApp = initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      // A chave privada vem com \n escapados no .env — desfaz o escape.
      privateKey: (process.env.FIREBASE_PRIVATE_KEY ?? "").replace(
        /\\n/g,
        "\n",
      ),
    }),
  });
  return adminApp;
}

let adminDb: Firestore | null = null;

export function getAdminDb(): Firestore | null {
  if (adminDb) return adminDb;
  const app = getAdminApp();
  if (!app) return null;
  adminDb = getFirestore(app);
  // O SDK Admin do Firestore REJEITA campos com valor `undefined`. Vários
  // documentos do hub têm campos opcionais (assetId, roomId, statusText,
  // url...). Sem esta opção, uma mensagem sem arquivo (assetId undefined)
  // falhava com 500 e NADA era gravado — nem mensagem, nem tarefa, nem
  // aprovação. `settings` só pode ser chamado antes do primeiro uso, por
  // isso a instância fica em cache aqui.
  try {
    adminDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Já configurado (hot reload do dev): mantém a instância existente.
  }
  return adminDb;
}

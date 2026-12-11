// POST /api/auth/diag — TEMPORÁRIO: recebe o diagnóstico do login
// (sem nenhum segredo: só estados e códigos de erro), registra no log do
// servidor e guarda a última tentativa em meta/loginDiag no Firestore.
// Serve para ler o erro do login mesmo quando ele some da tela rápido
// demais e sem precisar dos logs da Vercel.
// Remover junto com o diagnóstico da LoginScreen quando o login estiver
// resolvido.

import { getAdminDb } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  console.warn("[auth/diag]", JSON.stringify(body));

  if (body) {
    // Só chaves e valores de texto, curtos: o diagnóstico nunca deve
    // carregar tokens nem virar um documento gigante.
    const safe: Record<string, string> = {};
    for (const [key, value] of Object.entries(body)) {
      if (Object.keys(safe).length >= 20) break;
      if (typeof value === "string") {
        safe[key.slice(0, 40)] = value.slice(0, 300);
      }
    }
    const db = getAdminDb();
    if (db) {
      try {
        await db
          .collection("meta")
          .doc("loginDiag")
          .set({ ...safe, serverAt: new Date().toISOString() });
      } catch {
        // Diagnóstico não pode quebrar o login.
      }
    }
  }

  return new Response(null, { status: 204 });
}

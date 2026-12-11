// POST /api/auth/diag — TEMPORÁRIO: recebe o diagnóstico do login
// (sem nenhum segredo: só estados e códigos de erro) e registra no
// log do servidor. Serve para ler o erro do login mesmo quando ele
// some da tela rápido demais para copiar ou tirar print.
// Remover junto com o diagnóstico da LoginScreen quando o login
// estiver resolvido.

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  console.warn("[auth/diag]", JSON.stringify(body));
  return new Response(null, { status: 204 });
}

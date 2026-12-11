// GET /api/mcp/connector — devolve o endereço do conector MCP já com a
// chave (HUB_MCP_TOKEN) para o dono copiar e entregar a um Muse.
//
// Só o dono chama (cookie de sessão). A chave é um segredo do hub, por
// isso a resposta nunca é cacheada e o valor não aparece em logs.

import { authErrorResponse, requireOwner } from "@/lib/auth";

export async function GET(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);

  const token = process.env.HUB_MCP_TOKEN;
  if (!token) {
    return Response.json(
      {
        error:
          "HUB_MCP_TOKEN não está definida na Vercel. Defina a variável de ambiente para gerar o conector.",
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  const origin = new URL(req.url).origin;
  return Response.json(
    { url: `${origin}/api/mcp?token=${encodeURIComponent(token)}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}

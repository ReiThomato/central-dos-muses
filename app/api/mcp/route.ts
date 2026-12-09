// Endpoint MCP — Streamable HTTP (POST /api/mcp).
// Sem estado: cada requisição é independente. GET devolve a saúde do servidor.
// O POST exige a chave secreta do MCP (HUB_MCP_TOKEN) quando ela está
// definida — sem ela, ninguém de fora chama as ferramentas do hub.
// A chave nunca aparece no código: ela vem da variável de ambiente.

import { timingSafeEqual } from "node:crypto";
import { handleMcp, mcpHealth } from "@/lib/mcp";

/** Comparação segura (tempo constante) entre dois textos. */
function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Autorização do MCP: aceita a chave como `Authorization: Bearer <chave>`,
 * header `x-hub-token` ou query `?token=<chave>`.
 * Se HUB_MCP_TOKEN não estiver definida, permite (fallback de dev).
 */
function isAuthorizedMcp(req: Request): boolean {
  const expected = process.env.HUB_MCP_TOKEN;
  if (!expected) return true;
  const url = new URL(req.url);
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(authHeader.trim())?.[1] ?? null;
  const candidates: (string | null)[] = [
    bearer,
    req.headers.get("x-hub-token"),
    url.searchParams.get("token"),
  ];
  return candidates.some(
    (c) => c !== null && c.length > 0 && safeEqual(c, expected),
  );
}

export async function POST(req: Request) {
  if (!isAuthorizedMcp(req)) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message:
            "Não autorizado: informe a chave do MCP (HUB_MCP_TOKEN) como Bearer, header x-hub-token ou ?token=.",
        },
      },
      { status: 401 },
    );
  }
  const body = await req.json().catch(() => null);
  const { status, json } = await handleMcp(body);
  return Response.json(json, { status });
}

export async function GET() {
  return Response.json(mcpHealth());
}

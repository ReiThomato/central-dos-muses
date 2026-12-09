// Endpoint MCP — Streamable HTTP (POST /api/mcp).
// Sem estado: cada requisição é independente. GET devolve a saúde do servidor.

import { handleMcp, mcpHealth } from "@/lib/mcp";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { status, json } = await handleMcp(body);
  return Response.json(json, { status });
}

export async function GET() {
  return Response.json(mcpHealth());
}

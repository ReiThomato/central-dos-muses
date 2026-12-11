// /api/approvals — pedidos de permissão dos Muses.
// GET lista (opcionalmente por status/museId). PATCH é a decisão do Hyago:
// { id, status: "aprovado" | "recusado", note? }.
// Em modo demonstração a decisão é devolvida sem persistir, como as demais
// rotas; com o Firebase, grava em `approvals`.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { listApprovalsLive, updateApprovalLive } from "@/lib/data";
import type { ApprovalStatus } from "@/lib/types";

type Body = Record<string, unknown> | null;

async function readBody(req: Request): Promise<Body> {
  return (await req.json().catch(() => null)) as Body;
}

export async function GET(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const url = new URL(req.url);
  const statusRaw = url.searchParams.get("status");
  const status: ApprovalStatus | undefined =
    statusRaw === "pendente" ||
    statusRaw === "aprovado" ||
    statusRaw === "recusado"
      ? statusRaw
      : undefined;
  const approvals = await listApprovalsLive({
    museId: url.searchParams.get("museId") ?? undefined,
    status,
  });
  return Response.json({ approvals });
}

export async function PATCH(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  if (body.status !== "aprovado" && body.status !== "recusado") {
    return Response.json(
      { error: "status deve ser aprovado ou recusado" },
      { status: 400 },
    );
  }
  const updated = await updateApprovalLive(body.id, {
    status: body.status,
    decisionNote:
      typeof body.note === "string" && body.note.trim()
        ? body.note.trim()
        : undefined,
    decidedBy: "hyago",
  });
  if (!updated) {
    return Response.json(
      { error: "Pedido não encontrado" },
      { status: 404 },
    );
  }
  return Response.json(updated);
}

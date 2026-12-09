// POST /api/tasks — cria uma tarefa (usado pela caixa de entrada,
// que divide um pedido do Hyago em tarefas por função).

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { insertTaskLive } from "@/lib/data";

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body.title !== "string" || !body.title.trim()) {
    return Response.json({ error: "title é obrigatório" }, { status: 400 });
  }
  if (typeof body.roomId !== "string" || typeof body.assignedTo !== "string") {
    return Response.json(
      { error: "roomId e assignedTo são obrigatórios" },
      { status: 400 },
    );
  }
  const created = await insertTaskLive({
    title: body.title.trim(),
    roomId: body.roomId,
    assignedTo: body.assignedTo,
    status: "a_fazer",
    assetId: typeof body.assetId === "string" ? body.assetId : undefined,
  });
  return Response.json(created, { status: 201 });
}

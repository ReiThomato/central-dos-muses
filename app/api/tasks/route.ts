// POST /api/tasks — cria uma tarefa (usado pela caixa de entrada,
// que divide um pedido do Hyago em tarefas por função).

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { insertTaskLive } from "@/lib/data";
import type { TaskStatus } from "@/lib/types";

const TASK_STATUSES: TaskStatus[] = [
  "a_fazer",
  "fazendo",
  "aguardando_aprovacao",
  "concluida",
  "postada",
];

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
  const status =
    typeof body.status === "string" &&
    TASK_STATUSES.includes(body.status as TaskStatus)
      ? (body.status as TaskStatus)
      : "a_fazer";
  const created = await insertTaskLive({
    id: typeof body.id === "string" ? body.id : undefined,
    title: body.title.trim(),
    roomId: body.roomId,
    assignedTo: body.assignedTo,
    status,
    assetId: typeof body.assetId === "string" ? body.assetId : undefined,
    createdAt:
      typeof body.createdAt === "string" ? body.createdAt : undefined,
  });
  return Response.json(created, { status: 201 });
}

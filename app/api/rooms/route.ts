// POST /api/rooms — cria uma sala (projeto ou DM com um Muse).
// PATCH /api/rooms — atualiza uma sala (ex.: memberIds nas permissões).

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { insertRoomLive, updateRoomLive } from "@/lib/data";
import type { Room } from "@/lib/types";

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) {
    return Response.json({ error: "name é obrigatório" }, { status: 400 });
  }
  const memberIds = Array.isArray(body.memberIds)
    ? body.memberIds.filter((m): m is string => typeof m === "string")
    : [];
  const type =
    body.type === "dm" ? "dm" : body.type === "projeto" ? "projeto" : "geral";
  const created = await insertRoomLive({
    id: typeof body.id === "string" ? body.id : undefined,
    name: body.name.trim(),
    type,
    memberIds,
    createdAt:
      typeof body.createdAt === "string" ? body.createdAt : undefined,
  });
  return Response.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  const patch: Partial<Omit<Room, "id" | "createdAt">> = {};
  if (typeof body.name === "string" && body.name.trim()) {
    patch.name = body.name.trim();
  }
  if (Array.isArray(body.memberIds)) {
    patch.memberIds = body.memberIds.filter(
      (m): m is string => typeof m === "string",
    );
  }
  if (Object.keys(patch).length === 0) {
    return Response.json({ error: "nada para atualizar" }, { status: 400 });
  }
  const updated = await updateRoomLive(body.id, patch);
  if (!updated) {
    return Response.json({ error: "Sala não encontrada" }, { status: 404 });
  }
  return Response.json(updated);
}

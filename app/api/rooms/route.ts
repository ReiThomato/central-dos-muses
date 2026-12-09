// POST /api/rooms — cria uma sala (projeto ou DM com um Muse).

import { insertRoomLive } from "@/lib/data";

export async function POST(req: Request) {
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
    name: body.name.trim(),
    type,
    memberIds,
  });
  return Response.json(created, { status: 201 });
}

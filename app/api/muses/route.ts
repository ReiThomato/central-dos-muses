// /api/muses — gerenciar os Muses do hub.
// POST cria, PATCH atualiza, DELETE remove (e tira o Muse das salas).
// Em modo demonstração devolve o objeto sem persistir;
// com o Firebase configurado, grava no Firestore.

import {
  deleteMuseLive,
  insertMuseLive,
  updateMuseLive,
} from "@/lib/data";
import type { Muse, MuseStatus } from "@/lib/types";

const MUSE_COLORS: Muse["color"][] = ["rosa", "azul", "cinza"];
const MUSE_STATUSES: MuseStatus[] = ["trabalhando", "processando", "dormindo"];

type Body = Record<string, unknown> | null;

async function readBody(req: Request): Promise<Body> {
  return (await req.json().catch(() => null)) as Body;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

function asColor(value: unknown): Muse["color"] {
  return typeof value === "string" &&
    (MUSE_COLORS as string[]).includes(value)
    ? (value as Muse["color"])
    : "cinza";
}

function asStatus(value: unknown): MuseStatus {
  return typeof value === "string" &&
    (MUSE_STATUSES as string[]).includes(value)
    ? (value as MuseStatus)
    : "dormindo";
}

export async function POST(req: Request) {
  const body = await readBody(req);
  if (!body || typeof body.name !== "string" || !body.name.trim()) {
    return Response.json({ error: "name é obrigatório" }, { status: 400 });
  }
  const created = await insertMuseLive({
    name: body.name.trim(),
    role: typeof body.role === "string" ? body.role.trim() : "",
    color: asColor(body.color),
    status: asStatus(body.status),
    tools: asStringArray(body.tools).map((t) => t.trim()).filter(Boolean),
    description:
      typeof body.description === "string" ? body.description.trim() : "",
  });
  return Response.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  const patch: Partial<Omit<Muse, "id">> = {};
  if (typeof body.name === "string" && body.name.trim()) {
    patch.name = body.name.trim();
  }
  if (typeof body.role === "string") patch.role = body.role.trim();
  if (typeof body.description === "string") {
    patch.description = body.description.trim();
  }
  if (body.color !== undefined) patch.color = asColor(body.color);
  if (body.status !== undefined) patch.status = asStatus(body.status);
  if (body.tools !== undefined) {
    patch.tools = asStringArray(body.tools).map((t) => t.trim()).filter(Boolean);
  }
  if (body.isExample !== undefined) {
    patch.isExample = body.isExample === true;
  }
  const updated = await updateMuseLive(body.id, patch);
  if (!updated) {
    return Response.json({ error: "Muse não encontrado" }, { status: 404 });
  }
  return Response.json(updated);
}

export async function DELETE(req: Request) {
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  await deleteMuseLive(body.id);
  return Response.json({ ok: true });
}

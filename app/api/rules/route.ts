// /api/rules — gerenciar as regras do hub.
// POST cria, PATCH atualiza (texto e/ou tipo), DELETE remove.
// Em modo demonstração devolve o objeto sem persistir;
// com o Firebase configurado, grava no Firestore.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import {
  deleteRuleLive,
  insertRuleLive,
  updateRuleLive,
} from "@/lib/data";
import type { Rule } from "@/lib/types";

type Body = Record<string, unknown> | null;

async function readBody(req: Request): Promise<Body> {
  return (await req.json().catch(() => null)) as Body;
}

function asKind(value: unknown): Rule["kind"] {
  return value === "nao_pode" ? "nao_pode" : "pode";
}

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.text !== "string" || !body.text.trim()) {
    return Response.json({ error: "text é obrigatório" }, { status: 400 });
  }
  const created = await insertRuleLive({
    id: typeof body.id === "string" ? body.id : undefined,
    kind: asKind(body.kind),
    text: body.text.trim(),
  });
  return Response.json(created, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  const patch: Partial<Omit<Rule, "id">> = {};
  if (typeof body.text === "string" && body.text.trim()) {
    patch.text = body.text.trim();
  }
  if (body.kind !== undefined) patch.kind = asKind(body.kind);
  if (Object.keys(patch).length === 0) {
    return Response.json(
      { error: "nada para atualizar" },
      { status: 400 },
    );
  }
  const updated = await updateRuleLive(body.id, patch);
  if (!updated) {
    return Response.json({ error: "Regra não encontrada" }, { status: 404 });
  }
  return Response.json(updated);
}

export async function DELETE(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  await deleteRuleLive(body.id);
  return Response.json({ ok: true });
}

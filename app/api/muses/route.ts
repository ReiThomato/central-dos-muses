// /api/muses — o que o HYAGO pode fazer com um Muse.
// O Hyago NÃO cria nem edita o perfil de um Muse: o Muse se registra
// sozinho pelo MCP (`register_muse`) e é dono do próprio perfil
// (nome, função, descrição, ferramentas, cor e status).
// Aqui o Hyago só:
//   PATCH { id, approved: true } — aprova um pedido de conexão pendente
//   DELETE { id } — remove/revoga um Muse (e tira ele das salas)
// POST não existe mais: criar Muse à mão era cosmético — sem conexão
// real pelo MCP, o perfil nunca teria status de verdade.
// Em modo demonstração devolve o objeto sem persistir (serverless: cada
// requisição é independente); com o Firebase configurado, grava no
// Firestore.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import {
  deleteMuseLive,
  ensureMuseInGeneral,
  updateMuseLive,
} from "@/lib/data";

type Body = Record<string, unknown> | null;

async function readBody(req: Request): Promise<Body> {
  return (await req.json().catch(() => null)) as Body;
}

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  return Response.json(
    {
      error:
        "Muses não são criados manualmente. O Muse se registra sozinho pelo MCP em /api/mcp (ferramenta register_muse) e aguarda aprovação do Hyago.",
    },
    { status: 410 },
  );
}

export async function PATCH(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  // Só aprovar. O resto do perfil (nome, função, ferramentas, cor,
  // status) é do Muse e só muda por ele, via `register_muse` e
  // `update_status` do MCP. Recusar = remover (DELETE).
  if (body.approved !== true) {
    return Response.json(
      {
        error:
          "PATCH só aprova um Muse (approved: true). Para recusar, remova com DELETE. O perfil do Muse só muda por ele, via MCP.",
      },
      { status: 400 },
    );
  }
  const updated = await updateMuseLive(body.id, { approved: true });
  if (!updated) {
    return Response.json({ error: "Muse não encontrado" }, { status: 404 });
  }
  // Aprovado = entra na sala Geral automaticamente (a sala comum); as
  // demais salas continuam sendo escolhidas no painel de permissões.
  await ensureMuseInGeneral(updated.id);
  return Response.json(updated);
}

export async function DELETE(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = await readBody(req);
  if (!body || typeof body.id !== "string" || !body.id.trim()) {
    return Response.json({ error: "id é obrigatório" }, { status: 400 });
  }
  await deleteMuseLive(body.id);
  return Response.json({ ok: true });
}

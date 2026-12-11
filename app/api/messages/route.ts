// POST /api/messages — envia uma mensagem numa sala.
// Em modo demonstração devolve a mensagem criada sem persistir;
// com o Firebase configurado, grava no Firestore.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { insertMessageLive } from "@/lib/data";
import type { ChatMessage } from "@/lib/types";

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body.content !== "string" || !body.content.trim()) {
    return Response.json({ error: "content é obrigatório" }, { status: 400 });
  }
  if (typeof body.roomId !== "string" || typeof body.authorId !== "string") {
    return Response.json(
      { error: "roomId e authorId são obrigatórios" },
      { status: 400 },
    );
  }
  const mentions = Array.isArray(body.mentions)
    ? body.mentions.filter((m): m is string => typeof m === "string")
    : [];
  const visibleTo: ChatMessage["visibleTo"] = Array.isArray(body.visibleTo)
    ? body.visibleTo.filter((m): m is string => typeof m === "string")
    : "all";
  const authorType =
    body.authorId === "hyago"
      ? "hyago"
      : body.authorId === "sistema"
        ? "sistema"
        : "muse";
  try {
    const created = await insertMessageLive({
      id: typeof body.id === "string" ? body.id : undefined,
      roomId: body.roomId,
      authorType,
      authorId: body.authorId,
      authorName:
        typeof body.authorName === "string" ? body.authorName : body.authorId,
      content: body.content,
      mentions,
      visibleTo,
      assetId: typeof body.assetId === "string" ? body.assetId : undefined,
    });
    return Response.json(created, { status: 201 });
  } catch (err) {
    // Sem isto, a falha virava um 500 sem corpo: o navegador mostrava a
    // mensagem por um instante e ela sumia no próximo snapshot.
    console.error(
      "[api/messages] falha ao salvar:",
      err instanceof Error ? err.message : String(err),
    );
    return Response.json(
      { error: "Não consegui salvar a mensagem no hub." },
      { status: 500 },
    );
  }
}

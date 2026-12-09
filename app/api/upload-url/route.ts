// POST /api/upload-url — gera URL pré-assinada de upload direto no R2.
// O arquivo nunca passa por aqui: o navegador envia direto para o R2.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { requestUploadUrl } from "@/lib/storage";

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (
    !body ||
    typeof body.fileName !== "string" ||
    typeof body.contentType !== "string"
  ) {
    return Response.json(
      { error: "fileName e contentType são obrigatórios" },
      { status: 400 },
    );
  }
  try {
    const result = await requestUploadUrl(
      body.fileName,
      body.contentType,
      typeof body.sizeBytes === "number" ? body.sizeBytes : undefined,
    );
    return Response.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Erro ao gerar URL";
    return Response.json({ error: message }, { status: 400 });
  }
}

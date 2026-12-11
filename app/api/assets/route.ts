// /api/assets — biblioteca de mídia do hub.
// POST registra um arquivo depois do upload direto no R2 (o arquivo nunca
// passa pelo servidor). GET lista a biblioteca, opcionalmente por autor.
// Só o dono logado usa esta rota; os Muses registram pelo MCP.

import { authErrorResponse, requireOwner } from "@/lib/auth";
import { insertAssetLive, listAssetsLive } from "@/lib/data";
import type { Asset, AssetDerivative } from "@/lib/types";

type Body = Record<string, unknown> | null;

function asAssetType(value: unknown): Asset["type"] {
  return value === "video" ||
    value === "imagem" ||
    value === "audio" ||
    value === "documento"
    ? value
    : "documento";
}

function asDerivatives(value: unknown): AssetDerivative[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (d): d is Record<string, unknown> =>
        typeof d === "object" && d !== null,
    )
    .map((d) => ({
      label: typeof d.label === "string" ? d.label : "",
      detail: typeof d.detail === "string" ? d.detail : "",
    }))
    .filter((d) => d.label || d.detail);
}

export async function GET(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const url = new URL(req.url);
  const createdBy = url.searchParams.get("createdBy") ?? undefined;
  const assets = await listAssetsLive({ createdBy });
  return Response.json({ assets });
}

export async function POST(req: Request) {
  const auth = await requireOwner(req);
  if (!auth.ok) return authErrorResponse(auth.status);
  const body = (await req.json().catch(() => null)) as Body;
  if (
    !body ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.storageKey !== "string" ||
    !body.storageKey.trim() ||
    typeof body.createdBy !== "string" ||
    !body.createdBy.trim()
  ) {
    return Response.json(
      { error: "name, storageKey e createdBy são obrigatórios" },
      { status: 400 },
    );
  }
  const asset = await insertAssetLive({
    id: typeof body.id === "string" ? body.id : undefined,
    name: body.name.trim(),
    type: asAssetType(body.type),
    storageKey: body.storageKey.trim(),
    url: typeof body.url === "string" ? body.url : undefined,
    createdBy: body.createdBy.trim(),
    createdByName:
      typeof body.createdByName === "string"
        ? body.createdByName
        : body.createdBy,
    postedTo: Array.isArray(body.postedTo)
      ? body.postedTo.filter((p): p is string => typeof p === "string")
      : [],
    derivatives: asDerivatives(body.derivatives),
    createdAt:
      typeof body.createdAt === "string" ? body.createdAt : undefined,
  });
  return Response.json(asset, { status: 201 });
}

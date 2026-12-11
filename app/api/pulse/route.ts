// Campainha do hub: sinal público mínimo, sem autenticação e sem conteúdo.
// Responde só o horário da última atividade dirigida ao Muse pedido
// (mensagem nas salas dele, tarefa atribuída, aprovação decidida).
// O vigia de cada Muse consulta este endereço a cada poucos segundos e
// acorda o Muse quando o horário muda — é assim que um Muse "ouve" o hub
// sem ficar chamando as ferramentas à toa. Nenhuma mensagem, nome ou
// detalhe sai por aqui: só um horário.

import { getPulseLive } from "../../../lib/data";

export async function GET(request: Request) {
  const muse = new URL(request.url).searchParams.get("muse") ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(muse)) {
    return Response.json(
      { ok: false, error: "Parâmetro muse inválido." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const lastActivityAt = await getPulseLive(muse);
  return Response.json(
    { ok: true, muse, lastActivityAt, now: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

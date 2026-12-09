// Status exibido de um Muse — DERIVADO, nunca gravado à mão.
// O Muse é dono do próprio status: ele informa `status` e `statusText`
// com a ferramenta `update_status` do MCP, e cada chamada atualiza o
// `lastSeenAt` (o sinal de vida). Aqui só lemos:
//   - nunca deu sinal (sem `lastSeenAt`) → "Aguardando conexão"
//   - sem sinal há mais de 5 minutos → "Dormindo" (offline)
//   - sinal recente → o último status informado pelo próprio Muse
// O Hyago nunca muda o status de um Muse no painel — só aprova ou remove.
//
// Este arquivo não importa nada de servidor ("server-only"): pode ser
// usado tanto na UI quanto nas rotas de API e no MCP.

import type { Muse, MuseStatus } from "./types";

/** Sem sinal por mais que isso, o Muse aparece como Dormindo. */
export const HEARTBEAT_STALE_MS = 5 * 60 * 1000;

const STATUS_LABEL: Record<MuseStatus, string> = {
  trabalhando: "Trabalhando",
  processando: "Processando",
  dormindo: "Dormindo",
};

export function statusLabelFor(status: MuseStatus): string {
  return STATUS_LABEL[status];
}

export interface DisplayStatus {
  status: MuseStatus;
  statusLabel: string;
  /** true quando o Muse deu sinal nos últimos 5 minutos. */
  online: boolean;
}

export function displayStatus(muse: Muse, now: number = Date.now()): DisplayStatus {
  const lastSeen = muse.lastSeenAt ? Date.parse(muse.lastSeenAt) : Number.NaN;
  if (!muse.lastSeenAt || Number.isNaN(lastSeen)) {
    return { status: "dormindo", statusLabel: "Aguardando conexão", online: false };
  }
  if (now - lastSeen > HEARTBEAT_STALE_MS) {
    return { status: "dormindo", statusLabel: "Dormindo", online: false };
  }
  return {
    status: muse.status,
    statusLabel: muse.statusLabel || STATUS_LABEL[muse.status],
    online: true,
  };
}

export function isOnline(muse: Muse, now: number = Date.now()): boolean {
  return displayStatus(muse, now).online;
}

/** "agora mesmo", "há 2 min", "há 3 h", "há 2 d" ou "nunca". */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "nunca";
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "nunca";
  const diff = now - parsed;
  if (diff < 45 * 1000) return "agora mesmo";
  if (diff < 60 * 60 * 1000) {
    const min = Math.floor(diff / 60000);
    return `há ${min} min`;
  }
  if (diff < 24 * 60 * 60 * 1000) {
    const h = Math.floor(diff / 3600000);
    return `há ${h} h`;
  }
  const d = Math.floor(diff / 86400000);
  return `há ${d} d`;
}

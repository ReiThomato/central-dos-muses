// Painel de aprovações do hub.
// O Muse pede permissão ANTES de qualquer ação pública (postar, publicar,
// apagar, gastar). O pedido cai aqui; o Hyago aprova ou recusa, com um
// recado opcional. O Muse lê a decisão pelo MCP (get_approval).

"use client";

import { useState } from "react";
import type { Approval, Muse, Room } from "@/lib/types";
import { timeAgo } from "@/lib/muse-status";
import Avatar from "./Avatar";

interface ApprovalsPanelProps {
  open: boolean;
  approvals: Approval[];
  muses: Muse[];
  rooms: Room[];
  onClose: () => void;
  onDecide: (
    id: string,
    status: "aprovado" | "recusado",
    note?: string,
  ) => void;
}

const KIND_LABEL: Record<Approval["kind"], string> = {
  acao: "Ação",
  post: "Publicação",
  arquivo: "Arquivo",
};

const STATUS_BADGE: Record<Approval["status"], string> = {
  pendente: "bg-amber-100 text-amber-800",
  aprovado: "bg-green-100 text-green-800",
  recusado: "bg-red-100 text-red-700",
};

export default function ApprovalsPanel({
  open,
  approvals,
  muses,
  rooms,
  onClose,
  onDecide,
}: ApprovalsPanelProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});

  if (!open) return null;

  const pending = approvals
    .filter((a) => a.status === "pendente")
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const decided = approvals
    .filter((a) => a.status !== "pendente")
    .sort((a, b) =>
      (b.decidedAt ?? b.requestedAt).localeCompare(
        a.decidedAt ?? a.requestedAt,
      ),
    );

  function museName(id: string): string {
    return muses.find((m) => m.id === id)?.name ?? id;
  }

  function museColor(id: string): Muse["color"] {
    return muses.find((m) => m.id === id)?.color ?? "cinza";
  }

  function roomName(id?: string): string | null {
    if (!id) return null;
    return rooms.find((r) => r.id === id)?.name ?? id;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold leading-tight">Aprovações</h2>
            <p className="text-xs text-gray-500">
              O que os Muses querem fazer. Nada público acontece sem o seu
              sim.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
            aria-label="Fechar aprovações"
          >
            ×
          </button>
        </div>

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-amber-700">
          Aguardando você ({pending.length})
        </h3>
        {pending.length === 0 ? (
          <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            Nenhum pedido pendente. Quando um Muse quiser postar ou publicar
            algo, o pedido aparece aqui.
          </p>
        ) : (
          <ul className="space-y-2">
            {pending.map((approval) => (
              <li
                key={approval.id}
                className="rounded-md border border-amber-200 bg-amber-50/40 p-3"
              >
                <div className="flex items-center gap-2">
                  <Avatar
                    name={museName(approval.museId)}
                    color={museColor(approval.museId)}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {museName(approval.museId)} · {approval.action}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {KIND_LABEL[approval.kind]}
                      {roomName(approval.roomId)
                        ? ` · sala ${roomName(approval.roomId)}`
                        : ""}{" "}
                      · pedido {timeAgo(approval.requestedAt)}
                    </p>
                  </div>
                </div>
                {approval.details && (
                  <p className="mt-2 whitespace-pre-wrap rounded bg-white/70 px-2 py-1 text-xs text-gray-700">
                    {approval.details}
                  </p>
                )}
                <input
                  value={notes[approval.id] ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({
                      ...prev,
                      [approval.id]: e.target.value,
                    }))
                  }
                  placeholder="Recado para o Muse (opcional)"
                  className="mt-2 w-full rounded-md border border-gray-300 px-2 py-1 text-xs outline-none focus:border-gray-500"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() =>
                      onDecide(
                        approval.id,
                        "aprovado",
                        notes[approval.id]?.trim() || undefined,
                      )
                    }
                    className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                  >
                    Aprovar
                  </button>
                  <button
                    onClick={() =>
                      onDecide(
                        approval.id,
                        "recusado",
                        notes[approval.id]?.trim() || undefined,
                      )
                    }
                    className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <h3 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Decididos
        </h3>
        {decided.length === 0 ? (
          <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            Nenhuma decisão ainda.
          </p>
        ) : (
          <ul className="space-y-2">
            {decided.slice(0, 30).map((approval) => (
              <li
                key={approval.id}
                className="rounded-md border border-gray-200 px-3 py-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm">
                      <span className="font-medium">
                        {museName(approval.museId)}
                      </span>{" "}
                      · {approval.action}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {KIND_LABEL[approval.kind]}
                      {roomName(approval.roomId)
                        ? ` · sala ${roomName(approval.roomId)}`
                        : ""}{" "}
                      · decidido {timeAgo(approval.decidedAt)}
                    </p>
                    {approval.decisionNote && (
                      <p className="mt-1 text-xs text-gray-600">
                        Seu recado: {approval.decisionNote}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[approval.status]}`}
                  >
                    {approval.status === "aprovado" ? "Aprovado" : "Recusado"}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 text-[11px] text-gray-400">
          As decisões ficam registradas. O Muse consulta pelo MCP
          (`get_approval`) e guarda o recado na memória dele.
        </p>
      </div>
    </div>
  );
}

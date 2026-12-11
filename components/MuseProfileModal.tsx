// Perfil de um Muse: quem ele é, as ferramentas que consegue usar,
// o que já fez, e o botão para conversar individualmente (sala DM).
// O status exibido é derivado do último sinal do Muse; o perfil é dele
// — o Hyago nunca edita nada aqui, só aprova ou remove no gerenciar.

"use client";

import type { Approval, ChatMessage, Muse, Room, Task } from "@/lib/types";
import { timeAgo } from "@/lib/muse-status";
import Avatar from "./Avatar";
import { STATUS_DOT } from "./Sidebar";

interface MuseProfileModalProps {
  muse: Muse;
  tasks: Task[];
  messages: ChatMessage[];
  approvals: Approval[];
  rooms: Room[];
  onClose: () => void;
  onStartDM: (muse: Muse) => void;
  onOpenAccount: (muse: Muse) => void;
  onDecideApproval: (
    id: string,
    status: "aprovado" | "recusado",
    note?: string,
  ) => void;
}

const TASK_STATUS_LABEL: Record<string, string> = {
  a_fazer: "A fazer",
  fazendo: "Fazendo",
  aguardando_aprovacao: "Aguardando aprovação",
  concluida: "Concluída",
  postada: "Postada",
};

export default function MuseProfileModal({
  muse,
  tasks,
  messages,
  approvals,
  rooms,
  onClose,
  onStartDM,
  onOpenAccount,
  onDecideApproval,
}: MuseProfileModalProps) {
  const myTasks = tasks.filter((t) => t.assignedTo === muse.id);
  const myMessages = messages.filter((m) => m.authorId === muse.id);
  const myApprovals = approvals
    .filter((a) => a.museId === muse.id)
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

  // Caixa de entrada: DMs das salas do Muse e mensagens privadas/menções
  // dirigidas a ele. É o que a "conta" do Muse recebe.
  const inbox = messages
    .filter((m) => m.authorId !== muse.id)
    .filter((m) => {
      const room = rooms.find((r) => r.id === m.roomId);
      const isDm = room?.type === "dm";
      if (m.visibleTo === "all") {
        return isDm || m.mentions.includes(muse.id);
      }
      return m.visibleTo.includes(muse.id);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  function roomName(id: string): string {
    return rooms.find((r) => r.id === id)?.name ?? id;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <Avatar name={muse.name} color={muse.color} size="lg" />
            <div>
              <h2 className="text-lg font-bold leading-tight">{muse.name}</h2>
              <p className="text-sm text-gray-500">{muse.role}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${STATUS_DOT[muse.status]}`}
                />
                {muse.statusLabel}
                {muse.statusText ? ` — ${muse.statusText}` : ""}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-400">
                Último sinal:{" "}
                {muse.lastSeenAt
                  ? timeAgo(muse.lastSeenAt)
                  : "nunca — aguardando o Muse se conectar"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
            aria-label="Fechar perfil"
          >
            ×
          </button>
        </div>

        <p className="mt-3 text-sm text-gray-700">{muse.description}</p>

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Ferramentas que consegue usar
        </h3>
        <ul className="flex flex-wrap gap-1">
          {muse.tools.map((tool) => (
            <li
              key={tool}
              className="rounded-full bg-gray-100 px-2 py-1 text-xs"
            >
              {tool}
            </li>
          ))}
        </ul>

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
          O que já fez
        </h3>
        {myTasks.length === 0 && myMessages.length === 0 ? (
          <p className="text-sm text-gray-400">
            Nada registrado ainda neste hub.
          </p>
        ) : (
          <ul className="space-y-1">
            {myTasks.map((task) => (
              <li key={task.id} className="rounded-md bg-gray-50 px-2 py-1.5 text-sm">
                {task.title}{" "}
                <span className="text-xs text-gray-500">
                  · {TASK_STATUS_LABEL[task.status]}
                </span>
              </li>
            ))}
            <li className="px-2 pt-1 text-xs text-gray-500">
              {myMessages.length} mensagem(ns) enviada(s) no hub.
            </li>
          </ul>
        )}

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Caixa de entrada
        </h3>
        {inbox.length === 0 ? (
          <p className="text-sm text-gray-400">
            Nada novo: sem DMs nem menções para {muse.name}.
          </p>
        ) : (
          <ul className="space-y-1">
            {inbox.map((msg) => (
              <li
                key={msg.id}
                className="rounded-md bg-gray-50 px-2 py-1.5 text-xs"
              >
                <span className="font-medium">
                  {msg.authorName} · {roomName(msg.roomId)}
                </span>
                <span className="mt-0.5 block line-clamp-2 text-gray-600">
                  {msg.content}
                </span>
              </li>
            ))}
          </ul>
        )}

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Pedidos de permissão
        </h3>
        {myApprovals.length === 0 ? (
          <p className="text-sm text-gray-400">
            Nenhum pedido de {muse.name} ainda.
          </p>
        ) : (
          <ul className="space-y-1">
            {myApprovals.slice(0, 6).map((approval) => (
              <li
                key={approval.id}
                className="rounded-md border border-gray-200 px-2 py-1.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{approval.action}</span>
                    <span className="text-gray-500">
                      {approval.status === "pendente"
                        ? "Pendente"
                        : approval.status === "aprovado"
                          ? "Aprovado"
                          : "Recusado"}{" "}
                      · {timeAgo(approval.requestedAt)}
                    </span>
                  </span>
                  {approval.status === "pendente" && (
                    <span className="flex shrink-0 gap-1">
                      <button
                        onClick={() =>
                          onDecideApproval(approval.id, "aprovado")
                        }
                        className="rounded bg-green-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-green-700"
                      >
                        Aprovar
                      </button>
                      <button
                        onClick={() =>
                          onDecideApproval(approval.id, "recusado")
                        }
                        className="rounded border border-red-200 px-2 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50"
                      >
                        Recusar
                      </button>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            onClick={() => onStartDM(muse)}
            className="flex-1 rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white"
          >
            Conversar com {muse.name}
          </button>
          <button
            onClick={() => onOpenAccount(muse)}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-100"
          >
            Abrir conta
          </button>
          <button
            onClick={onClose}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

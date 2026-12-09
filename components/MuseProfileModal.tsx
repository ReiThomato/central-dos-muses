// Perfil de um Muse: quem ele é, as ferramentas que consegue usar,
// o que já fez, e o botão para conversar individualmente (sala DM).
// O status exibido é derivado do último sinal do Muse; o perfil é dele
// — o Hyago nunca edita nada aqui, só aprova ou remove no gerenciar.

"use client";

import type { ChatMessage, Muse, Task } from "@/lib/types";
import { timeAgo } from "@/lib/muse-status";
import Avatar from "./Avatar";
import { STATUS_DOT } from "./Sidebar";

interface MuseProfileModalProps {
  muse: Muse;
  tasks: Task[];
  messages: ChatMessage[];
  onClose: () => void;
  onStartDM: (muse: Muse) => void;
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
  onClose,
  onStartDM,
}: MuseProfileModalProps) {
  const myTasks = tasks.filter((t) => t.assignedTo === muse.id);
  const myMessages = messages.filter((m) => m.authorId === muse.id);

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

        <div className="mt-5 flex gap-2">
          <button
            onClick={() => onStartDM(muse)}
            className="flex-1 rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white"
          >
            Conversar com {muse.name}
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

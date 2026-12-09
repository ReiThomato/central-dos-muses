// Barra lateral do hub: salas, Muses com status ao vivo, tarefas e atalhos.
// No celular vira um menu deslizante (abre pelo botão no topo do chat).

"use client";

import { useState } from "react";
import type { Muse, Room, Task } from "@/lib/types";
import Avatar from "./Avatar";

export const STATUS_DOT: Record<string, string> = {
  trabalhando: "bg-green-500",
  processando: "bg-yellow-500",
  dormindo: "bg-red-500",
};

const TASK_STATUS_LABEL: Record<string, string> = {
  a_fazer: "A fazer",
  fazendo: "Fazendo",
  aguardando_aprovacao: "Aguardando aprovação",
  concluida: "Concluída",
  postada: "Postada",
};

interface SidebarProps {
  rooms: Room[];
  muses: Muse[];
  tasks: Task[];
  currentRoomId: string;
  view: "chat" | "biblioteca";
  open: boolean;
  onClose: () => void;
  onSelectRoom: (id: string) => void;
  onCreateRoom: (name: string) => void;
  onOpenProfile: (muse: Muse) => void;
  onOpenRules: () => void;
  onChangeView: (view: "chat" | "biblioteca") => void;
}

export default function Sidebar({
  rooms,
  muses,
  tasks,
  currentRoomId,
  view,
  open,
  onClose,
  onSelectRoom,
  onCreateRoom,
  onOpenProfile,
  onOpenRules,
  onChangeView,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  function submitRoom() {
    const name = newName.trim();
    if (!name) return;
    onCreateRoom(name);
    setNewName("");
    setCreating(false);
  }

  return (
    <>
      {open && (
        <button
          aria-label="Fechar menu"
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r border-gray-200 bg-white transition-transform duration-200 md:static md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="border-b border-gray-200 px-4 py-3">
          <p className="text-lg font-bold leading-tight">Hub</p>
          <p className="text-xs text-gray-500">Central dos Muses</p>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          <div className="mb-1 flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Salas
            </h2>
            <button
              onClick={() => setCreating((v) => !v)}
              className="rounded-full border border-gray-300 px-2 text-sm leading-6 hover:bg-gray-100"
              title="Criar sala"
            >
              +
            </button>
          </div>

          {creating && (
            <div className="mb-2 flex gap-1 px-1">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitRoom()}
                placeholder="Nome da sala"
                className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm outline-none focus:border-gray-500"
              />
              <button
                onClick={submitRoom}
                className="rounded-md bg-gray-900 px-2 text-sm text-white"
              >
                Criar
              </button>
            </div>
          )}

          <ul className="space-y-1">
            {rooms.map((room) => (
              <li key={room.id}>
                <button
                  onClick={() => {
                    onSelectRoom(room.id);
                    onClose();
                  }}
                  className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                    view === "chat" && room.id === currentRoomId
                      ? "bg-gray-900 font-medium text-white"
                      : "hover:bg-gray-100"
                  }`}
                >
                  {room.type === "dm" ? `DM · ${room.name}` : room.name}
                </button>
              </li>
            ))}
          </ul>

          <h2 className="mb-1 mt-5 px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Muses
          </h2>
          <ul className="space-y-1">
            {muses.map((muse) => (
              <li key={muse.id}>
                <button
                  onClick={() => onOpenProfile(muse)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-gray-100"
                >
                  <span className="relative">
                    <Avatar name={muse.name} color={muse.color} size="sm" />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${STATUS_DOT[muse.status]}`}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {muse.name}
                    </span>
                    <span className="block text-xs text-gray-500">
                      {muse.statusLabel}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <h2 className="mb-1 mt-5 px-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Tarefas
          </h2>
          {tasks.length === 0 ? (
            <p className="px-2 text-xs text-gray-400">Nenhuma tarefa ainda.</p>
          ) : (
            <ul className="space-y-1">
              {tasks.slice(0, 8).map((task) => {
                const assignee = muses.find((m) => m.id === task.assignedTo);
                return (
                  <li
                    key={task.id}
                    className="rounded-md bg-gray-50 px-2 py-1.5 text-xs"
                  >
                    <span className="block font-medium leading-snug">
                      {task.title}
                    </span>
                    <span className="text-gray-500">
                      {assignee?.name ?? task.assignedTo} ·{" "}
                      {TASK_STATUS_LABEL[task.status]}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="space-y-1 border-t border-gray-200 p-3">
          <button
            onClick={() => {
              onChangeView("biblioteca");
              onClose();
            }}
            className={`w-full rounded-md px-2 py-2 text-left text-sm font-medium ${
              view === "biblioteca" ? "bg-gray-900 text-white" : "hover:bg-gray-100"
            }`}
          >
            Biblioteca de mídia
          </button>
          <button
            onClick={onOpenRules}
            className="w-full rounded-md px-2 py-2 text-left text-sm font-medium hover:bg-gray-100"
          >
            Regras do hub
          </button>
        </div>
      </aside>
    </>
  );
}

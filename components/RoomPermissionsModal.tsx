// Permissões de uma sala: quais Muses são membros e podem entrar
// e ver as mensagens dela. A sala Geral sempre inclui todo mundo;
// nas outras salas o Hyago escolhe quem entra.

"use client";

import { useEffect, useState } from "react";
import type { Muse, Room } from "@/lib/types";
import Avatar from "./Avatar";

interface RoomPermissionsModalProps {
  open: boolean;
  room: Room | null | undefined;
  muses: Muse[];
  onClose: () => void;
  onSave: (roomId: string, memberIds: string[]) => void;
}

export default function RoomPermissionsModal({
  open,
  room,
  muses,
  onClose,
  onSave,
}: RoomPermissionsModalProps) {
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (open && room) setSelected(room.memberIds);
  }, [open, room]);

  if (!open || !room) return null;

  function toggle(museId: string) {
    setSelected((prev) =>
      prev.includes(museId)
        ? prev.filter((id) => id !== museId)
        : [...prev, museId],
    );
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
          <div>
            <h2 className="text-lg font-bold leading-tight">
              Permissões — {room.name}
            </h2>
            <p className="text-xs text-gray-500">
              Quem pode entrar nesta sala e ver as mensagens dela.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <ul className="mt-4 space-y-1">
          {muses.map((muse) => (
            <li key={muse.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-gray-100">
                <input
                  type="checkbox"
                  checked={selected.includes(muse.id)}
                  onChange={() => toggle(muse.id)}
                />
                <Avatar name={muse.name} color={muse.color} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-sm font-medium">
                    {muse.name}
                    {muse.isExample && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Exemplo
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-gray-500">
                    {muse.role}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>

        {selected.length === 0 && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Nenhum Muse selecionado: só o Hyago vai ver esta sala.
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            onClick={() => onSave(room.id, selected)}
            className="flex-1 rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white"
          >
            Salvar permissões
          </button>
          <button
            onClick={onClose}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

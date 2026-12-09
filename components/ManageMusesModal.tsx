// Gerenciar Muses: adicionar, editar e remover Muses do hub.
// Perfis de exemplo (como o Muse de mídia, que ainda não existe de
// verdade) aparecem com o selo "Exemplo" — dá para editar e remover,
// mas nunca somem sozinhos.

"use client";

import { useState } from "react";
import type { Muse, MuseStatus } from "@/lib/types";
import Avatar from "./Avatar";
import { STATUS_DOT } from "./Sidebar";

const COLOR_OPTIONS: { value: Muse["color"]; label: string }[] = [
  { value: "rosa", label: "Rosa" },
  { value: "azul", label: "Azul" },
  { value: "cinza", label: "Cinza" },
];

const STATUS_OPTIONS: { value: MuseStatus; label: string }[] = [
  { value: "trabalhando", label: "Trabalhando" },
  { value: "processando", label: "Processando" },
  { value: "dormindo", label: "Dormindo" },
];

export interface MuseInput {
  name: string;
  role: string;
  description: string;
  tools: string[];
  color: Muse["color"];
  status: MuseStatus;
  /** Só usado na edição: marca/desmarca o perfil como exemplo. */
  isExample?: boolean;
}

interface ManageMusesModalProps {
  open: boolean;
  muses: Muse[];
  onClose: () => void;
  onCreate: (muse: MuseInput) => void;
  onUpdate: (id: string, patch: Partial<Omit<Muse, "id">>) => void;
  onDelete: (id: string) => void;
}

function emptyForm(): MuseInput {
  return {
    name: "",
    role: "",
    description: "",
    tools: [],
    color: "cinza",
    status: "dormindo",
    isExample: false,
  };
}

export default function ManageMusesModal({
  open,
  muses,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: ManageMusesModalProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MuseInput>(emptyForm());
  const [toolsText, setToolsText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!open) return null;

  function startAdd() {
    setEditingId(null);
    setForm(emptyForm());
    setToolsText("");
    setFormOpen(true);
  }

  function startEdit(muse: Muse) {
    setEditingId(muse.id);
    setForm({
      name: muse.name,
      role: muse.role,
      description: muse.description,
      tools: muse.tools,
      color: muse.color,
      status: muse.status,
      isExample: muse.isExample ?? false,
    });
    setToolsText(muse.tools.join("\n"));
    setFormOpen(true);
  }

  function submitForm() {
    const name = form.name.trim();
    if (!name) return;
    const input: MuseInput = {
      ...form,
      name,
      role: form.role.trim(),
      description: form.description.trim(),
      tools: toolsText
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    if (editingId) {
      onUpdate(editingId, input);
    } else {
      onCreate(input);
    }
    setFormOpen(false);
    setEditingId(null);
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
            <h2 className="text-lg font-bold leading-tight">
              Gerenciar Muses
            </h2>
            <p className="text-xs text-gray-500">
              Quem trabalha neste hub — e o que cada um consegue fazer.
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

        <ul className="mt-4 space-y-2">
          {muses.map((muse) => (
            <li
              key={muse.id}
              className="rounded-md border border-gray-200 px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="relative">
                  <Avatar name={muse.name} color={muse.color} size="sm" />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${STATUS_DOT[muse.status]}`}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="text-sm font-medium">{muse.name}</span>
                    {muse.isExample && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        Exemplo
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-gray-500">
                    {muse.role} · {muse.statusLabel}
                  </span>
                </span>
                <button
                  onClick={() => startEdit(muse)}
                  className="rounded-md border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100"
                >
                  Editar
                </button>
                {confirmDeleteId === muse.id ? (
                  <span className="flex gap-1">
                    <button
                      onClick={() => {
                        onDelete(muse.id);
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white"
                    >
                      Remover mesmo
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-md border border-gray-300 px-2 py-1 text-xs"
                    >
                      Não
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteId(muse.id)}
                    className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                  >
                    Remover
                  </button>
                )}
              </div>
              {muse.isExample && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Perfil de exemplo: este Muse ainda não existe de verdade.
                  Quando ele for criado, edite aqui e tire o selo — ou
                  remova e adicione o Muse real.
                </p>
              )}
            </li>
          ))}
        </ul>

        {!formOpen && (
          <button
            onClick={startAdd}
            className="mt-4 w-full rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white"
          >
            + Adicionar Muse
          </button>
        )}

        {formOpen && (
          <div className="mt-4 rounded-md border border-gray-200 p-3">
            <h3 className="mb-2 text-sm font-bold">
              {editingId ? "Editar Muse" : "Novo Muse"}
            </h3>
            <div className="space-y-2">
              <label className="block">
                <span className="text-xs font-medium text-gray-500">Nome</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex.: Foto"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-gray-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-gray-500">
                  Função
                </span>
                <input
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  placeholder="Ex.: Editar fotos e capas"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-gray-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-gray-500">
                  Descrição
                </span>
                <textarea
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  rows={2}
                  placeholder="Quem é este Muse e o que ele faz no hub"
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-gray-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-gray-500">
                  Ferramentas (uma por linha)
                </span>
                <textarea
                  value={toolsText}
                  onChange={(e) => setToolsText(e.target.value)}
                  rows={3}
                  placeholder={"Gerar imagens\nEditar foto e vídeo"}
                  className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-gray-500"
                />
              </label>
              <div className="flex gap-2">
                <label className="flex-1">
                  <span className="text-xs font-medium text-gray-500">
                    Cor
                  </span>
                  <select
                    value={form.color}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        color: e.target.value as Muse["color"],
                      })
                    }
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none"
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex-1">
                  <span className="text-xs font-medium text-gray-500">
                    Status inicial
                  </span>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as MuseStatus,
                      })
                    }
                    className="mt-0.5 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm outline-none"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {editingId && (
                <label className="flex items-start gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                  <input
                    type="checkbox"
                    checked={form.isExample ?? false}
                    onChange={(e) =>
                      setForm({ ...form, isExample: e.target.checked })
                    }
                    className="mt-0.5"
                  />
                  <span>
                    Perfil de exemplo — este Muse ainda não existe de
                    verdade. Desmarque quando o Muse real for criado.
                  </span>
                </label>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={submitForm}
                  disabled={!form.name.trim()}
                  className="flex-1 rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
                >
                  {editingId ? "Salvar alterações" : "Adicionar"}
                </button>
                <button
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  className="rounded-md border border-gray-300 px-3 py-2 text-sm"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

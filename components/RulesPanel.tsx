// Painel de Regras: o que pode e o que não pode fazer no hub.
// Os Muses guardam estas regras na própria memória — o painel fica
// a um toque, sem poluir a tela do chat. Dá para criar, editar e
// excluir regras; tudo persiste no Firestore quando configurado.

"use client";

import { useState } from "react";
import type { Rule } from "@/lib/types";

interface RulesPanelProps {
  rules: Rule[];
  open: boolean;
  onClose: () => void;
  onCreate: (rule: Omit<Rule, "id">) => void;
  onUpdate: (id: string, patch: Partial<Omit<Rule, "id">>) => void;
  onDelete: (id: string) => void;
}

function RuleRow({
  rule,
  onUpdate,
  onDelete,
}: {
  rule: Rule;
  onUpdate: (id: string, patch: Partial<Omit<Rule, "id">>) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rule.text);
  const [confirming, setConfirming] = useState(false);
  const isPode = rule.kind === "pode";

  if (editing) {
    return (
      <li className="rounded-md border border-gray-200 p-2">
        <div className="flex gap-1">
          <select
            value={rule.kind}
            onChange={(e) =>
              onUpdate(rule.id, {
                kind: e.target.value as Rule["kind"],
              })
            }
            className="rounded-md border border-gray-300 px-1 py-1 text-xs outline-none"
            aria-label="Tipo da regra"
          >
            <option value="pode">Pode</option>
            <option value="nao_pode">Não pode</option>
          </select>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (text.trim()) onUpdate(rule.id, { text: text.trim() });
                setEditing(false);
              }
            }}
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm outline-none focus:border-gray-500"
          />
        </div>
        <div className="mt-1 flex gap-1">
          <button
            onClick={() => {
              if (text.trim()) onUpdate(rule.id, { text: text.trim() });
              setEditing(false);
            }}
            disabled={!text.trim()}
            className="rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
          >
            Salvar
          </button>
          <button
            onClick={() => {
              setText(rule.text);
              setEditing(false);
            }}
            className="rounded-md border border-gray-300 px-2 py-1 text-xs"
          >
            Cancelar
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="group flex items-start gap-2 text-sm">
      <span
        className={`font-bold ${isPode ? "text-green-600" : "text-red-600"}`}
      >
        {isPode ? "✓" : "✕"}
      </span>
      <span className="min-w-0 flex-1">{rule.text}</span>
      <span className="flex shrink-0 gap-1">
        <button
          onClick={() => setEditing(true)}
          className="rounded px-1 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          title="Editar regra"
        >
          Editar
        </button>
        {confirming ? (
          <span className="flex gap-1">
            <button
              onClick={() => onDelete(rule.id)}
              className="rounded px-1 text-xs font-medium text-red-600 hover:bg-red-50"
            >
              Remover?
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded px-1 text-xs text-gray-400 hover:bg-gray-100"
            >
              Não
            </button>
          </span>
        ) : (
          <button
            onClick={() => setConfirming(true)}
            className="rounded px-1 text-xs text-gray-400 hover:bg-red-50 hover:text-red-600"
            title="Excluir regra"
          >
            Excluir
          </button>
        )}
      </span>
    </li>
  );
}

export default function RulesPanel({
  rules,
  open,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: RulesPanelProps) {
  const [creating, setCreating] = useState(false);
  const [newText, setNewText] = useState("");
  const [newKind, setNewKind] = useState<Rule["kind"]>("pode");

  const pode = rules.filter((r) => r.kind === "pode");
  const naoPode = rules.filter((r) => r.kind === "nao_pode");

  function submitNew() {
    const text = newText.trim();
    if (!text) return;
    onCreate({ kind: newKind, text });
    setNewText("");
    setCreating(false);
  }

  return (
    <>
      {open && (
        <button
          aria-label="Fechar regras"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/40"
        />
      )}
      <div
        className={`fixed inset-y-0 right-0 z-50 w-full max-w-sm transform overflow-y-auto bg-white shadow-xl transition-transform duration-200 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <h2 className="text-base font-bold">Regras do hub</h2>
            <p className="text-xs text-gray-500">
              Os Muses guardam estas regras na própria memória.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
            aria-label="Fechar regras"
          >
            ×
          </button>
        </div>

        <div className="px-4 py-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-green-700">
            Pode
          </h3>
          <ul className="space-y-2">
            {pode.map((rule) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                onUpdate={onUpdate}
                onDelete={onDelete}
              />
            ))}
          </ul>

          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-red-700">
            Não pode
          </h3>
          <ul className="space-y-2">
            {naoPode.map((rule) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                onUpdate={onUpdate}
                onDelete={onDelete}
              />
            ))}
          </ul>

          {creating ? (
            <div className="mt-5 rounded-md border border-gray-200 p-2">
              <div className="flex gap-1">
                <select
                  value={newKind}
                  onChange={(e) =>
                    setNewKind(e.target.value as Rule["kind"])
                  }
                  className="rounded-md border border-gray-300 px-1 py-1 text-xs outline-none"
                  aria-label="Tipo da nova regra"
                >
                  <option value="pode">Pode</option>
                  <option value="nao_pode">Não pode</option>
                </select>
                <input
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitNew()}
                  placeholder="Nova regra..."
                  className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm outline-none focus:border-gray-500"
                />
              </div>
              <div className="mt-1 flex gap-1">
                <button
                  onClick={submitNew}
                  disabled={!newText.trim()}
                  className="rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white disabled:opacity-40"
                >
                  Adicionar
                </button>
                <button
                  onClick={() => {
                    setNewText("");
                    setCreating(false);
                  }}
                  className="rounded-md border border-gray-300 px-2 py-1 text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setCreating(true)}
              className="mt-5 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-100"
            >
              + Nova regra
            </button>
          )}

          <p className="mt-5 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            A sala Geral é onde os Muses dizem o status do que estão fazendo
            com @status, para o Hyago ver o que terminou.
          </p>
        </div>
      </div>
    </>
  );
}

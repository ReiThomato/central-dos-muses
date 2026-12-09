// Painel de Regras: o que pode e o que não pode fazer no hub.
// Os Muses guardam estas regras na própria memória — o painel fica
// a um toque, sem poluir a tela do chat.

"use client";

import type { Rule } from "@/lib/types";

interface RulesPanelProps {
  rules: Rule[];
  open: boolean;
  onClose: () => void;
}

export default function RulesPanel({ rules, open, onClose }: RulesPanelProps) {
  const pode = rules.filter((r) => r.kind === "pode");
  const naoPode = rules.filter((r) => r.kind === "nao_pode");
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
              <li key={rule.id} className="flex gap-2 text-sm">
                <span className="font-bold text-green-600">✓</span>
                <span>{rule.text}</span>
              </li>
            ))}
          </ul>

          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-red-700">
            Não pode
          </h3>
          <ul className="space-y-2">
            {naoPode.map((rule) => (
              <li key={rule.id} className="flex gap-2 text-sm">
                <span className="font-bold text-red-600">✕</span>
                <span>{rule.text}</span>
              </li>
            ))}
          </ul>

          <p className="mt-5 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            A sala Geral é onde os Muses dizem o status do que estão fazendo
            com @status, para o Hyago ver o que terminou.
          </p>
        </div>
      </div>
    </>
  );
}

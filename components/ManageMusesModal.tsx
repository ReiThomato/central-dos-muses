// Gerenciar Muses: quem está conectado, quem pediu para entrar e como
// um Muse se conecta sozinho.
// O Hyago NÃO cria Muse à mão — isso era só um registro fixo, sem
// conexão de verdade. O Muse se registra pelo MCP (`register_muse`),
// aparece aqui como pendente, e o Hyago aprova ou recusa. Depois de
// aprovado, o próprio Muse mantém o perfil e o status atualizados com
// `update_status` (sinal de vida). O Hyago só aprova ou remove.

"use client";

import { useState } from "react";
import type { Muse } from "@/lib/types";
import { displayStatus, timeAgo } from "@/lib/muse-status";
import Avatar from "./Avatar";
import { STATUS_DOT } from "./Sidebar";

const MCP_ENDPOINT = "https://cdmhub.vercel.app/api/mcp";

interface ManageMusesModalProps {
  open: boolean;
  muses: Muse[];
  /** "agora" para o status derivado e o "visto há". */
  now: number;
  mode: "demo" | "live";
  onClose: () => void;
  onApprove: (id: string) => void;
  onDelete: (id: string) => void;
  /** Registra um Muse de teste pelo MCP (só em modo demonstração). */
  onSimulate: () => void;
  /** true enquanto a simulação estiver ativa (o Muse de teste existe). */
  simulationActive: boolean;
}

function MuseRow({
  muse,
  now,
  actions,
}: {
  muse: Muse;
  now: number;
  actions: React.ReactNode;
}) {
  const shown = displayStatus(muse, now);
  return (
    <li className="rounded-md border border-gray-200 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="relative">
          <Avatar name={muse.name} color={muse.color} size="sm" />
          <span
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${STATUS_DOT[shown.status]}`}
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
            {muse.role} · {shown.statusLabel}
            {muse.statusText ? ` — ${muse.statusText}` : ""}
          </span>
          <span className="block text-[11px] text-gray-400">
            Último sinal: {timeAgo(muse.lastSeenAt, now)}
            {muse.tools.length > 0
              ? ` · ${muse.tools.length} ferramenta(s)`
              : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-col gap-1 sm:flex-row">
          {actions}
        </span>
      </div>
      {muse.description && (
        <p className="mt-1 text-xs text-gray-600">{muse.description}</p>
      )}
      {muse.isExample && (
        <p className="mt-1 text-[11px] text-amber-700">
          Perfil de exemplo: este Muse ainda não existe de verdade. Quando
          o Muse real se registrar com este nome, ele assume este perfil.
        </p>
      )}
    </li>
  );
}

export default function ManageMusesModal({
  open,
  muses,
  now,
  mode,
  onClose,
  onApprove,
  onDelete,
  onSimulate,
  simulationActive,
}: ManageMusesModalProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [connectorState, setConnectorState] = useState<
    "idle" | "loading" | "copied"
  >("idle");
  const [connectorError, setConnectorError] = useState<string | null>(null);

  if (!open) return null;

  const approved = muses.filter((m) => m.approved);
  const pending = muses.filter((m) => !m.approved);

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(MCP_ENDPOINT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  /**
   * Copia o conector COMPLETO (endpoint + chave). A chave vem do servidor
   * numa rota só do dono: é ela que o Muse precisa para se conectar; sem
   * isso, o pedido de conexão do Muse nunca chega ao hub.
   */
  async function copyConnector() {
    setConnectorError(null);
    setConnectorState("loading");
    try {
      const res = await fetch("/api/mcp/connector", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        setConnectorError(
          data.error ?? "Não consegui gerar o conector agora.",
        );
        setConnectorState("idle");
        return;
      }
      await navigator.clipboard.writeText(data.url);
      setConnectorState("copied");
      setTimeout(() => setConnectorState("idle"), 2500);
    } catch {
      setConnectorError("Não consegui gerar o conector agora.");
      setConnectorState("idle");
    }
  }

  function deleteButtons(muse: Muse, refuseLabel: string) {
    if (confirmId === muse.id) {
      return (
        <>
          <button
            onClick={() => {
              onDelete(muse.id);
              setConfirmId(null);
            }}
            className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white"
          >
            {refuseLabel}
          </button>
          <button
            onClick={() => setConfirmId(null)}
            className="rounded-md border border-gray-300 px-2 py-1 text-xs"
          >
            Não
          </button>
        </>
      );
    }
    return (
      <button
        onClick={() => setConfirmId(muse.id)}
        className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50"
      >
        {muse.approved ? "Remover" : "Recusar"}
      </button>
    );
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
              Os Muses se conectam sozinhos ao hub. Aqui você só aprova ou
              remove — o perfil é de cada Muse.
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

        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Conectados
        </h3>
        {approved.length === 0 ? (
          <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            Nenhum Muse conectado ainda. Veja abaixo como conectar um.
          </p>
        ) : (
          <ul className="space-y-2">
            {approved.map((muse) => (
              <MuseRow
                key={muse.id}
                muse={muse}
                now={now}
                actions={deleteButtons(muse, "Remover mesmo")}
              />
            ))}
          </ul>
        )}

        <h3 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-amber-700">
          Aguardando aprovação
        </h3>
        {pending.length === 0 ? (
          <p className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-500">
            Nenhum pedido pendente. Quando um Muse se registrar, ele aparece
            aqui para você aprovar.
          </p>
        ) : (
          <ul className="space-y-2">
            {pending.map((muse) => (
              <MuseRow
                key={muse.id}
                muse={muse}
                now={now}
                actions={
                  <>
                    <button
                      onClick={() => onApprove(muse.id)}
                      className="rounded-md bg-green-600 px-2 py-1 text-xs font-medium text-white hover:bg-green-700"
                    >
                      Aprovar
                    </button>
                    {deleteButtons(muse, "Recusar mesmo")}
                  </>
                }
              />
            ))}
          </ul>
        )}

        <h3 className="mb-1 mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Como conectar um Muse
        </h3>
        <div className="rounded-md border border-gray-200 p-3">
          <p className="text-xs text-gray-600">
            O Muse conecta o endpoint MCP do hub como conector, se registra
            sozinho e aguarda a sua aprovação aqui. O MCP exige a chave
            secreta <code>HUB_MCP_TOKEN</code> — ela está na Vercel, em
            cdmhub → Settings → Environment Variables. Sem a chave, o
            endpoint recusa a conexão.
          </p>
          <div className="mt-2 flex gap-1">
            <input
              readOnly
              value={MCP_ENDPOINT}
              onClick={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-gray-300 bg-gray-50 px-2 py-1.5 text-xs outline-none"
              aria-label="Endpoint MCP do hub"
            />
            <button
              onClick={copyEndpoint}
              className="shrink-0 rounded-md border border-gray-300 px-2 py-1.5 text-xs hover:bg-gray-100"
            >
              {copied ? "Copiado!" : "Copiar"}
            </button>
          </div>
          <button
            onClick={copyConnector}
            disabled={connectorState === "loading"}
            className="mt-2 w-full rounded-md bg-gray-900 px-2 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {connectorState === "loading"
              ? "Gerando conector…"
              : connectorState === "copied"
                ? "Conector copiado! Cole na configuração do Muse."
                : "Copiar conector completo (com a chave)"}
          </button>
          <p className="mt-1 text-[11px] text-gray-500">
            O conector completo inclui a chave secreta do hub. Entregue-o
            apenas ao Muse que você quer conectar — não publique.
          </p>
          {connectorError && (
            <p className="mt-1 text-[11px] text-red-600">{connectorError}</p>
          )}
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-gray-600">
            <li>
              O Muse conecta esse endereço como conector MCP (Streamable
              HTTP), informando a chave secreta como header{" "}
              <code>Authorization: Bearer &lt;chave&gt;</code> ou na URL como{" "}
              <code>?token=&lt;chave&gt;</code>. A chave nunca aparece aqui —
              ela fica só na Vercel e na configuração do conector do Muse.
            </li>
            <li>
              Ele chama <code>register_muse</code> com nome, função,
              descrição, ferramentas e cor — o perfil é criado por ele.
            </li>
            <li>
              O pedido aparece acima, em &quot;Aguardando aprovação&quot;.
              Toque em <strong>Aprovar</strong> para ele entrar no time.
            </li>
            <li>
              Depois de aprovado, ele mantém o status atualizado com{" "}
              <code>update_status</code>. Sem sinal por 5 minutos, aparece
              como Dormindo.
            </li>
          </ol>
        </div>

        {mode === "demo" && (
          <div className="mt-4 rounded-md bg-amber-50 p-3">
            <p className="text-xs font-semibold text-amber-800">
              Simulação (só em modo demonstração)
            </p>
            <p className="mt-1 text-xs text-amber-800">
              Registra um Muse de teste pelo MCP para você ver o fluxo
              completo: pendente → aprovar → ativo, com o status atualizando
              sozinho. Em modo demonstração nada persiste entre
              recarregamentos — a persistência real exige o Firebase
              configurado.
            </p>
            <button
              onClick={onSimulate}
              disabled={simulationActive}
              className="mt-2 w-full rounded-md bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"
            >
              {simulationActive
                ? "Simulação ativa — o Muse de teste está conectado"
                : "Simular conexão de um Muse"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Área principal do hub: a conversa da sala selecionada.
// Mensagens do Hyago em amarelo à direita; Teo em rosa, Lu em azul,
// como no esboço. O compositor aceita @muse, @sala, @todos, @status
// e /arquivo (anexo). Mencionar um único Muse torna a mensagem privada
// para ele (regra 5 do esboço).

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Approval, Asset, ChatMessage, Muse, Room } from "@/lib/types";
import { timeAgo } from "@/lib/muse-status";
import Avatar, { BUBBLE_BG } from "./Avatar";

export interface SendOptions {
  attachment?: File | null;
  mentions: string[];
}

interface ChatAreaProps {
  room: Room | undefined;
  rooms: Room[];
  messages: ChatMessage[];
  muses: Muse[];
  assets: Asset[];
  approvals: Approval[];
  persona: string;
  mode: "demo" | "live";
  userName: string | null;
  authError: string | null;
  onSend: (content: string, opts: SendOptions) => void;
  onOpenProfile: (muse: Muse) => void;
  onOpenRules: () => void;
  onOpenPermissions: () => void;
  onOpenApprovals: () => void;
  onDecideApproval: (
    id: string,
    status: "aprovado" | "recusado",
    note?: string,
  ) => void;
  onMenuClick: () => void;
  onPersonaChange: (persona: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

function museById(muses: Muse[], id: string) {
  return muses.find((m) => m.id === id);
}

function renderContent(content: string) {
  const parts = content.split(/(@[\w-]+|\/arquivo)/g);
  return parts.map((part, i) =>
    part.startsWith("@") || part === "/arquivo" ? (
      <strong
        key={i}
        className="font-semibold underline decoration-dotted underline-offset-2"
      >
        {part}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function extractMentions(
  content: string,
  muses: Muse[],
  rooms: Room[],
): string[] {
  const found = [...content.matchAll(/@([\w-]+)/g)].map((m) =>
    m[1].toLowerCase(),
  );
  const museByName = new Map(
    muses.map((m) => [m.name.toLowerCase(), m.id]),
  );
  const roomByName = new Map(
    rooms.map((r) => [r.name.toLowerCase().replace(/\s+/g, "-"), r.id]),
  );
  return [
    ...new Set(
      found.map(
        (f) =>
          museByName.get(f) ??
          roomByName.get(f) ??
          (f === "todos" ? "todos" : f === "status" ? "status" : f),
      ),
    ),
  ];
}

export default function ChatArea({
  room,
  rooms,
  messages,
  muses,
  assets,
  approvals,
  persona,
  mode,
  userName,
  authError,
  onSend,
  onOpenProfile,
  onOpenRules,
  onOpenPermissions,
  onOpenApprovals,
  onDecideApproval,
  onMenuClick,
  onPersonaChange,
  onSignIn,
  onSignOut,
}: ChatAreaProps) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Rola só a lista de mensagens até o fim. O scrollIntoView anterior
  // rolava também os ancestrais (o container raiz), o que empurrava o
  // cabeçalho para cima e o cortava atrás da barra do navegador.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    }
  }, [messages, room?.id]);

  const mentionQuery = useMemo(() => {
    const match = text.match(/@([\w-]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [text]);

  const mentionOptions = useMemo(() => {
    if (mentionQuery === null) return [];
    const options: { key: string; label: string; hint: string }[] = [
      ...muses.map((m) => ({
        key: `@${m.name.toLowerCase()}`,
        label: `@${m.name}`,
        hint: m.role,
      })),
      ...rooms.map((r) => ({
        key: `@${r.name.toLowerCase().replace(/\s+/g, "-")}`,
        label: `@${r.name}`,
        hint: "sala",
      })),
      { key: "@todos", label: "@todos", hint: "todos veem" },
      { key: "@status", label: "@status", hint: "status na sala Geral" },
    ];
    return options.filter((o) =>
      o.key.toLowerCase().includes(`@${mentionQuery}`),
    );
  }, [mentionQuery, muses, rooms]);

  function insertMention(key: string) {
    setText((prev) => prev.replace(/@[\w-]*$/, `${key} `));
  }

  function insertChip(snippet: string) {
    setText((prev) => (prev ? `${prev} ${snippet} ` : `${snippet} `));
  }

  function handleSend() {
    const content = text.trim();
    if (!content && !file) return;
    const finalContent = content || (file ? `/arquivo ${file.name}` : "");
    onSend(finalContent, {
      attachment: file,
      mentions: extractMentions(finalContent, muses, rooms),
    });
    setText("");
    setFile(null);
  }

  const members = room
    ? muses.filter((m) => room.memberIds.includes(m.id))
    : [];

  const personaName =
    persona === "hyago"
      ? "Hyago"
      : (muses.find((m) => m.id === persona)?.name ?? persona);

  // Pedidos de permissão que aparecem nesta sala: os da sala aberta e os
  // que não têm sala (caem na Geral). Ao ver como Muse, só os dele.
  const roomApprovals = approvals
    .filter((a) => a.status === "pendente")
    .filter(
      (a) => a.roomId === room?.id || (!a.roomId && room?.id === "geral"),
    )
    .filter((a) => persona === "hyago" || a.museId === persona);
  const pendingApprovalCount = approvals.filter(
    (a) => a.status === "pendente",
  ).length;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
      <header className="flex shrink-0 items-center gap-1.5 border-b border-gray-200 px-2 py-2 sm:gap-2 sm:px-3 sm:py-2.5">
        <button
          onClick={onMenuClick}
          className="shrink-0 rounded-md px-2 py-1 text-lg leading-none hover:bg-gray-100 md:hidden"
          aria-label="Abrir menu"
        >
          ☰
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold leading-tight sm:text-base">
            Hub — {room ? room.name : "sala"}
            {room?.type === "dm" ? " (conversa individual)" : ""}
          </h1>
          <p className="truncate text-xs text-gray-500">
            {room
              ? members.length > 0
                ? `Podem ver: ${members.map((m) => m.name).join(", ")}`
                : room.type === "dm"
                  ? "Sala individual"
                  : "Nenhum Muse nesta sala ainda"
              : ""}
          </p>
        </div>

        <label className="hidden items-center gap-1 text-xs text-gray-500 sm:flex">
          Ver como:
          <select
            value={persona}
            onChange={(e) => onPersonaChange(e.target.value)}
            className="rounded-md border border-gray-300 px-1 py-1 text-xs outline-none"
          >
            <option value="hyago">Hyago</option>
            {muses.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>

        {mode === "live" ? (
          userName ? (
            <button
              onClick={onSignOut}
              className="hidden rounded-md border border-gray-300 px-2 py-1 text-xs sm:block"
              title={userName}
            >
              Sair ({userName.split(" ")[0]})
            </button>
          ) : (
            <button
              onClick={onSignIn}
              className="hidden rounded-md bg-gray-900 px-2 py-1 text-xs text-white sm:block"
            >
              Entrar com Google
            </button>
          )
        ) : (
          <span className="hidden rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800 sm:block">
            Modo demonstração
          </span>
        )}

        <button
          onClick={onOpenRules}
          className="shrink-0 whitespace-nowrap rounded-md border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100"
        >
          Regras
        </button>
        <button
          onClick={onOpenApprovals}
          className="shrink-0 whitespace-nowrap rounded-md border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100"
        >
          <span className="hidden min-[480px]:inline">Aprovações</span>
          <span className="min-[480px]:hidden">Aprov.</span>
          {pendingApprovalCount > 0 && (
            <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold leading-none text-white">
              {pendingApprovalCount}
            </span>
          )}
        </button>
        {room && room.type !== "dm" && (
          <button
            onClick={onOpenPermissions}
            className="shrink-0 whitespace-nowrap rounded-md border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100"
          >
            <span className="hidden min-[420px]:inline">Permissões</span>
            <span className="min-[420px]:hidden">Perm.</span>
          </button>
        )}
      </header>

      {authError && (
        <p className="border-b border-red-200 bg-red-50 px-3 py-1 text-xs text-red-700">
          {authError}
        </p>
      )}

      {persona !== "hyago" && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-800">
          <span className="min-w-0">
            Você está vendo a conta de <strong>{personaName}</strong>: o que
            ela vê e recebe. Suas mensagens continuam saindo como Hyago.
          </span>
          <button
            onClick={() => onPersonaChange("hyago")}
            className="shrink-0 rounded border border-amber-300 px-2 py-0.5 font-medium hover:bg-amber-100"
          >
            Voltar
          </button>
        </div>
      )}

      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6"
      >
        {messages.length === 0 && (
          <p className="text-center text-sm text-gray-400">
            Nenhuma mensagem nesta sala ainda. Diga oi ou mande um arquivo.
          </p>
        )}
        <ul className="space-y-3">
          {messages.map((msg) => {
            if (msg.authorType === "sistema") {
              return (
                <li key={msg.id} className="flex justify-center">
                  <span className="whitespace-pre-line rounded-lg bg-gray-100 px-3 py-1 text-center text-xs text-gray-600">
                    {msg.content}
                  </span>
                </li>
              );
            }
            if (msg.authorType === "hyago") {
              return (
                <li key={msg.id} className="flex flex-col items-end">
                  <span className="mb-1 text-xs text-gray-500">Você</span>
                  <div className="max-w-[80%] rounded-lg rounded-tr-none bg-yellow-200 px-3 py-2 text-sm">
                    {renderContent(msg.content)}
                    {msg.assetId && (
                      <AssetChip assetId={msg.assetId} assets={assets} />
                    )}
                  </div>
                  {msg.visibleTo !== "all" && (
                    <span className="mt-1 text-[11px] text-gray-400">
                      só{" "}
                      {msg.visibleTo
                        .map((id) => museById(muses, id)?.name ?? id)
                        .join(", ")}{" "}
                      vê esta mensagem
                    </span>
                  )}
                </li>
              );
            }
            const author = museById(muses, msg.authorId);
            return (
              <li key={msg.id} className="flex items-start gap-2">
                <button
                  onClick={() => author && onOpenProfile(author)}
                  title={author ? `Ver perfil de ${author.name}` : undefined}
                >
                  <Avatar
                    name={msg.authorName}
                    color={author?.color ?? "cinza"}
                    size="sm"
                  />
                </button>
                <div className="max-w-[80%]">
                  <span className="mb-1 block text-xs font-semibold uppercase text-gray-500">
                    {msg.authorName}
                  </span>
                  <div
                    className={`rounded-lg rounded-tl-none px-3 py-2 text-sm ${
                      BUBBLE_BG[author?.color ?? "cinza"]
                    }`}
                  >
                    {renderContent(msg.content)}
                    {msg.assetId && (
                      <AssetChip assetId={msg.assetId} assets={assets} />
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {roomApprovals.length > 0 && (
          <div className="mt-5 space-y-2">
            <p className="text-center text-[11px] font-semibold uppercase tracking-wide text-amber-700">
              Pedidos de permissão nesta sala
            </p>
            {roomApprovals.map((approval) => {
              const author = museById(muses, approval.museId);
              return (
                <div
                  key={approval.id}
                  className="mx-auto max-w-xl rounded-lg border border-amber-200 bg-amber-50 p-3"
                >
                  <div className="flex items-center gap-2">
                    <Avatar
                      name={approval.museId}
                      color={author?.color ?? "cinza"}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {author?.name ?? approval.museId} pede permissão
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {approval.action} · {timeAgo(approval.requestedAt)}
                      </p>
                    </div>
                  </div>
                  {approval.details && (
                    <p className="mt-2 whitespace-pre-wrap text-xs text-gray-700">
                      {approval.details}
                    </p>
                  )}
                  {persona === "hyago" && (
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() =>
                          onDecideApproval(approval.id, "aprovado")
                        }
                        className="rounded-md bg-green-600 px-3 py-1 text-xs font-medium text-white hover:bg-green-700"
                      >
                        Aprovar
                      </button>
                      <button
                        onClick={() =>
                          onDecideApproval(approval.id, "recusado")
                        }
                        className="rounded-md border border-red-200 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        Recusar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-gray-200 px-3 py-2 sm:px-6">
        <div className="mb-1 flex flex-wrap gap-1">
          {muses.map((m) => (
            <button
              key={m.id}
              onClick={() => insertChip(`@${m.name}`)}
              className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100"
            >
              @{m.name}
            </button>
          ))}
          <button
            onClick={() => insertChip("@todos")}
            className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100"
          >
            @todos
          </button>
          <button
            onClick={() => insertChip("@status")}
            className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100"
          >
            @status
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-full border border-gray-300 px-2 py-0.5 text-xs hover:bg-gray-100"
          >
            /arquivo
          </button>
        </div>

        {mentionOptions.length > 0 && (
          <ul className="mb-1 rounded-md border border-gray-200 bg-white shadow">
            {mentionOptions.slice(0, 6).map((opt) => (
              <li key={opt.key}>
                <button
                  onClick={() => insertMention(opt.key)}
                  className="flex w-full justify-between gap-2 px-2 py-1 text-left text-sm hover:bg-gray-100"
                >
                  <span className="font-medium">{opt.label}</span>
                  <span className="truncate text-xs text-gray-500">
                    {opt.hint}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {file && (
          <div className="mb-1 flex items-center gap-2 rounded-md bg-gray-100 px-2 py-1 text-xs">
            <span className="min-w-0 flex-1 truncate">
              Arquivo: {file.name} ({(file.size / 1024).toFixed(0)} KB) — vai
              direto para o R2, sem passar pelo servidor
            </span>
            <button
              onClick={() => setFile(null)}
              className="font-bold text-gray-500"
            >
              ×
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md border border-gray-300 px-2 py-2 text-sm hover:bg-gray-100"
            title="Anexar arquivo"
            aria-label="Anexar arquivo"
          >
            Anexar
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder={
              room?.type === "dm"
                ? `Mensagem para ${room.name}...`
                : "Mensagem... (use @ para mencionar)"
            }
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-gray-500"
          />
          <button
            onClick={handleSend}
            className="rounded-md bg-gray-900 px-3 py-2 text-sm font-medium text-white"
          >
            Enviar
          </button>
        </div>
        <p className="mt-1 text-[11px] text-gray-400">
          Dica: mencionar um único Muse torna a mensagem privada para ele. O
          @status na sala Geral mostra o que já terminou.
        </p>
      </div>
    </div>
  );
}

function AssetChip({
  assetId,
  assets,
}: {
  assetId: string;
  assets: Asset[];
}) {
  const asset = assets.find((a) => a.id === assetId);
  if (!asset) return null;
  return (
    <span className="mt-2 block rounded-md border border-black/10 bg-white/70 px-2 py-1 text-xs">
      Arquivo: {asset.name}
      {asset.postedTo.length > 0
        ? ` · postado em ${asset.postedTo.join(", ")}`
        : " · na biblioteca"}
    </span>
  );
}

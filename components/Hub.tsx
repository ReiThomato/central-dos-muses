// Componente principal da Central dos Muses (cliente).
// Junta barra lateral, chat, biblioteca, perfis e regras.
// Em modo demonstração o estado vive aqui; com o Firebase configurado,
// as mensagens chegam em tempo real via onSnapshot e o login é com Google.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { onAuthStateChanged, type User } from "firebase/auth";
import type {
  Approval,
  Asset,
  ChatMessage,
  HubData,
  Muse,
  Room,
  Rule,
  Task,
} from "@/lib/types";
import { displayStatus } from "@/lib/muse-status";
import {
  clearPendingRedirect,
  getDb,
  getFirebaseAuth,
  isFirebaseConfigured,
  signInWithGoogle,
  signOut,
} from "@/lib/firebase";
import {
  createOwnerSession,
  loginErrorMessage,
  sessionErrorMessage,
} from "@/lib/login";
import Sidebar from "./Sidebar";
import ChatArea, { type SendOptions } from "./ChatArea";
import MediaLibrary from "./MediaLibrary";
import MuseProfileModal from "./MuseProfileModal";
import ManageMusesModal from "./ManageMusesModal";
import RoomPermissionsModal from "./RoomPermissionsModal";
import RulesPanel from "./RulesPanel";
import ApprovalsPanel from "./ApprovalsPanel";

/** Chama uma ferramenta do MCP do próprio hub (JSON-RPC). */
async function callMcpTool(
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetch("/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: `ui-${Date.now()}`,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const json = (await res.json()) as {
    result?: { content?: { text?: string }[]; isError?: boolean };
    error?: { message?: string };
  };
  if (json.error) throw new Error(json.error.message ?? "Erro no MCP");
  const text = json.result?.content?.[0]?.text;
  if (!text) throw new Error("Resposta do MCP sem conteúdo");
  if (text.startsWith("Erro:")) throw new Error(text);
  return JSON.parse(text) as Record<string, unknown>;
}

/** Regra 5 do esboço: mensagem com @muse só é vista pelo destinatário. */
function canSee(msg: ChatMessage, persona: string): boolean {
  if (msg.visibleTo === "all") return true;
  if (persona === "hyago") return true;
  return msg.visibleTo.includes(persona);
}

/** Renova o cookie de sessão com um ID token novo do usuário logado. */
async function refreshSession(): Promise<boolean> {
  try {
    const user = getFirebaseAuth()?.currentUser;
    if (!user) return false;
    const idToken = await user.getIdToken(true);
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Chamadas à API do próprio hub com o ID token do dono. O cookie de
 * sessão vai junto sozinho (mesma origem). Em 401, o ID token expirou
 * (1h): renova a sessão e tenta de novo uma vez; se continuar negado,
 * recarrega para a tela de login. Em 403, recarrega direto.
 */
async function apiFetch(
  path: string,
  init: RequestInit = {},
  retried = false,
): Promise<Response> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  try {
    const token = await getFirebaseAuth()?.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Sem usuário logado: a chamada segue só com o cookie de sessão.
  }
  const res = await fetch(path, { ...init, headers });
  if (res.status === 401 && !retried) {
    if (await refreshSession()) {
      return apiFetch(path, init, true);
    }
  }
  if (res.status === 401 || res.status === 403) {
    window.location.reload();
    throw new Error("Não autenticado");
  }
  return res;
}

export default function Hub({ initialData }: { initialData: HubData }) {
  const [muses, setMuses] = useState<Muse[]>(initialData.muses);
  const [rooms, setRooms] = useState<Room[]>(initialData.rooms);
  const [messages, setMessages] = useState<ChatMessage[]>(initialData.messages);
  const [assets, setAssets] = useState<Asset[]>(initialData.assets);
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks);
  const [rules, setRules] = useState<Rule[]>(initialData.rules);
  const [approvals, setApprovals] = useState<Approval[]>(
    initialData.approvals,
  );

  const [currentRoomId, setCurrentRoomId] = useState(
    initialData.rooms[0]?.id ?? "geral",
  );
  const [persona, setPersona] = useState<string>("hyago");
  const [view, setView] = useState<"chat" | "biblioteca">("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMuse, setProfileMuse] = useState<Muse | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [manageMusesOpen, setManageMusesOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const [userName, setUserName] = useState<string | null>(null);
  /**
   * Usuário do Firebase no navegador. Só com ele as assinaturas em tempo
   * real do Firestore começam: as regras exigem `request.auth`, e
   * assinar antes da sessão do cliente terminar de restaurar dava
   * "permission denied" e a tela parava de receber novidades.
   */
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  /** Id do Muse de teste da simulação (só em modo demonstração). */
  const [simulatedMuseId, setSimulatedMuseId] = useState<string | null>(null);
  const simBeat = useRef(0);

  // "Agora" para o status derivado: sem sinal por 5 minutos o Muse
  // aparece como Dormindo. O tick faz a tela atualizar sozinha.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Muses APROVADOS, com o status DERIVADO (sinal de vida): é o que a
  // sidebar, o chat, as permissões e os perfis mostram. Um Muse pendente
  // não aparece no time até o Hyago aprovar — só no painel de gerenciar.
  const displayMuses = useMemo(
    () =>
      muses
        .filter((m) => m.approved)
        .map((m) => ({ ...m, ...displayStatus(m, now) })),
    [muses, now],
  );

  // Login com Google (só quando o Firebase está configurado).
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setUserName(u ? (u.displayName ?? u.email ?? "Você") : null);
    });
  }, []);

  // O cookie de sessão vale 1h (a validade do ID token): renova sozinho
  // a cada 45 min enquanto o hub estiver aberto.
  useEffect(() => {
    const timer = setInterval(() => {
      refreshSession().catch(() => {});
    }, 45 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  // Tempo real: escuta as mensagens da sala aberta no Firestore.
  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser) return;
    const db = getDb();
    if (!db) return;
    const q = query(
      collection(db, "messages"),
      where("roomId", "==", currentRoomId),
      orderBy("createdAt", "asc"),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as object) }) as ChatMessage,
        );
        setMessages((prev) => {
          const others = prev.filter((m) => m.roomId !== currentRoomId);
          return [...others, ...live].sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt),
          );
        });
      },
      (error) => {
        console.warn("[hub] tempo real das mensagens falhou:", error.message);
      },
    );
    return () => unsub();
  }, [currentRoomId, fbUser]);

  // Tempo real das demais coleções: status dos Muses, tarefas, arquivos,
  // regras e aprovações atualizam sem recarregar a página. Em modo demo
  // não há Firestore e o estado local continua mandando.
  //
  // Um snapshot VAZIO também é aplicado: antes, `if (items.length)` era
  // ignorado, então apagar o último Muse (ou a última regra) deixava o
  // item fantasma na tela até recarregar — e, ao recarregar, o seed o
  // ressuscitava.
  useEffect(() => {
    if (!isFirebaseConfigured || !fbUser) return;
    const db = getDb();
    if (!db) return;
    const listen = <T,>(name: string, apply: (items: T[]) => void) =>
      onSnapshot(
        collection(db, name),
        (snap) => {
          const items = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as object) }) as T,
          );
          apply(items);
        },
        (error) => {
          // Sem permissão/índice: mantém o estado que já está na tela,
          // mas deixa o motivo no console (não some em silêncio).
          console.warn(`[hub] tempo real de ${name} falhou:`, error.message);
        },
      );
    const unsubs = [
      listen<Muse>("muses", setMuses),
      listen<Room>("rooms", setRooms),
      listen<Task>("tasks", setTasks),
      listen<Asset>("assets", setAssets),
      listen<Rule>("rules", setRules),
      listen<Approval>("approvals", setApprovals),
    ];
    return () => unsubs.forEach((unsub) => unsub());
  }, [fbUser]);

  // "Ver como" um Muse: ele só vê as salas das quais é membro.
  const visibleRooms = useMemo(
    () =>
      persona === "hyago"
        ? rooms
        : rooms.filter((r) => r.memberIds.includes(persona)),
    [rooms, persona],
  );

  useEffect(() => {
    if (!visibleRooms.some((r) => r.id === currentRoomId)) {
      setCurrentRoomId(visibleRooms[0]?.id ?? "geral");
    }
  }, [visibleRooms, currentRoomId]);

  const currentRoom = rooms.find((r) => r.id === currentRoomId);
  const roomMessages = useMemo(
    () =>
      messages
        .filter((m) => m.roomId === currentRoomId)
        .filter((m) => canSee(m, persona))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [messages, currentRoomId, persona],
  );

  async function handleSignIn() {
    setAuthError(null);
    try {
      // Popup primeiro; redirect só se o navegador bloquear a janela.
      // Com o popup, a credencial volta aqui mesmo: troca o token pela
      // sessão do dono e recarrega para o servidor renderizar o hub.
      const outcome = await signInWithGoogle();
      if (outcome.method === "popup") {
        const idToken = await outcome.credential.user.getIdToken();
        const session = await createOwnerSession(idToken);
        if (!session.ok) {
          setAuthError(sessionErrorMessage(session));
          return;
        }
        window.location.reload();
      }
      // Redirect: a página saiu para o Google e volta sozinha.
    } catch (err) {
      clearPendingRedirect();
      setAuthError(loginErrorMessage(err));
    }
  }

  async function handleSignOut() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Segue o logout local mesmo sem o servidor.
    }
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
    window.location.reload();
  }

  async function handleCreateRoom(name: string, memberIds: string[]) {
    const room: Room = {
      id: `room-${Date.now()}`,
      name,
      type: "projeto",
      memberIds,
      createdAt: new Date().toISOString(),
    };
    setRooms((prev) => [...prev, room]);
    setCurrentRoomId(room.id);
    setView("chat");
    apiFetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, type: "projeto", memberIds }),
    }).catch(() => {});
  }

  /** Aprova um pedido de conexão pendente. O perfil continua sendo do Muse. */
  async function handleApproveMuse(id: string) {
    setMuses((prev) =>
      prev.map((m) => (m.id === id ? { ...m, approved: true } : m)),
    );
    apiFetch("/api/muses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, approved: true }),
    }).catch(() => {});
  }

  /** Decide um pedido de permissão de um Muse (aprovar ou recusar). */
  async function handleDecideApproval(
    id: string,
    status: "aprovado" | "recusado",
    note?: string,
  ) {
    const decidedAt = new Date().toISOString();
    setApprovals((prev) =>
      prev.map((approval) =>
        approval.id === id
          ? {
              ...approval,
              status,
              decidedAt,
              decidedBy: "hyago",
              decisionNote: note,
            }
          : approval,
      ),
    );
    apiFetch("/api/approvals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, note }),
    }).catch(() => {});
  }

  /**
   * Simulação (só em modo demonstração): registra um Muse de teste pelo
   * MCP de verdade (`register_muse`), para o Hyago ver o fluxo completo
   * — pendente → aprovar → ativo, com o status atualizando sozinho.
   * Em modo demo o servidor não persiste nada (serverless): o objeto
   * devolvido pelo MCP é aplicado no estado local e some ao recarregar.
   */
  async function handleSimulateMuse() {
    if (simulatedMuseId) return;
    try {
      const created = await callMcpTool("register_muse", {
        name: "Teste",
        role: "Muse de teste (simulação)",
        description:
          "Muse de teste criado pela simulação do painel, para mostrar o fluxo de conexão do hub.",
        tools: ["Responder no hub", "Enviar status"],
        color: "cinza",
      });
      const id = String(created.id ?? "");
      if (!id) return;
      setMuses((prev) => {
        const muse = created as unknown as Muse;
        return prev.some((m) => m.id === id)
          ? prev.map((m) => (m.id === id ? { ...m, ...muse } : m))
          : [...prev, muse];
      });
      setSimulatedMuseId(id);
    } catch {
      // Sem MCP a simulação não acontece; o painel continua funcionando.
    }
  }

  // Heartbeat da simulação: a cada 20 s o Muse de teste chama
  // `update_status` pelo MCP, e o status dele atualiza sozinho na tela.
  // Para quando o Muse de teste for removido.
  useEffect(() => {
    if (!simulatedMuseId) return;
    const timer = setInterval(() => {
      simBeat.current += 1;
      const status =
        simBeat.current % 2 === 0 ? "trabalhando" : "processando";
      callMcpTool("update_status", {
        museId: simulatedMuseId,
        status,
        statusText: "Simulação ativa — sinal de vida",
      })
        .then((updated) => {
          setMuses((prev) =>
            prev.map((m) =>
              m.id === simulatedMuseId
                ? { ...m, ...(updated as unknown as Partial<Muse>) }
                : m,
            ),
          );
        })
        .catch(() => {});
    }, 20000);
    return () => clearInterval(timer);
  }, [simulatedMuseId]);

  async function handleDeleteMuse(id: string) {
    setMuses((prev) => prev.filter((m) => m.id !== id));
    setRooms((prev) =>
      prev.map((r) => ({
        ...r,
        memberIds: r.memberIds.filter((m) => m !== id),
      })),
    );
    if (profileMuse?.id === id) setProfileMuse(null);
    if (persona === id) setPersona("hyago");
    if (simulatedMuseId === id) setSimulatedMuseId(null);
    apiFetch("/api/muses", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  }

  async function handleCreateRule(rule: Omit<Rule, "id">) {
    const created: Rule = { ...rule, id: `rule-${Date.now()}` };
    setRules((prev) => [...prev, created]);
    apiFetch("/api/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    }).catch(() => {});
  }

  async function handleUpdateRule(
    id: string,
    patch: Partial<Omit<Rule, "id">>,
  ) {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    );
    apiFetch("/api/rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    }).catch(() => {});
  }

  async function handleDeleteRule(id: string) {
    setRules((prev) => prev.filter((r) => r.id !== id));
    apiFetch("/api/rules", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  }

  async function handleUpdateRoomMembers(roomId: string, memberIds: string[]) {
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, memberIds } : r)),
    );
    setPermissionsOpen(false);
    apiFetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: roomId, memberIds }),
    }).catch(() => {});
  }

  function handleStartDM(muse: Muse) {
    const existing = rooms.find(
      (r) => r.type === "dm" && r.memberIds.includes(muse.id),
    );
    if (existing) {
      setCurrentRoomId(existing.id);
    } else {
      const room: Room = {
        id: `dm-${muse.id}-${Date.now()}`,
        name: muse.name,
        type: "dm",
        memberIds: [muse.id],
        createdAt: new Date().toISOString(),
      };
      setRooms((prev) => [...prev, room]);
      setCurrentRoomId(room.id);
      // Persiste a DM para o Muse encontrar a conversa depois.
      apiFetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(room),
      }).catch(() => {});
    }
    setProfileMuse(null);
    setView("chat");
  }

  /** Publica uma mensagem do sistema no chat e persiste na mesma hora. */
  function makeSystemMessage(roomId: string, content: string): ChatMessage {
    const sys: ChatMessage = {
      id: `m-sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId,
      authorType: "sistema",
      authorId: "sistema",
      authorName: "Hub",
      content,
      mentions: [],
      visibleTo: "all",
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, sys]);
    apiFetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sys),
    }).catch(() => {});
    return sys;
  }

  async function handleSend(content: string, opts: SendOptions) {
    const roomId = currentRoomId;

    // @status na sala Geral: resumo do que cada Muse terminou e do que
    // está pendente. Vira uma mensagem do sistema (não do Hyago).
    if (
      opts.mentions.includes("status") &&
      currentRoom?.type === "geral" &&
      !opts.attachment
    ) {
      const stamp = Date.now();
      const lines = displayMuses.map((muse) => {
        const mine = tasks.filter((t) => t.assignedTo === muse.id);
        const done = mine.filter(
          (t) => t.status === "concluida" || t.status === "postada",
        );
        const pending = mine.filter(
          (t) => t.status !== "concluida" && t.status !== "postada",
        );
        const shown = displayStatus(muse, stamp);
        const pendingTitles = pending
          .slice(0, 3)
          .map((t) => `“${t.title}”`)
          .join(", ");
        return `${muse.name} (${shown.statusLabel}): ${done.length} concluída(s)${
          pending.length
            ? `, ${pending.length} pendente(s)${
                pendingTitles ? ` — ${pendingTitles}` : ""
              }`
            : ""
        }.`;
      });
      const time = new Date(stamp).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
      makeSystemMessage(
        roomId,
        `Status da equipe — ${time}\n${lines.join("\n")}`,
      );
      return;
    }

    let assetId: string | undefined;

    /** Guarda o arquivo na biblioteca (estado local + servidor). */
    function registerAsset(asset: Asset) {
      setAssets((prev) => [asset, ...prev]);
      apiFetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(asset),
      }).catch(() => {});
    }

    // /arquivo: pede URL pré-assinada e envia o arquivo direto ao R2.
    if (opts.attachment) {
      const file = opts.attachment;
      try {
        const res = await apiFetch("/api/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
          }),
        });
        const data = await res.json();
        if (!data.demo && data.uploadUrl) {
          await fetch(data.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type || "application/octet-stream" },
            body: file,
          });
        }
        const type: Asset["type"] = file.type.startsWith("video")
          ? "video"
          : file.type.startsWith("image")
            ? "imagem"
            : file.type.startsWith("audio")
              ? "audio"
              : "documento";
        const asset: Asset = {
          id: `a-${Date.now()}`,
          name: file.name,
          type,
          storageKey: data.storageKey ?? `hub/${file.name}`,
          url: data.publicUrl,
          createdBy: "hyago",
          createdByName: "Você",
          postedTo: [],
          derivatives: [],
          createdAt: new Date().toISOString(),
        };
        assetId = asset.id;
        registerAsset(asset);
      } catch {
        // Sem R2 configurado o upload falha — registra o arquivo mesmo assim.
        const asset: Asset = {
          id: `a-${Date.now()}`,
          name: file.name,
          type: "documento",
          storageKey: `hub/${file.name}`,
          createdBy: "hyago",
          createdByName: "Você",
          postedTo: [],
          derivatives: [],
          createdAt: new Date().toISOString(),
        };
        assetId = asset.id;
        registerAsset(asset);
      }
    }

    // Mensagem com um único @muse vira privada para ele.
    const singleMuseMention =
      opts.mentions.length === 1 &&
      muses.some((m) => m.id === opts.mentions[0])
        ? opts.mentions[0]
        : null;

    const msg: ChatMessage = {
      id: `m-${Date.now()}`,
      roomId,
      authorType: "hyago",
      authorId: "hyago",
      authorName: "Você",
      content,
      mentions: opts.mentions,
      visibleTo: singleMuseMention ? [singleMuseMention] : "all",
      assetId,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, msg]);
    apiFetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    })
      .then((res) => {
        setAuthError(
          res.ok
            ? null
            : "Não consegui salvar a mensagem no hub. Recarregue e tente de novo.",
        );
      })
      .catch(() => {
        setAuthError(
          "Não consegui salvar a mensagem no hub. Recarregue e tente de novo.",
        );
      });

    // @sala + @muse: direciona o Muse para a sala/ação. Coloca o Muse na
    // sala (se ainda não estiver), cria a tarefa lá e avisa na sala alvo.
    const targetRoomIds = opts.mentions.filter((id) =>
      rooms.some((r) => r.id === id),
    );
    const targetMuseIds = opts.mentions.filter((id) =>
      muses.some((m) => m.id === id),
    );
    const targetRoom = targetRoomIds.length
      ? rooms.find((r) => r.id === targetRoomIds[0])
      : undefined;
    if (targetRoom && targetMuseIds.length > 0) {
      const newMembers = [
        ...new Set([...targetRoom.memberIds, ...targetMuseIds]),
      ];
      if (newMembers.length !== targetRoom.memberIds.length) {
        setRooms((prev) =>
          prev.map((r) =>
            r.id === targetRoom.id ? { ...r, memberIds: newMembers } : r,
          ),
        );
        apiFetch("/api/rooms", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: targetRoom.id, memberIds: newMembers }),
        }).catch(() => {});
      }
      const title =
        content.length > 140 ? `${content.slice(0, 137)}...` : content;
      const directed: Task[] = targetMuseIds.map((museId, i) => ({
        id: `t-${Date.now()}-dir-${i}`,
        title,
        roomId: targetRoom.id,
        assignedTo: museId,
        status: "a_fazer",
        createdAt: new Date().toISOString(),
      }));
      setTasks((prev) => [...prev, ...directed]);
      directed.forEach((task) =>
        apiFetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(task),
        }).catch(() => {}),
      );
      const names = targetMuseIds
        .map((id) => muses.find((m) => m.id === id)?.name ?? id)
        .join(", ");
      makeSystemMessage(
        targetRoom.id,
        `Hyago direcionou ${names} para esta sala: ${title}`,
      );
    }

    // Caixa de entrada: pedido com arquivo é dividido em tarefas por função.
    // Só cria tarefa para os Muses APROVADOS que ainda existem no hub.
    if (assetId) {
      const assetName = opts.attachment?.name ?? "o arquivo";
      const splitTargets = [
        { id: "teo", title: `Preparar e revisar ${assetName}` },
        { id: "lu", title: `Postar ${assetName} no Instagram @reithomato` },
        { id: "midia", title: `Gerar versão curta de ${assetName}` },
      ].filter((t) =>
        muses.some((m) => m.id === t.id && m.approved),
      );
      const created = splitTargets.map((t, i) => ({
        title: t.title,
        roomId,
        assignedTo: t.id,
        status: "a_fazer" as const,
        id: `t-${Date.now()}-${i}`,
        createdAt: new Date().toISOString(),
      }));
      if (created.length > 0) {
        setTasks((prev) => [...prev, ...created]);
        created.forEach((t) =>
          apiFetch("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(t),
          }).catch(() => {}),
        );
        const who = created.map(
          (t) => muses.find((m) => m.id === t.assignedTo)?.name ?? t.assignedTo,
        );
        makeSystemMessage(
          roomId,
          `O Hub dividiu este pedido em ${created.length} ${
            created.length === 1 ? "tarefa" : "tarefas"
          } (${who.join(", ")}).`,
        );
      }
    }
  }

  return (
    <div className="app-viewport flex w-full overflow-clip bg-gray-50 text-gray-900">
      <Sidebar
        rooms={visibleRooms}
        muses={displayMuses}
        tasks={persona === "hyago" ? tasks : tasks.filter((t) => t.assignedTo === persona)}
        currentRoomId={currentRoomId}
        view={view}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelectRoom={(id) => {
          setCurrentRoomId(id);
          setView("chat");
        }}
        onCreateRoom={handleCreateRoom}
        onOpenProfile={setProfileMuse}
        onOpenRules={() => setRulesOpen(true)}
        onOpenApprovals={() => setApprovalsOpen(true)}
        pendingApprovals={
          approvals.filter((a) => a.status === "pendente").length
        }
        onManageMuses={() => setManageMusesOpen(true)}
        onChangeView={setView}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {view === "biblioteca" ? (
          <MediaLibrary assets={assets} />
        ) : (
          <ChatArea
            room={currentRoom}
            rooms={visibleRooms}
            messages={roomMessages}
            muses={displayMuses}
            assets={assets}
            approvals={approvals}
            persona={persona}
            mode={initialData.mode}
            userName={userName}
            authError={authError}
            onSend={handleSend}
            onOpenProfile={setProfileMuse}
            onOpenRules={() => setRulesOpen(true)}
            onOpenPermissions={() => setPermissionsOpen(true)}
            onOpenApprovals={() => setApprovalsOpen(true)}
            onDecideApproval={handleDecideApproval}
            onMenuClick={() => setSidebarOpen(true)}
            onPersonaChange={setPersona}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {profileMuse && (
        <MuseProfileModal
          muse={profileMuse}
          tasks={tasks}
          messages={messages}
          approvals={approvals}
          rooms={rooms}
          onClose={() => setProfileMuse(null)}
          onStartDM={handleStartDM}
          onOpenAccount={(muse) => {
            setPersona(muse.id);
            setProfileMuse(null);
            setView("chat");
          }}
          onDecideApproval={handleDecideApproval}
        />
      )}
      <ManageMusesModal
        open={manageMusesOpen}
        muses={muses}
        now={now}
        mode={initialData.mode}
        onClose={() => setManageMusesOpen(false)}
        onApprove={handleApproveMuse}
        onDelete={handleDeleteMuse}
        onSimulate={handleSimulateMuse}
        simulationActive={simulatedMuseId !== null}
      />
      <RoomPermissionsModal
        open={permissionsOpen}
        room={currentRoom}
        muses={displayMuses}
        onClose={() => setPermissionsOpen(false)}
        onSave={handleUpdateRoomMembers}
      />
      <RulesPanel
        rules={rules}
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        onCreate={handleCreateRule}
        onUpdate={handleUpdateRule}
        onDelete={handleDeleteRule}
      />
      <ApprovalsPanel
        open={approvalsOpen}
        approvals={approvals}
        muses={displayMuses}
        rooms={rooms}
        onClose={() => setApprovalsOpen(false)}
        onDecide={handleDecideApproval}
      />
    </div>
  );
}

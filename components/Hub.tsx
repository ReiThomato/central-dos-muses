// Componente principal da Central dos Muses (cliente).
// Junta barra lateral, chat, biblioteca, perfis e regras.
// Em modo demonstração o estado vive aqui; com o Firebase configurado,
// as mensagens chegam em tempo real via onSnapshot e o login é com Google.

"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import type {
  Asset,
  ChatMessage,
  HubData,
  Muse,
  MuseStatus,
  Room,
  Rule,
  Task,
} from "@/lib/types";
import {
  getDb,
  getFirebaseAuth,
  isFirebaseConfigured,
  signInWithGoogle,
  signOut,
} from "@/lib/firebase";
import Sidebar from "./Sidebar";
import ChatArea, { type SendOptions } from "./ChatArea";
import MediaLibrary from "./MediaLibrary";
import MuseProfileModal from "./MuseProfileModal";
import ManageMusesModal, { type MuseInput } from "./ManageMusesModal";
import RoomPermissionsModal from "./RoomPermissionsModal";
import RulesPanel from "./RulesPanel";

const MUSE_STATUS_LABEL: Record<MuseStatus, string> = {
  trabalhando: "Trabalhando",
  processando: "Processando",
  dormindo: "Dormindo",
};

/** Regra 5 do esboço: mensagem com @muse só é vista pelo destinatário. */
function canSee(msg: ChatMessage, persona: string): boolean {
  if (msg.visibleTo === "all") return true;
  if (persona === "hyago") return true;
  return msg.visibleTo.includes(persona);
}

export default function Hub({ initialData }: { initialData: HubData }) {
  const [muses, setMuses] = useState<Muse[]>(initialData.muses);
  const [rooms, setRooms] = useState<Room[]>(initialData.rooms);
  const [messages, setMessages] = useState<ChatMessage[]>(initialData.messages);
  const [assets, setAssets] = useState<Asset[]>(initialData.assets);
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks);
  const [rules, setRules] = useState<Rule[]>(initialData.rules);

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
  const [userName, setUserName] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Login com Google (só quando o Firebase está configurado).
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      setUserName(u ? (u.displayName ?? u.email ?? "Você") : null);
    });
  }, []);

  // Tempo real: escuta as mensagens da sala aberta no Firestore.
  useEffect(() => {
    if (!isFirebaseConfigured) return;
    const db = getDb();
    if (!db) return;
    const q = query(
      collection(db, "messages"),
      where("roomId", "==", currentRoomId),
      orderBy("createdAt", "asc"),
    );
    const unsub = onSnapshot(q, (snap) => {
      const live = snap.docs.map(
        (d) => ({ id: d.id, ...(d.data() as object) }) as ChatMessage,
      );
      setMessages((prev) => {
        const others = prev.filter((m) => m.roomId !== currentRoomId);
        return [...others, ...live].sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt),
        );
      });
    });
    return () => unsub();
  }, [currentRoomId]);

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
      await signInWithGoogle();
    } catch {
      setAuthError(
        "Não foi possível entrar com o Google. Verifique a configuração do Firebase no .env.local.",
      );
    }
  }

  async function handleSignOut() {
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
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
    fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, type: "projeto", memberIds }),
    }).catch(() => {});
  }

  async function handleCreateMuse(input: MuseInput) {
    const muse: Muse = {
      id: `muse-${Date.now()}`,
      ...input,
      statusLabel: MUSE_STATUS_LABEL[input.status],
    };
    setMuses((prev) => [...prev, muse]);
    fetch("/api/muses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }).catch(() => {});
  }

  async function handleUpdateMuse(
    id: string,
    patch: Partial<Omit<Muse, "id">>,
  ) {
    const withLabel: Partial<Omit<Muse, "id">> = { ...patch };
    if (patch.status && !patch.statusLabel) {
      withLabel.statusLabel = MUSE_STATUS_LABEL[patch.status];
    }
    setMuses((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...withLabel } : m)),
    );
    fetch("/api/muses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...withLabel }),
    }).catch(() => {});
  }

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
    fetch("/api/muses", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  }

  async function handleCreateRule(rule: Omit<Rule, "id">) {
    const created: Rule = { ...rule, id: `rule-${Date.now()}` };
    setRules((prev) => [...prev, created]);
    fetch("/api/rules", {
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
    fetch("/api/rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...patch }),
    }).catch(() => {});
  }

  async function handleDeleteRule(id: string) {
    setRules((prev) => prev.filter((r) => r.id !== id));
    fetch("/api/rules", {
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
    fetch("/api/rooms", {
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
    }
    setProfileMuse(null);
    setView("chat");
  }

  async function handleSend(content: string, opts: SendOptions) {
    const roomId = currentRoomId;
    let assetId: string | undefined;

    // /arquivo: pede URL pré-assinada e envia o arquivo direto ao R2.
    if (opts.attachment) {
      const file = opts.attachment;
      try {
        const res = await fetch("/api/upload-url", {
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
        setAssets((prev) => [asset, ...prev]);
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
        setAssets((prev) => [asset, ...prev]);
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
    fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    }).catch(() => {});

    // Caixa de entrada: pedido com arquivo é dividido em tarefas por função.
    // Só cria tarefa para os Muses que ainda existem no hub.
    if (assetId) {
      const assetName =
        assets.find((a) => a.id === assetId)?.name ?? "o arquivo";
      const splitTargets = [
        { id: "teo", title: `Preparar e revisar ${assetName}` },
        { id: "lu", title: `Postar ${assetName} no Instagram @reithomato` },
        { id: "midia", title: `Gerar versão curta de ${assetName}` },
      ].filter((t) => muses.some((m) => m.id === t.id));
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
          fetch("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(t),
          }).catch(() => {}),
        );
        const who = created.map(
          (t) => muses.find((m) => m.id === t.assignedTo)?.name ?? t.assignedTo,
        );
        const sys: ChatMessage = {
          id: `m-sys-${Date.now()}`,
          roomId,
          authorType: "sistema",
          authorId: "sistema",
          authorName: "Hub",
          content: `O Hub dividiu este pedido em ${created.length} ${
            created.length === 1 ? "tarefa" : "tarefas"
          } (${who.join(", ")}).`,
          mentions: [],
          visibleTo: "all",
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, sys]);
      }
    }
  }

  return (
    <div className="app-viewport flex w-full overflow-clip bg-gray-50 text-gray-900">
      <Sidebar
        rooms={visibleRooms}
        muses={muses}
        tasks={tasks}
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
            muses={muses}
            assets={assets}
            persona={persona}
            mode={initialData.mode}
            userName={userName}
            authError={authError}
            onSend={handleSend}
            onOpenProfile={setProfileMuse}
            onOpenRules={() => setRulesOpen(true)}
            onOpenPermissions={() => setPermissionsOpen(true)}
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
          onClose={() => setProfileMuse(null)}
          onStartDM={handleStartDM}
        />
      )}
      <ManageMusesModal
        open={manageMusesOpen}
        muses={muses}
        onClose={() => setManageMusesOpen(false)}
        onCreate={handleCreateMuse}
        onUpdate={handleUpdateMuse}
        onDelete={handleDeleteMuse}
      />
      <RoomPermissionsModal
        open={permissionsOpen}
        room={currentRoom}
        muses={muses}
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
    </div>
  );
}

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
  Room,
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
import RulesPanel from "./RulesPanel";

/** Regra 5 do esboço: mensagem com @muse só é vista pelo destinatário. */
function canSee(msg: ChatMessage, persona: string): boolean {
  if (msg.visibleTo === "all") return true;
  if (persona === "hyago") return true;
  return msg.visibleTo.includes(persona);
}

export default function Hub({ initialData }: { initialData: HubData }) {
  const [muses] = useState<Muse[]>(initialData.muses);
  const [rooms, setRooms] = useState<Room[]>(initialData.rooms);
  const [messages, setMessages] = useState<ChatMessage[]>(initialData.messages);
  const [assets, setAssets] = useState<Asset[]>(initialData.assets);
  const [tasks, setTasks] = useState<Task[]>(initialData.tasks);
  const [rules] = useState(initialData.rules);

  const [currentRoomId, setCurrentRoomId] = useState(
    initialData.rooms[0]?.id ?? "geral",
  );
  const [persona, setPersona] = useState<string>("hyago");
  const [view, setView] = useState<"chat" | "biblioteca">("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMuse, setProfileMuse] = useState<Muse | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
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

  async function handleCreateRoom(name: string) {
    const room: Room = {
      id: `room-${Date.now()}`,
      name,
      type: "projeto",
      memberIds: muses.map((m) => m.id),
      createdAt: new Date().toISOString(),
    };
    setRooms((prev) => [...prev, room]);
    setCurrentRoomId(room.id);
    setView("chat");
    fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, type: "projeto", memberIds: room.memberIds }),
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
      ["teo", "lu", "midia"].includes(opts.mentions[0])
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
    if (assetId) {
      const assetName =
        assets.find((a) => a.id === assetId)?.name ?? "o arquivo";
      const split: Omit<Task, "id" | "createdAt">[] = [
        {
          title: `Preparar e revisar ${assetName}`,
          roomId,
          assignedTo: "teo",
          status: "a_fazer",
        },
        {
          title: `Postar ${assetName} no Instagram @reithomato`,
          roomId,
          assignedTo: "lu",
          status: "a_fazer",
        },
        {
          title: `Gerar versão curta de ${assetName}`,
          roomId,
          assignedTo: "midia",
          status: "a_fazer",
        },
      ];
      const created = split.map((t, i) => ({
        ...t,
        id: `t-${Date.now()}-${i}`,
        createdAt: new Date().toISOString(),
      }));
      setTasks((prev) => [...prev, ...created]);
      created.forEach((t) =>
        fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(t),
        }).catch(() => {}),
      );
      const sys: ChatMessage = {
        id: `m-sys-${Date.now()}`,
        roomId,
        authorType: "sistema",
        authorId: "sistema",
        authorName: "Hub",
        content:
          "O Hub dividiu este pedido em 3 tarefas: Teo prepara, Lu posta e o Muse de mídia gera a versão curta.",
        mentions: [],
        visibleTo: "all",
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, sys]);
    }
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-gray-50 text-gray-900">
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
        onChangeView={setView}
      />

      <main className="flex min-w-0 flex-1 flex-col">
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
      <RulesPanel
        rules={rules}
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
      />
    </div>
  );
}

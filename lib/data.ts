// Camada de dados do servidor.
// Com o Firebase Admin configurado, lê e escreve no Cloud Firestore.
// Sem ele, devolve os dados de exemplo (modo demonstração).
//
// Coleções do Firestore:
//   muses, rooms, roomMembers, messages, assets, tasks, rules
// A regra de visibilidade (@muse só visto pelo destinatário) é guardada
// no campo `visibleTo` da mensagem e aplicada na UI e no MCP — as regras
// do Firestore não conseguem expressar essa lógica sozinhas.

import "server-only";
import { getAdminDb, isAdminConfigured } from "./firebase-admin";
import { seedData } from "./seed";
import type {
  Asset,
  ChatMessage,
  HubData,
  Muse,
  Room,
  RoomMember,
  Rule,
  Task,
} from "./types";

export const isLiveMode = isAdminConfigured;

type DocData = Record<string, unknown>;

function withId<T>(id: string, data: DocData): T {
  return { id, ...data } as T;
}

async function listCollection<T>(name: string): Promise<T[]> {
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db.collection(name).get();
  return snap.docs.map((d) => withId<T>(d.id, d.data() as DocData));
}

async function listMessagesLive(): Promise<ChatMessage[]> {
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db
    .collection("messages")
    .orderBy("createdAt", "asc")
    .limit(500)
    .get();
  return snap.docs.map((d) => withId<ChatMessage>(d.id, d.data() as DocData));
}

/** Dados iniciais da página. Em caso de qualquer erro no Firestore, cai para o seed. */
export async function getInitialData(): Promise<HubData> {
  if (!isLiveMode) return { ...seedData, mode: "demo" };
  try {
    const [muses, rooms, roomMembers, messages, assets, tasks, rules] =
      await Promise.all([
        listCollection<Muse>("muses"),
        listCollection<Room>("rooms"),
        listCollection<RoomMember>("roomMembers"),
        listMessagesLive(),
        listCollection<Asset>("assets"),
        listCollection<Task>("tasks"),
        listCollection<Rule>("rules"),
      ]);
    // Se o banco ainda está vazio (primeira vez), mostra o seed.
    if (muses.length === 0 && rooms.length === 0) {
      return { ...seedData, mode: "live" };
    }
    return {
      mode: "live",
      muses: muses.length ? muses : seedData.muses,
      rooms: rooms.length ? rooms : seedData.rooms,
      roomMembers: roomMembers.length ? roomMembers : seedData.roomMembers,
      messages: messages.length ? messages : seedData.messages,
      assets: assets.length ? assets : seedData.assets,
      tasks: tasks.length ? tasks : seedData.tasks,
      rules: rules.length ? rules : seedData.rules,
    };
  } catch {
    return { ...seedData, mode: "demo" };
  }
}

export async function listRoomsLive(): Promise<Room[]> {
  if (!isLiveMode) return seedData.rooms;
  return listCollection<Room>("rooms");
}

export async function listTasksLive(filters?: {
  status?: string;
  assignedTo?: string;
}): Promise<Task[]> {
  if (!isLiveMode) {
    return seedData.tasks.filter(
      (t) =>
        (!filters?.status || t.status === filters.status) &&
        (!filters?.assignedTo || t.assignedTo === filters.assignedTo),
    );
  }
  const tasks = await listCollection<Task>("tasks");
  return tasks.filter(
    (t) =>
      (!filters?.status || t.status === filters.status) &&
      (!filters?.assignedTo || t.assignedTo === filters.assignedTo),
  );
}

export async function getAssetLive(assetId: string): Promise<Asset | null> {
  if (!isLiveMode) {
    return seedData.assets.find((a) => a.id === assetId) ?? null;
  }
  const db = getAdminDb();
  if (!db) return null;
  const doc = await db.collection("assets").doc(assetId).get();
  if (!doc.exists) return null;
  return withId<Asset>(doc.id, doc.data() as DocData);
}

/** Insere uma mensagem. Em modo demo, devolve o objeto sem persistir. */
export async function insertMessageLive(
  msg: Omit<ChatMessage, "id" | "createdAt"> & { createdAt?: string },
): Promise<ChatMessage> {
  const created: ChatMessage = {
    ...msg,
    id: `m-${Date.now()}`,
    createdAt: msg.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("messages").doc(id).set(data);
  return created;
}

export async function insertRoomLive(
  room: Omit<Room, "id" | "createdAt"> & { createdAt?: string },
): Promise<Room> {
  const created: Room = {
    ...room,
    id: `room-${Date.now()}`,
    createdAt: room.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("rooms").doc(id).set(data);
  return created;
}

export async function insertTaskLive(
  task: Omit<Task, "id" | "createdAt"> & { createdAt?: string },
): Promise<Task> {
  const created: Task = {
    ...task,
    id: `t-${Date.now()}`,
    createdAt: task.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("tasks").doc(id).set(data);
  return created;
}

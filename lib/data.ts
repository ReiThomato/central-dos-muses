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
  MuseStatus,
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

const MUSE_STATUS_LABEL: Record<MuseStatus, string> = {
  trabalhando: "Trabalhando",
  processando: "Processando",
  dormindo: "Dormindo",
};

/** Insere um Muse. Em modo demo, devolve o objeto sem persistir. */
export async function insertMuseLive(
  muse: Omit<Muse, "id" | "statusLabel"> & { statusLabel?: string },
): Promise<Muse> {
  const created: Muse = {
    ...muse,
    id: `muse-${Date.now()}`,
    statusLabel: muse.statusLabel ?? MUSE_STATUS_LABEL[muse.status],
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("muses").doc(id).set(data);
  return created;
}

/** Atualiza um Muse (todos os campos podem mudar). */
export async function updateMuseLive(
  id: string,
  patch: Partial<Omit<Muse, "id">>,
): Promise<Muse | null> {
  if (!isLiveMode) return { id, ...patch } as Muse;
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("muses").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  const data: Partial<Omit<Muse, "id">> = { ...patch };
  if (patch.status && !patch.statusLabel) {
    data.statusLabel = MUSE_STATUS_LABEL[patch.status];
  }
  await ref.set(data, { merge: true });
  const updated = await ref.get();
  return withId<Muse>(id, updated.data() as DocData);
}

/**
 * Remove um Muse e tira o id dele de memberIds de todas as salas
 * (e dos registros de roomMembers), para ele não continuar vendo nada.
 */
export async function deleteMuseLive(id: string): Promise<boolean> {
  if (!isLiveMode) return true;
  const db = getAdminDb();
  if (!db) return false;
  await db.collection("muses").doc(id).delete();
  const roomsSnap = await db.collection("rooms").get();
  const batch = db.batch();
  roomsSnap.docs.forEach((doc) => {
    const data = doc.data() as DocData;
    const memberIds = Array.isArray(data.memberIds)
      ? (data.memberIds as unknown[]).filter(
          (m): m is string => typeof m === "string" && m !== id,
        )
      : [];
    if (Array.isArray(data.memberIds) && data.memberIds.includes(id)) {
      batch.update(doc.ref, { memberIds });
    }
  });
  const membersSnap = await db
    .collection("roomMembers")
    .where("museId", "==", id)
    .get();
  membersSnap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  return true;
}

/** Insere uma regra. Em modo demo, devolve o objeto sem persistir. */
export async function insertRuleLive(
  rule: Omit<Rule, "id">,
): Promise<Rule> {
  const created: Rule = { ...rule, id: `rule-${Date.now()}` };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("rules").doc(id).set(data);
  return created;
}

/** Atualiza uma regra (texto e/ou tipo pode/não pode). */
export async function updateRuleLive(
  id: string,
  patch: Partial<Omit<Rule, "id">>,
): Promise<Rule | null> {
  if (!isLiveMode) return { id, ...patch } as Rule;
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("rules").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  await ref.set(patch, { merge: true });
  const updated = await ref.get();
  return withId<Rule>(id, updated.data() as DocData);
}

/** Remove uma regra. */
export async function deleteRuleLive(id: string): Promise<boolean> {
  if (!isLiveMode) return true;
  const db = getAdminDb();
  if (!db) return false;
  await db.collection("rules").doc(id).delete();
  return true;
}

/** Atualiza uma sala (ex.: memberIds nas permissões por sala). */
export async function updateRoomLive(
  id: string,
  patch: Partial<Omit<Room, "id" | "createdAt">>,
): Promise<Room | null> {
  if (!isLiveMode) return { id, ...patch } as Room;
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("rooms").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  await ref.set(patch, { merge: true });
  const updated = await ref.get();
  return withId<Room>(id, updated.data() as DocData);
}

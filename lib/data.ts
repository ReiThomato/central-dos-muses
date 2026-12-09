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
  const rooms = await listCollection<Room>("rooms");
  // Banco vazio (primeira vez): as salas de verdade são as do seed
  // (Geral, projeto x, projeto y) — igual ao fallback da página.
  // Sem isso o MCP não enxerga nenhuma sala enquanto ninguém criar uma.
  return rooms.length ? rooms : seedData.rooms;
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
  // Banco vazio: cai para o seed (hoje vazio, como na página).
  const all = tasks.length ? tasks : seedData.tasks;
  return all.filter(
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
  if (!doc.exists) {
    // Banco vazio: cai para o seed (hoje vazio, como na página).
    return seedData.assets.find((a) => a.id === assetId) ?? null;
  }
  return withId<Asset>(doc.id, doc.data() as DocData);
}

/** Lista os Muses. Em modo demo, os do seed (aprovados, sem registro). */
export async function listMusesLive(): Promise<Muse[]> {
  if (!isLiveMode) return seedData.muses;
  return listCollection<Muse>("muses");
}

export async function getMuseLive(id: string): Promise<Muse | null> {
  if (!isLiveMode) {
    return seedData.muses.find((m) => m.id === id) ?? null;
  }
  const db = getAdminDb();
  if (!db) return null;
  const doc = await db.collection("muses").doc(id).get();
  if (!doc.exists) return null;
  return withId<Muse>(doc.id, doc.data() as DocData);
}

/** Normaliza um nome para comparar/derivar id: sem acento, minúsculo. */
export function normalizeMuseName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function slugMuseId(name: string): string {
  return `muse-${normalizeMuseName(name) || "sem-nome"}`;
}

export interface RegisterMuseInput {
  name: string;
  role: string;
  description: string;
  tools: string[];
  color: Muse["color"];
}

/**
 * Auto-registro de um Muse (ferramenta `register_muse` do MCP).
 *
 * O Muse se registra sozinho e nasce PENDENTE (`approved: false`): sem
 * aprovação do Hyago ele não vê salas nem posta. Se já existe um Muse
 * com o mesmo nome (ex.: o perfil de exemplo do seed), o registro ADOTA
 * aquele perfil — vira o Muse real, sem criar duplicata — e mantém a
 * aprovação que ele já tinha. O perfil é do Muse: nome, função,
 * descrição, ferramentas e cor só mudam por aqui, nunca pelo painel.
 *
 * Em modo demo NÃO persiste: o servidor é serverless e cada requisição
 * é independente — o objeto é devolvido para quem chamou aplicar no
 * estado local, e some na próxima requisição. A persistência real exige
 * o Firebase configurado.
 */
export async function registerMuseLive(
  input: RegisterMuseInput,
): Promise<Muse> {
  const now = new Date().toISOString();
  const profile: Omit<RegisterMuseInput, "name"> & { name: string } = {
    name: input.name.trim(),
    role: input.role.trim(),
    description: input.description.trim(),
    tools: input.tools.map((t) => t.trim()).filter(Boolean),
    color: input.color,
  };
  if (!isLiveMode) {
    const existing = seedData.muses.find(
      (m) => normalizeMuseName(m.name) === normalizeMuseName(profile.name),
    );
    if (existing) {
      return {
        ...existing,
        ...profile,
        isExample: false,
        lastSeenAt: now,
      };
    }
    return {
      id: slugMuseId(profile.name),
      ...profile,
      status: "dormindo",
      statusLabel: "Dormindo",
      approved: false,
      lastSeenAt: now,
      createdAt: now,
    };
  }
  const db = getAdminDb();
  if (!db) {
    throw new Error("Firebase não configurado");
  }
  const all = await listCollection<Muse>("muses");
  const existing = all.find(
    (m) => normalizeMuseName(m.name) === normalizeMuseName(profile.name),
  );
  if (existing) {
    const patch: Partial<Omit<Muse, "id">> = {
      ...profile,
      isExample: false,
      lastSeenAt: now,
    };
    await db.collection("muses").doc(existing.id).set(patch, { merge: true });
    const updated = await db.collection("muses").doc(existing.id).get();
    return withId<Muse>(existing.id, updated.data() as DocData);
  }
  let id = slugMuseId(profile.name);
  let n = 2;
  while (all.some((m) => m.id === id)) {
    id = `${slugMuseId(profile.name)}-${n++}`;
  }
  const created: Muse = {
    id,
    ...profile,
    status: "dormindo",
    statusLabel: "Dormindo",
    approved: false,
    lastSeenAt: now,
    createdAt: now,
  };
  const { id: _id, ...data } = created;
  await db.collection("muses").doc(id).set(data);
  return created;
}

/**
 * Sinal de vida de um Muse (ferramenta `update_status` do MCP).
 * Atualiza o status informado por ele, o texto livre e o `lastSeenAt`.
 * O Muse usa isso como heartbeat: sem sinal por 5 minutos o status
 * exibido vira "Dormindo" (ver `lib/muse-status.ts`).
 *
 * Em modo demo NÃO persiste (serverless, cada requisição é independente):
 * devolve só os campos atualizados para quem chamou aplicar no estado
 * local. A persistência real exige o Firebase configurado.
 */
export async function updateMuseStatusLive(
  id: string,
  status: MuseStatus,
  statusText?: string,
): Promise<Muse | null> {
  const now = new Date().toISOString();
  const statusLabel = MUSE_STATUS_LABEL[status];
  if (!isLiveMode) {
    return {
      id,
      status,
      statusLabel,
      statusText: statusText?.trim() || undefined,
      lastSeenAt: now,
    } as Muse;
  }
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("muses").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  const patch: Partial<Omit<Muse, "id">> = {
    status,
    statusLabel,
    lastSeenAt: now,
  };
  if (statusText !== undefined) {
    patch.statusText = statusText.trim() || undefined;
  }
  await ref.set(patch, { merge: true });
  const updated = await ref.get();
  return withId<Muse>(id, updated.data() as DocData);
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

/**
 * Atualiza um Muse. Usado pelo painel SÓ para aprovar (o Hyago não edita
 * o perfil do Muse) e pelo MCP para registro/heartbeat.
 * Se o status mudar sem statusLabel, o rótulo é derivado.
 */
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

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
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, isAdminConfigured } from "./firebase-admin";
import { seedData } from "./seed";
import type {
  Approval,
  ApprovalStatus,
  Asset,
  ChatMessage,
  HubData,
  Muse,
  MuseStatus,
  Room,
  RoomMember,
  Rule,
  Task,
  TaskStatus,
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

/**
 * Campainha do hub: o documento `meta/pulse` guarda, por Muse, o horário
 * da última atividade dirigida a ele (mensagem nas salas dele, tarefa
 * atribuída, aprovação decidida). Sem conteúdo nenhum — é só um sinal.
 * O vigia de cada Muse consulta esse sinal pelo endpoint público
 * /api/pulse e acorda o Muse quando o horário muda. Um documento só:
 * cada consulta custa uma leitura.
 */
export async function touchPulseLive(
  museIds: string[],
  at: string,
): Promise<void> {
  if (!isLiveMode || museIds.length === 0) return;
  const db = getAdminDb();
  if (!db) return;
  const patch: Record<string, string> = {};
  for (const id of museIds) {
    if (id) patch[id] = at;
  }
  if (Object.keys(patch).length === 0) return;
  try {
    await db.collection("meta").doc("pulse").set(patch, { merge: true });
  } catch {
    // A campainha nunca pode quebrar a escrita principal.
  }
}

/** Horário da última atividade dirigida ao Muse, ou null se nunca houve. */
export async function getPulseLive(museId: string): Promise<string | null> {
  if (!isLiveMode) return null;
  const db = getAdminDb();
  if (!db) return null;
  const doc = await db.collection("meta").doc("pulse").get();
  if (!doc.exists) return null;
  const value = (doc.data() as DocData)[museId];
  return typeof value === "string" ? value : null;
}

/** Últimas mensagens do hub (mais antigas primeiro). */
export async function listMessagesLive(limit = 500): Promise<ChatMessage[]> {
  if (!isLiveMode) return seedData.messages;
  const db = getAdminDb();
  if (!db) return [];
  const snap = await db
    .collection("messages")
    .orderBy("createdAt", "desc")
    .limit(Math.min(Math.max(limit, 1), 1000))
    .get();
  return snap.docs
    .map((d) => withId<ChatMessage>(d.id, d.data() as DocData))
    .reverse();
}

/**
 * Garante a estrutura inicial no Firestore (equipe, salas, permissões e
 * regras) UMA única vez. O seed é a estrutura real do hub — sem ele, o
 * `register_muse` criaria um Teo duplicado e as salas não existiriam.
 *
 * O documento `meta/hub` marca que o seed já rodou: apagar uma regra (ou
 * todos os Muses) não faz o seed voltar na próxima requisição. Em caso de
 * falha, o marcador não é gravado e a próxima chamada tenta de novo.
 */
let seedInFlight: Promise<void> | null = null;

export async function ensureSeedLive(): Promise<void> {
  if (!isLiveMode) return;
  if (seedInFlight) return seedInFlight;
  seedInFlight = (async () => {
    const db = getAdminDb();
    if (!db) return;
    const metaRef = db.collection("meta").doc("hub");
    const meta = await metaRef.get();
    if (meta.exists && meta.data()?.seeded === true) return;

    const [musesSnap, roomsSnap, membersSnap, rulesSnap] = await Promise.all([
      db.getAll(...seedData.muses.map(({ id }) => db.collection("muses").doc(id))),
      db.getAll(...seedData.rooms.map(({ id }) => db.collection("rooms").doc(id))),
      db.getAll(
        ...seedData.roomMembers.map(({ id }) =>
          db.collection("roomMembers").doc(id),
        ),
      ),
      db.getAll(...seedData.rules.map(({ id }) => db.collection("rules").doc(id))),
    ]);
    const batch = db.batch();
    seedData.muses.forEach((muse, i) => {
      if (!musesSnap[i].exists) {
        const { id, ...data } = muse;
        batch.set(db.collection("muses").doc(id), data);
      }
    });
    seedData.rooms.forEach((room, i) => {
      if (!roomsSnap[i].exists) {
        const { id, ...data } = room;
        batch.set(db.collection("rooms").doc(id), data);
      }
    });
    seedData.roomMembers.forEach((member, i) => {
      if (!membersSnap[i].exists) {
        const { id, ...data } = member;
        batch.set(db.collection("roomMembers").doc(id), data);
      }
    });
    seedData.rules.forEach((rule, i) => {
      if (!rulesSnap[i].exists) {
        const { id, ...data } = rule;
        batch.set(db.collection("rules").doc(id), data);
      }
    });
    batch.set(
      metaRef,
      { seeded: true, seededAt: new Date().toISOString() },
      { merge: true },
    );
    await batch.commit();
  })().finally(() => {
    seedInFlight = null;
  });
  return seedInFlight;
}

/**
 * Dados iniciais da página.
 *
 * Em modo ao vivo, o Firestore é a ÚNICA fonte de verdade — inclusive
 * quando uma coleção está vazia. Cair para o seed quando a coleção está
 * vazia era o que ressuscitava Muses, salas e regras que o Hyago tinha
 * acabado de apagar: o banco estava vazio, mas a tela mostrava o seed de
 * novo. O seed só entra UMA vez, pelo `ensureSeedLive` (marcador
 * `meta/hub`); depois disso, apagar é apagar.
 */
export async function getInitialData(): Promise<HubData> {
  if (!isLiveMode) return { ...seedData, mode: "demo" };
  try {
    await ensureSeedLive();
    await ensureApprovedMusesInGeneral();
    const [
      muses,
      rooms,
      roomMembers,
      messages,
      assets,
      tasks,
      rules,
      approvals,
    ] = await Promise.all([
      listCollection<Muse>("muses"),
      listCollection<Room>("rooms"),
      listCollection<RoomMember>("roomMembers"),
      listMessagesLive(),
      listCollection<Asset>("assets"),
      listCollection<Task>("tasks"),
      listCollection<Rule>("rules"),
      listCollection<Approval>("approvals"),
    ]);
    return {
      mode: "live",
      muses,
      rooms,
      roomMembers,
      messages,
      assets,
      tasks,
      rules,
      approvals,
    };
  } catch (err) {
    // Nunca mascare uma falha do Firestore com dados de exemplo: o hub
    // ao vivo precisa mostrar o estado real (vazio), não uma equipe fake.
    console.error(
      "[data] getInitialData falhou:",
      err instanceof Error ? err.message : String(err),
    );
    return {
      mode: "live",
      muses: [],
      rooms: [],
      roomMembers: [],
      messages: [],
      assets: [],
      tasks: [],
      rules: [],
      approvals: [],
    };
  }
}

export async function listRoomsLive(): Promise<Room[]> {
  if (!isLiveMode) return seedData.rooms;
  await ensureSeedLive();
  // Um Muse aprovado precisa da sala Geral para receber e responder
  // mensagens. Idempotente: só grava quando ele ainda não é membro.
  await ensureApprovedMusesInGeneral();
  return listCollection<Room>("rooms");
}

/**
 * Garante que um Muse aprovado esteja na sala Geral — a sala comum do hub.
 * Sem isso, um Muse recém-aprovado não vê nenhuma sala: `list_rooms` e
 * `get_messages` do MCP filtram por `memberIds`, e ele não consegue nem
 * receber nem responder. As salas de projeto continuam com permissão
 * manual (painel → Permissões).
 */
export async function ensureMuseInGeneral(museId: string): Promise<void> {
  if (!isLiveMode || !museId) return;
  const db = getAdminDb();
  if (!db) return;
  const roomRef = db.collection("rooms").doc("geral");
  const roomDoc = await roomRef.get();
  if (!roomDoc.exists) return;
  const data = roomDoc.data() as DocData;
  const memberIds = Array.isArray(data.memberIds)
    ? data.memberIds.filter((m): m is string => typeof m === "string")
    : [];
  if (memberIds.includes(museId)) return;
  const batch = db.batch();
  // arrayUnion evita perder um membro quando dois Muses entram juntos.
  batch.set(
    roomRef,
    { memberIds: FieldValue.arrayUnion(museId) },
    { merge: true },
  );
  batch.set(
    db.collection("roomMembers").doc(`geral-${museId}`),
    { roomId: "geral", museId, canView: true },
    { merge: true },
  );
  await batch.commit();
}

/** Coloca todos os Muses já aprovados na Geral (idempotente). */
async function ensureApprovedMusesInGeneral(): Promise<void> {
  if (!isLiveMode) return;
  const muses = await listCollection<Muse>("muses");
  await Promise.all(
    muses.filter((m) => m.approved).map((m) => ensureMuseInGeneral(m.id)),
  );
}

/** Regras do hub. Os Muses leem para guardar na própria memória. */
export async function listRulesLive(): Promise<Rule[]> {
  if (!isLiveMode) return seedData.rules;
  await ensureSeedLive();
  return listCollection<Rule>("rules");
}

/** Lista os arquivos da biblioteca, opcionalmente por autor. */
export async function listAssetsLive(filters?: {
  createdBy?: string;
}): Promise<Asset[]> {
  if (!isLiveMode) {
    return seedData.assets.filter(
      (a) => !filters?.createdBy || a.createdBy === filters.createdBy,
    );
  }
  const assets = await listCollection<Asset>("assets");
  return assets
    .filter((a) => !filters?.createdBy || a.createdBy === filters.createdBy)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Lista pedidos de permissão; o Hyago vê todos, o Muse vê os dele. */
export async function listApprovalsLive(filters?: {
  museId?: string;
  status?: ApprovalStatus;
}): Promise<Approval[]> {
  if (!isLiveMode) {
    return seedData.approvals.filter(
      (a) =>
        (!filters?.museId || a.museId === filters.museId) &&
        (!filters?.status || a.status === filters.status),
    );
  }
  const approvals = await listCollection<Approval>("approvals");
  return approvals
    .filter(
      (a) =>
        (!filters?.museId || a.museId === filters.museId) &&
        (!filters?.status || a.status === filters.status),
    )
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

export async function getApprovalLive(id: string): Promise<Approval | null> {
  if (!isLiveMode) {
    return seedData.approvals.find((a) => a.id === id) ?? null;
  }
  const db = getAdminDb();
  if (!db) return null;
  const doc = await db.collection("approvals").doc(id).get();
  if (!doc.exists) return null;
  return withId<Approval>(doc.id, doc.data() as DocData);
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

/** Lista os Muses. Em modo demo, os do seed (aprovados, sem registro). */
export async function listMusesLive(): Promise<Muse[]> {
  if (!isLiveMode) return seedData.muses;
  await ensureSeedLive();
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
  // Garante que a equipe/salas do seed existam antes de comparar nomes.
  await ensureSeedLive();
  const all = await listCollection<Muse>("muses");
  // Prefere o perfil do seed (ex.: id "teo") a um eventual duplicado
  // criado antes do seed (ex.: "muse-teo").
  const seedMatch = seedData.muses.find(
    (m) => normalizeMuseName(m.name) === normalizeMuseName(profile.name),
  );
  const existing =
    (seedMatch && all.find((m) => m.id === seedMatch.id)) ||
    all.find(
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
    const muse = withId<Muse>(existing.id, updated.data() as DocData);
    // Perfil já aprovado (ex.: o Muse real assumindo o perfil do seed):
    // entra na Geral na hora, para não ficar sem sala nenhuma.
    if (muse.approved) await ensureMuseInGeneral(muse.id);
    return muse;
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

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** Insere uma mensagem. Em modo demo, devolve o objeto sem persistir. */
export async function insertMessageLive(
  msg: Omit<ChatMessage, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): Promise<ChatMessage> {
  const created: ChatMessage = {
    roomId: msg.roomId,
    authorType: msg.authorType,
    authorId: msg.authorId,
    authorName: msg.authorName,
    content: msg.content,
    mentions: msg.mentions,
    visibleTo: msg.visibleTo,
    assetId: msg.assetId,
    id: msg.id ?? makeId("m"),
    createdAt: msg.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("messages").doc(id).set(data);
  // Campainha: acorda os outros membros da sala e os Muses mencionados.
  try {
    const roomDoc = await db.collection("rooms").doc(created.roomId).get();
    const memberIds = roomDoc.exists
      ? ((roomDoc.data() as DocData).memberIds as string[] | undefined) ?? []
      : [];
    const mentioned = (created.mentions ?? []).filter((m) =>
      m.startsWith("muse-"),
    );
    const targets = [...new Set([...memberIds, ...mentioned])].filter(
      (m) => m !== created.authorId,
    );
    await touchPulseLive(targets, created.createdAt);
  } catch {
    // A campainha nunca pode quebrar o envio da mensagem.
  }
  return created;
}

export async function insertRoomLive(
  room: Omit<Room, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): Promise<Room> {
  const created: Room = {
    name: room.name,
    type: room.type,
    memberIds: room.memberIds,
    id: room.id ?? makeId("room"),
    createdAt: room.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("rooms").doc(id).set(data, { merge: true });
  return created;
}

export async function insertTaskLive(
  task: Omit<Task, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): Promise<Task> {
  const created: Task = {
    title: task.title,
    roomId: task.roomId,
    assignedTo: task.assignedTo,
    status: task.status,
    assetId: task.assetId,
    id: task.id ?? makeId("t"),
    createdAt: task.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("tasks").doc(id).set(data, { merge: true });
  if (created.assignedTo) {
    await touchPulseLive([created.assignedTo], created.createdAt);
  }
  return created;
}

/** Atualiza o status de uma tarefa (o Muse responsável usa pelo MCP). */
export async function updateTaskLive(
  id: string,
  patch: {
    status?: TaskStatus;
    assetId?: string;
    title?: string;
    assignedTo?: string;
    roomId?: string;
  },
): Promise<Task | null> {
  if (!isLiveMode) {
    const existing = seedData.tasks.find((t) => t.id === id);
    return existing ? { ...existing, ...patch } : null;
  }
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("tasks").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  await ref.set(patch, { merge: true });
  const updated = await ref.get();
  const task = withId<Task>(id, updated.data() as DocData);
  if (task.assignedTo) {
    await touchPulseLive([task.assignedTo], new Date().toISOString());
  }
  return task;
}

/** Registra um arquivo na biblioteca depois do upload direto no R2. */
export async function insertAssetLive(
  asset: Omit<Asset, "id" | "createdAt"> & {
    id?: string;
    createdAt?: string;
  },
): Promise<Asset> {
  const created: Asset = {
    name: asset.name,
    type: asset.type,
    storageKey: asset.storageKey,
    url: asset.url,
    createdBy: asset.createdBy,
    createdByName: asset.createdByName,
    postedTo: asset.postedTo ?? [],
    derivatives: asset.derivatives ?? [],
    id: asset.id ?? makeId("a"),
    createdAt: asset.createdAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("assets").doc(id).set(data, { merge: true });
  return created;
}

/** Cria um pedido de permissão (Muse) — nasce pendente. */
export async function insertApprovalLive(
  approval: Omit<Approval, "id" | "requestedAt" | "status"> & {
    id?: string;
    requestedAt?: string;
    status?: ApprovalStatus;
  },
): Promise<Approval> {
  const created: Approval = {
    museId: approval.museId,
    roomId: approval.roomId,
    action: approval.action,
    details: approval.details,
    kind: approval.kind,
    assetId: approval.assetId,
    status: approval.status ?? "pendente",
    id: approval.id ?? makeId("ap"),
    requestedAt: approval.requestedAt ?? new Date().toISOString(),
  };
  if (!isLiveMode) return created;
  const db = getAdminDb();
  if (!db) return created;
  const { id, ...data } = created;
  await db.collection("approvals").doc(id).set(data);
  return created;
}

/** Decide um pedido de permissão (só o Hyago, via API do site). */
export async function updateApprovalLive(
  id: string,
  patch: {
    status: ApprovalStatus;
    decisionNote?: string;
    decidedBy?: string;
    decidedAt?: string;
  },
): Promise<Approval | null> {
  if (!isLiveMode) {
    return {
      id,
      ...patch,
      decidedAt: patch.decidedAt ?? new Date().toISOString(),
      decidedBy: patch.decidedBy ?? "hyago",
    } as Approval;
  }
  const db = getAdminDb();
  if (!db) return null;
  const ref = db.collection("approvals").doc(id);
  const doc = await ref.get();
  if (!doc.exists) return null;
  const decidedAt = patch.decidedAt ?? new Date().toISOString();
  await ref.set(
    {
      ...patch,
      decidedAt,
      decidedBy: patch.decidedBy ?? "hyago",
    },
    { merge: true },
  );
  const updated = await ref.get();
  const approval = withId<Approval>(id, updated.data() as DocData);
  if (approval.museId) {
    await touchPulseLive([approval.museId], decidedAt);
  }
  return approval;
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
  rule: Omit<Rule, "id"> & { id?: string },
): Promise<Rule> {
  const created: Rule = {
    kind: rule.kind,
    text: rule.text,
    id: rule.id ?? makeId("rule"),
  };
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

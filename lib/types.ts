// Tipos centrais da Central dos Muses.
// O hub é um CHAT por salas (não um painel): as conversas, as menções e os
// arquivos vivem nestes modelos. A regra de visibilidade (@muse só é visto
// pelo destinatário) é aplicada em `visibleTo` e filtrada na UI e no MCP.

export type MuseStatus = "trabalhando" | "processando" | "dormindo";

export interface Muse {
  id: string;
  name: string;
  role: string;
  /** Cor do Muse no chat, como no esboço: Teo rosa, Lu azul, Mídia cinza. */
  color: "rosa" | "azul" | "cinza";
  status: MuseStatus;
  statusLabel: string;
  tools: string[];
  description: string;
  /**
   * Perfil de exemplo (não é um Muse real conectado). O Muse de mídia
   * do seed é um exemplo: a vaga existe, mas ninguém ocupa ela ainda.
   */
  isExample?: boolean;
}

export type RoomType = "geral" | "projeto" | "dm";

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  /** Ids dos Muses que podem entrar e ver as mensagens desta sala. */
  memberIds: string[];
  createdAt: string;
}

/** Associação sala <-> Muse (coleção `roomMembers` no Firestore). */
export interface RoomMember {
  id: string;
  roomId: string;
  museId: string;
  canView: boolean;
}

export type AuthorType = "hyago" | "muse" | "sistema";

export interface ChatMessage {
  id: string;
  roomId: string;
  authorType: AuthorType;
  /** "hyago" ou o id do Muse autor. */
  authorId: string;
  authorName: string;
  content: string;
  /** Menções usadas na mensagem: ids de Muses, "todos", "status" ou salas. */
  mentions: string[];
  /**
   * Regra de visibilidade: "all" = todos veem. Lista de ids = só esses
   * Muses (e o Hyago) veem. É assim que "@muse só é visto pelo destinatário".
   */
  visibleTo: string[] | "all";
  assetId?: string;
  createdAt: string;
}

export type AssetType = "video" | "imagem" | "audio" | "documento";

export interface AssetDerivative {
  label: string;
  detail: string;
}

export interface Asset {
  id: string;
  name: string;
  type: AssetType;
  /** Caminho do arquivo no storage (R2). */
  storageKey: string;
  url?: string;
  /** Id do Muse criador ou "hyago". */
  createdBy: string;
  createdByName: string;
  /** Onde o arquivo já foi postado. Ex.: ["Instagram @reithomato"]. */
  postedTo: string[];
  /** O que foi extraído do arquivo: transcrição, legenda, thumbnail... */
  derivatives: AssetDerivative[];
  createdAt: string;
}

export type TaskStatus =
  | "a_fazer"
  | "fazendo"
  | "aguardando_aprovacao"
  | "concluida"
  | "postada";

export interface Task {
  id: string;
  title: string;
  roomId: string;
  assignedTo: string;
  status: TaskStatus;
  assetId?: string;
  createdAt: string;
}

export interface Rule {
  id: string;
  kind: "pode" | "nao_pode";
  text: string;
}

/** Quem está olhando o hub agora: o Hyago ou um dos Muses. */
export type Persona = string; // "hyago" ou id de um Muse

export interface HubData {
  mode: "demo" | "live";
  muses: Muse[];
  rooms: Room[];
  roomMembers: RoomMember[];
  messages: ChatMessage[];
  assets: Asset[];
  tasks: Task[];
  rules: Rule[];
}

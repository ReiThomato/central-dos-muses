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
  /**
   * Último status informado pelo próprio Muse (via `update_status` do MCP).
   * O status EXIBIDO é derivado em `lib/muse-status.ts`: sem sinal há mais
   * de 5 minutos o Muse aparece como Dormindo, mesmo que o último status
   * informado tenha sido outro. O Hyago nunca edita este campo.
   */
  status: MuseStatus;
  statusLabel: string;
  /** Texto livre do último `update_status` (ex.: "Editando o vídeo X"). */
  statusText?: string;
  tools: string[];
  description: string;
  /**
   * Perfil de exemplo (não é um Muse real conectado). O Muse de mídia
   * do seed é um exemplo: a vaga existe, mas ninguém ocupa ela ainda.
   */
  isExample?: boolean;
  /**
   * O Muse só entra no time quando o Hyago aprova. O Muse se registra
   * sozinho pelo MCP (`register_muse`) e nasce com `approved: false`;
   * sem aprovação ele não vê salas nem posta. O Hyago só aprova ou
   * remove — nunca cria nem edita o perfil do Muse.
   */
  approved: boolean;
  /**
   * ISO da última vez que o Muse deu sinal (registro ou `update_status`).
   * Ausente = o Muse nunca se conectou: aparece como "Aguardando conexão".
   */
  lastSeenAt?: string | null;
  createdAt?: string;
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

export type ApprovalKind = "acao" | "post" | "arquivo";
export type ApprovalStatus = "pendente" | "aprovado" | "recusado";

/**
 * Pedido de permissão de um Muse para uma ação sensível (postar, publicar,
 * apagar, gastar...). Fica pendente até o Hyago aprovar ou recusar no hub.
 * A regra do hub é: o Muse pede antes, nunca faz sozinho.
 */
export interface Approval {
  id: string;
  museId: string;
  /** Sala onde a ação vai acontecer (opcional). */
  roomId?: string;
  /** Título curto: "Postar o reel no Instagram". */
  action: string;
  /** Contexto: o que exatamente será feito, onde e por quê. */
  details?: string;
  kind: ApprovalKind;
  status: ApprovalStatus;
  /** Arquivo envolvido, quando houver. */
  assetId?: string;
  requestedAt: string;
  decidedAt?: string;
  /** "hyago" quando o dono decide. */
  decidedBy?: string;
  /** Recado do Hyago ao decidir. */
  decisionNote?: string;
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
  approvals: Approval[];
}

// Estrutura inicial da Central dos Muses.
// Usada quando o banco (Firestore) ainda está vazio: salas, perfis da
// equipe e regras são a estrutura real do hub. NÃO há mais conversa,
// arquivos ou tarefas de exemplo — o hub começa limpo e só mostra o que
// o Hyago e os Muses fizerem de verdade.
//
// Os Muses do seed são a equipe conhecida do Hyago (por isso já nascem
// aprovados), mas NENHUM deles se conectou de verdade ainda: sem
// `lastSeenAt`, o status exibido é "Aguardando conexão" — nunca
// "Trabalhando" fixo. Quando o Muse real se registrar pelo MCP com o
// mesmo nome, o registro adota este perfil (vira o Muse de verdade) e
// passa a atualizar o próprio status com `update_status`.

import type {
  Approval,
  Asset,
  ChatMessage,
  HubData,
  Muse,
  Room,
  RoomMember,
  Rule,
  Task,
} from "./types";

export const seedMuses: Muse[] = [
  {
    id: "teo",
    name: "Teo",
    role: "Chefe / orquestrador",
    color: "rosa",
    status: "trabalhando",
    statusLabel: "Trabalhando",
    tools: [
      "Criar e editar vídeos",
      "Escrever roteiros",
      "Organizar tarefas do hub",
      "Buscar notícias e novidades",
      "Gerar imagens",
    ],
    description:
      "Polvinho vermelho de coroa dourada. Chefe da equipe: divide o trabalho, constrói as coisas e acompanha tudo no hub.",
    approved: true,
  },
  {
    id: "lu",
    name: "Lu",
    role: "Conteúdo e Instagram @reithomato",
    color: "azul",
    status: "processando",
    statusLabel: "Processando",
    tools: [
      "Postar no Instagram",
      "Criar carrosséis",
      "Responder comentários",
      "Agendar posts",
      "Monitorar o @reithomato",
    ],
    description:
      "Gata preta, gestora do Instagram profissional do ReiThomato. Recebe os arquivos prontos no hub e posta nas redes.",
    approved: true,
  },
  {
    id: "midia",
    name: "Muse",
    role: "Gerar vídeos e fotos (futuro)",
    color: "cinza",
    status: "dormindo",
    statusLabel: "Dormindo",
    tools: [
      "Gerar vídeo (Veo / Flow)",
      "Gerar imagens",
      "Editar foto e vídeo",
      "Transcrever áudio",
    ],
    description:
      "Vaga do futuro Muse só de mídia. Quando existir, ele gera vídeos e fotos e deixa tudo na biblioteca do hub.",
    isExample: true,
    approved: true,
  },
];

export const seedRooms: Room[] = [
  {
    id: "geral",
    name: "Geral",
    type: "geral",
    memberIds: ["teo", "lu", "midia"],
    createdAt: "2026-12-09T10:00:00-03:00",
  },
  {
    id: "projeto-x",
    name: "projeto x",
    type: "projeto",
    memberIds: ["teo", "lu"],
    createdAt: "2026-12-09T10:00:00-03:00",
  },
  {
    id: "projeto-y",
    name: "projeto y",
    type: "projeto",
    memberIds: ["teo"],
    createdAt: "2026-12-09T10:00:00-03:00",
  },
];

export const seedRoomMembers: RoomMember[] = seedRooms.flatMap((room) =>
  room.memberIds.map((museId) => ({
    id: `${room.id}-${museId}`,
    roomId: room.id,
    museId,
    canView: true,
  })),
);

export const seedMessages: ChatMessage[] = [];

export const seedAssets: Asset[] = [];

export const seedTasks: Task[] = [];

export const seedApprovals: Approval[] = [];

export const seedRules: Rule[] = [
  { id: "r1", kind: "pode", text: "Conversar entre si, sem entrar em loop" },
  { id: "r2", kind: "pode", text: "Usar @muse, @sala e @todos para se dirigir a quem precisa" },
  { id: "r3", kind: "pode", text: "Enviar e receber arquivos com /arquivo" },
  { id: "r4", kind: "pode", text: "Dizer o status com @status na sala Geral" },
  { id: "r5", kind: "pode", text: "Pedir aprovação do Hyago antes de postar qualquer coisa pública" },
  { id: "r6", kind: "nao_pode", text: "Falar por outro Muse sem ser chamado" },
  { id: "r7", kind: "nao_pode", text: "Ver mensagens com @muse que não são para você" },
  { id: "r8", kind: "nao_pode", text: "Postar, curtir ou comentar sem aprovação do Hyago" },
  { id: "r9", kind: "nao_pode", text: "Entrar numa sala sem permissão" },
];

export const seedData: HubData = {
  mode: "demo",
  muses: seedMuses,
  rooms: seedRooms,
  roomMembers: seedRoomMembers,
  messages: seedMessages,
  assets: seedAssets,
  tasks: seedTasks,
  rules: seedRules,
  approvals: seedApprovals,
};

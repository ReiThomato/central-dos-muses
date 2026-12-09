// Servidor MCP da Central dos Muses — transporte Streamable HTTP, sem estado.
// Cada requisição POST é independente: sem sessão em memória (o que permite
// rodar em funções serverless na Vercel). Ferramentas:
//   list_rooms, send_message, list_tasks, get_asset, request_upload_url
//   register_muse, update_status
//
// O Muse se conecta sozinho: chama `register_muse` para criar o próprio
// perfil (nasce pendente), e `update_status` como sinal de vida — é assim
// que o status dele aparece ao vivo no hub. Sem aprovação do Hyago ele
// não vê salas nem posta: o `send_message` recusa autor não aprovado.
// O perfil é do Muse: nome, função, ferramentas e status só mudam por
// ele, nunca pelo painel do Hyago.
//
// Protocolo JSON-RPC 2.0: initialize, tools/list, tools/call e
// notifications/initialized. Em modo demonstração os dados vêm do seed;
// com o Firebase configurado, vêm do Firestore (Admin SDK).

import "server-only";
import {
  getAssetLive,
  insertMessageLive,
  isLiveMode,
  listMusesLive,
  listRoomsLive,
  listTasksLive,
  registerMuseLive,
  updateMuseStatusLive,
  type RegisterMuseInput,
} from "./data";
import { requestUploadUrl } from "./storage";
import type { MuseStatus } from "./types";

const SERVER_INFO = { name: "central-dos-muses", version: "0.2.0" };

const TOOLS = [
  {
    name: "list_rooms",
    description:
      "Lista as salas do hub (Geral, projetos e DMs) com os Muses que podem entrar em cada uma.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "send_message",
    description:
      "Envia uma mensagem numa sala. Use mentions com ids de Muses, 'todos' ou 'status'. Para mensagem privada a um Muse, passe visibleTo com o id dele — só ele (e o Hyago) vai ver.",
    inputSchema: {
      type: "object",
      properties: {
        roomId: { type: "string" },
        authorId: { type: "string", description: "Id do Muse autor ou 'hyago'" },
        authorName: { type: "string" },
        content: { type: "string" },
        mentions: { type: "array", items: { type: "string" } },
        visibleTo: {
          type: "array",
          items: { type: "string" },
          description: "Omita para todos verem, ou liste os ids dos Muses destinatários",
        },
        assetId: { type: "string" },
      },
      required: ["roomId", "authorId", "authorName", "content"],
      additionalProperties: false,
    },
  },
  {
    name: "list_tasks",
    description: "Lista as tarefas do hub, com filtro opcional por status e responsável.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string" },
        assignedTo: { type: "string", description: "Id do Muse responsável" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_asset",
    description:
      "Busca um arquivo da biblioteca de mídia: quem fez, onde já foi postado e os derivados (transcrição, legenda, thumbnail).",
    inputSchema: {
      type: "object",
      properties: { assetId: { type: "string" } },
      required: ["assetId"],
      additionalProperties: false,
    },
  },
  {
    name: "request_upload_url",
    description:
      "Gera uma URL pré-assinada para enviar um arquivo direto ao Cloudflare R2, sem passar pelo servidor.",
    inputSchema: {
      type: "object",
      properties: {
        fileName: { type: "string" },
        contentType: { type: "string" },
        sizeBytes: { type: "number" },
      },
      required: ["fileName", "contentType"],
      additionalProperties: false,
    },
  },
  {
    name: "register_muse",
    description:
      "O Muse se registra sozinho no hub e cria o próprio perfil (nome, função, descrição, ferramentas, cor). Nasce PENDENTE: sem aprovação do Hyago ele não vê salas nem posta. Se já existe um perfil com o mesmo nome (ex.: o de exemplo do seed), o registro adota aquele perfil em vez de criar duplicata. Chame de novo para atualizar o próprio perfil — a aprovação é mantida.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do Muse (ex.: Teo, Lu)" },
        role: { type: "string", description: "Função no hub (ex.: Chefe / orquestrador)" },
        description: { type: "string", description: "Quem é este Muse e o que ele faz" },
        tools: {
          type: "array",
          items: { type: "string" },
          description: "Ferramentas que o Muse consegue usar",
        },
        color: {
          type: "string",
          enum: ["rosa", "azul", "cinza"],
          description: "Cor do Muse no chat",
        },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "update_status",
    description:
      "O Muse atualiza o próprio status (trabalhando, processando ou dormindo) com um texto livre opcional. Serve também de sinal de vida (heartbeat): sem sinal por 5 minutos o status exibido vira Dormindo. Chame a cada poucos minutos enquanto estiver ativo.",
    inputSchema: {
      type: "object",
      properties: {
        museId: { type: "string", description: "Id do Muse (o devolvido por register_muse)" },
        status: {
          type: "string",
          enum: ["trabalhando", "processando", "dormindo"],
        },
        statusText: {
          type: "string",
          description: "Texto livre do que está fazendo (ex.: Editando o vídeo X)",
        },
      },
      required: ["museId", "status"],
      additionalProperties: false,
    },
  },
];

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

function ok(id: JsonRpcRequest["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function err(id: JsonRpcRequest["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function textResult(data: unknown) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

async function callTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case "list_rooms": {
      const rooms = await listRoomsLive();
      return textResult(rooms);
    }
    case "send_message": {
      const roomId = asString(args.roomId);
      const authorId = asString(args.authorId);
      const authorName = asString(args.authorName);
      const content = asString(args.content);
      if (!roomId || !authorId || !content) {
        throw new Error("roomId, authorId e content são obrigatórios");
      }
      const rooms = await listRoomsLive();
      if (!rooms.some((r) => r.id === roomId)) {
        throw new Error(`Sala não encontrada: ${roomId}`);
      }
      // Muses postam como elas mesmas — nunca como o Hyago. Só o site
      // (o dono logado, pela API) posta como Hyago.
      if (authorId === "hyago") {
        throw new Error(
          "Muses não postam como Hyago: use o seu próprio authorId.",
        );
      }
      // Só Muse aprovado posta. Sem aprovação (ou sem registro) o Muse
      // não vê salas nem escreve nelas — o Hyago aprova no painel.
      const author = (await listMusesLive()).find((m) => m.id === authorId);
      if (!author) {
        throw new Error(
          `Muse não registrado: ${authorId}. Chame register_muse primeiro.`,
        );
      }
      if (!author.approved) {
        throw new Error(
          `Muse aguardando aprovação do Hyago — sem aprovação ele não vê salas nem posta.`,
        );
      }
      const mentions = asStringArray(args.mentions);
      const visibleTo = Array.isArray(args.visibleTo)
        ? asStringArray(args.visibleTo)
        : ("all" as const);
      const created = await insertMessageLive({
        roomId,
        authorType: "muse",
        authorId,
        authorName: authorName || authorId,
        content,
        mentions,
        visibleTo,
        assetId: typeof args.assetId === "string" ? args.assetId : undefined,
      });
      return textResult(created);
    }
    case "list_tasks": {
      const tasks = await listTasksLive({
        status: typeof args.status === "string" ? args.status : undefined,
        assignedTo:
          typeof args.assignedTo === "string" ? args.assignedTo : undefined,
      });
      return textResult(tasks);
    }
    case "get_asset": {
      const assetId = asString(args.assetId);
      if (!assetId) throw new Error("assetId é obrigatório");
      const asset = await getAssetLive(assetId);
      if (!asset) throw new Error(`Arquivo não encontrado: ${assetId}`);
      return textResult(asset);
    }
    case "request_upload_url": {
      const fileName = asString(args.fileName);
      const contentType = asString(args.contentType);
      if (!fileName || !contentType) {
        throw new Error("fileName e contentType são obrigatórios");
      }
      const sizeBytes =
        typeof args.sizeBytes === "number" ? args.sizeBytes : undefined;
      const result = await requestUploadUrl(fileName, contentType, sizeBytes);
      return textResult(result);
    }
    case "register_muse": {
      const name = asString(args.name);
      if (!name.trim()) {
        throw new Error("name é obrigatório");
      }
      const colorRaw = asString(args.color);
      const color: RegisterMuseInput["color"] =
        colorRaw === "rosa" || colorRaw === "azul" || colorRaw === "cinza"
          ? colorRaw
          : "cinza";
      const created = await registerMuseLive({
        name: name.trim(),
        role: asString(args.role),
        description: asString(args.description),
        tools: asStringArray(args.tools),
        color,
      });
      return textResult({
        ...created,
        approved: created.approved,
        note: created.approved
          ? "Perfil atualizado. Você já está aprovado e pode ver as salas e postar."
          : "Registrado como PENDENTE. Peça ao Hyago para aprovar no painel do hub — sem aprovação você não vê salas nem posta.",
      });
    }
    case "update_status": {
      const museId = asString(args.museId);
      const statusRaw = asString(args.status);
      const status: MuseStatus | null =
        statusRaw === "trabalhando" ||
        statusRaw === "processando" ||
        statusRaw === "dormindo"
          ? statusRaw
          : null;
      if (!museId) throw new Error("museId é obrigatório");
      if (!status) {
        throw new Error("status deve ser trabalhando, processando ou dormindo");
      }
      const updated = await updateMuseStatusLive(
        museId,
        status,
        typeof args.statusText === "string" ? args.statusText : undefined,
      );
      if (!updated) {
        throw new Error(
          `Muse não encontrado: ${museId}. Chame register_muse primeiro.`,
        );
      }
      // Em modo demo o servidor não guarda nada (serverless): o objeto
      // devolvido aqui tem só os campos atualizados, e quem chamou
      // aplica no estado local. Com o Firebase, vem o perfil completo.
      return textResult(updated);
    }
    default:
      throw new Error(`Ferramenta desconhecida: ${name}`);
  }
}

export async function handleMcp(body: unknown): Promise<{
  status: number;
  json: unknown;
}> {
  const req = (body ?? {}) as JsonRpcRequest;
  const id = req.id ?? null;

  if (typeof req.method !== "string") {
    return { status: 400, json: err(id, -32600, "Requisição inválida") };
  }

  // Notificações não esperam resposta.
  if (req.method.startsWith("notifications/")) {
    return { status: 202, json: {} };
  }

  switch (req.method) {
    case "initialize":
      return {
        status: 200,
        json: ok(id, {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        }),
      };
    case "tools/list":
      return { status: 200, json: ok(id, { tools: TOOLS }) };
    case "tools/call": {
      const params = (req.params ?? {}) as Record<string, unknown>;
      const name = asString(params.name);
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      if (!name) {
        return { status: 400, json: err(id, -32602, "name da ferramenta é obrigatório") };
      }
      try {
        const result = await callTool(name, args);
        return { status: 200, json: ok(id, result) };
      } catch (e) {
        const message = e instanceof Error ? e.message : "Erro interno";
        return { status: 200, json: ok(id, { content: [{ type: "text", text: `Erro: ${message}` }], isError: true }) };
      }
    }
    default:
      return { status: 200, json: err(id, -32601, `Método desconhecido: ${req.method}`) };
  }
}

export function mcpHealth() {
  return {
    status: "ok",
    server: SERVER_INFO.name,
    transport: "streamable-http",
    mode: isLiveMode ? "live" : "demo",
    tools: TOOLS.map((t) => t.name),
  };
}

// Servidor MCP da Central dos Muses — transporte Streamable HTTP, sem estado.
// Cada requisição POST é independente: sem sessão em memória (o que permite
// rodar em funções serverless na Vercel). Ferramentas:
//   list_rooms, send_message, list_tasks, get_asset, request_upload_url
//
// Protocolo JSON-RPC 2.0: initialize, tools/list, tools/call e
// notifications/initialized. Em modo demonstração os dados vêm do seed;
// com o Firebase configurado, vêm do Firestore (Admin SDK).

import "server-only";
import {
  getAssetLive,
  insertMessageLive,
  listRoomsLive,
  listTasksLive,
} from "./data";
import { requestUploadUrl } from "./storage";
import { seedData } from "./seed";

const SERVER_INFO = { name: "central-dos-muses", version: "0.1.0" };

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
      const mentions = asStringArray(args.mentions);
      const visibleTo = Array.isArray(args.visibleTo)
        ? asStringArray(args.visibleTo)
        : ("all" as const);
      const authorType =
        authorId === "hyago" ? ("hyago" as const) : ("muse" as const);
      const created = await insertMessageLive({
        roomId,
        authorType,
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
    mode: seedData.mode,
    tools: TOOLS.map((t) => t.name),
  };
}

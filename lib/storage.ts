// Abstração de storage dos arquivos do hub.
// REGRA: os arquivos ficam no Cloudflare R2, NÃO no Firebase Storage
// (o Storage do Firebase não entra no plano Spark sem Blaze/cartão).
// O upload é direto por URL pré-assinada: o arquivo nunca passa pelo
// servidor Next.js — o navegador (ou o Muse) envia direto para o R2.

import "server-only";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const isR2Configured = Boolean(
  process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET,
);

export interface UploadUrlResult {
  /** URL pré-assinada (PUT) válida por `expiresInSeconds` segundos. */
  uploadUrl: string;
  /** URL pública para baixar/ver o arquivo depois do upload. */
  publicUrl: string;
  /** Caminho do arquivo dentro do bucket. */
  storageKey: string;
  /** true quando o R2 não está configurado (modo demonstração). */
  demo: boolean;
  expiresInSeconds: number;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 120);
}

function getR2Client(): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    },
  });
}

/**
 * Gera uma URL pré-assinada de upload (PUT) para um arquivo.
 * O chamador faz o PUT direto no R2 com o Content-Type informado.
 */
export async function requestUploadUrl(
  fileName: string,
  contentType: string,
  sizeBytes?: number,
): Promise<UploadUrlResult> {
  const MAX_BYTES = 500 * 1024 * 1024; // 500 MB por arquivo
  if (sizeBytes && sizeBytes > MAX_BYTES) {
    throw new Error("Arquivo maior que o limite de 500 MB");
  }
  const key = `hub/${Date.now()}-${sanitizeFileName(fileName)}`;
  const expiresInSeconds = 3600;

  if (!isR2Configured) {
    // Modo demonstração: não há R2 — devolve URLs falsas e marca demo: true.
    return {
      uploadUrl: `https://exemplo.invalid/upload/${key}`,
      publicUrl: `https://exemplo.invalid/${key}`,
      storageKey: key,
      demo: true,
      expiresInSeconds,
    };
  }

  const bucket = process.env.R2_BUCKET as string;
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType || "application/octet-stream",
  });
  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: expiresInSeconds,
  });
  const base = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
  const publicUrl = base
    ? `${base}/${key}`
    : `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${bucket}/${key}`;

  return { uploadUrl, publicUrl, storageKey: key, demo: false, expiresInSeconds };
}

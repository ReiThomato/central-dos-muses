// Biblioteca de mídia: cada arquivo carrega quem fez, onde já foi
// postado e os derivados (transcrição, legenda, thumbnail).
// Os arquivos ficam no Cloudflare R2; aqui só vivem os registros.

"use client";

import { useState } from "react";
import type { Asset } from "@/lib/types";

const TYPE_LABEL: Record<string, string> = {
  video: "Vídeo",
  imagem: "Imagem",
  audio: "Áudio",
  documento: "Documento",
};

const TYPE_BADGE: Record<string, string> = {
  video: "bg-purple-100 text-purple-800",
  imagem: "bg-sky-100 text-sky-800",
  audio: "bg-amber-100 text-amber-800",
  documento: "bg-gray-100 text-gray-800",
};

export default function MediaLibrary({ assets }: { assets: Asset[] }) {
  const [selected, setSelected] = useState<Asset | null>(null);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
      <header className="border-b border-gray-200 px-4 py-3 sm:px-6">
        <h1 className="text-base font-bold">Biblioteca de mídia</h1>
        <p className="text-xs text-gray-500">
          Arquivos guardados no Cloudflare R2. Toque num arquivo para ver quem
          fez, onde foi postado e os derivados.
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
        {assets.length === 0 ? (
          <p className="text-sm text-gray-400">
            Nenhum arquivo ainda. Envie um com /arquivo em qualquer sala.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {assets.map((asset) => (
              <li key={asset.id}>
                <button
                  onClick={() => setSelected(asset)}
                  className="w-full rounded-xl border border-gray-200 p-3 text-left hover:border-gray-400"
                >
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_BADGE[asset.type]}`}
                  >
                    {TYPE_LABEL[asset.type]}
                  </span>
                  <span className="mt-2 block truncate text-sm font-medium">
                    {asset.name}
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Feito por {asset.createdByName}
                  </span>
                  <span className="mt-2 block text-xs">
                    {asset.postedTo.length > 0 ? (
                      <span className="text-gray-600">
                        Postado em: {asset.postedTo.join(", ")}
                      </span>
                    ) : (
                      <span className="text-gray-400">Ainda não postado</span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-gray-500">
                    {asset.derivatives.length} derivado(s):{" "}
                    {asset.derivatives.map((d) => d.label).join(", ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
          onClick={() => setSelected(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_BADGE[selected.type]}`}
                >
                  {TYPE_LABEL[selected.type]}
                </span>
                <h2 className="mt-2 break-words text-lg font-bold leading-tight">
                  {selected.name}
                </h2>
                <p className="text-sm text-gray-500">
                  Feito por {selected.createdByName} · guardado em{" "}
                  <code className="text-xs">{selected.storageKey}</code>
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-full px-2 py-1 text-lg leading-none text-gray-500 hover:bg-gray-100"
                aria-label="Fechar detalhes"
              >
                ×
              </button>
            </div>

            <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Onde já foi postado
            </h3>
            {selected.postedTo.length === 0 ? (
              <p className="text-sm text-gray-400">Ainda não foi postado.</p>
            ) : (
              <ul className="space-y-1">
                {selected.postedTo.map((place) => (
                  <li key={place} className="rounded-md bg-gray-50 px-2 py-1.5 text-sm">
                    {place}
                  </li>
                ))}
              </ul>
            )}

            <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Derivados
            </h3>
            {selected.derivatives.length === 0 ? (
              <p className="text-sm text-gray-400">
                Nada extraído deste arquivo ainda.
              </p>
            ) : (
              <ul className="space-y-2">
                {selected.derivatives.map((d) => (
                  <li key={d.label} className="rounded-md bg-gray-50 px-2 py-1.5 text-sm">
                    <span className="font-medium">{d.label}: </span>
                    {d.detail}
                  </li>
                ))}
              </ul>
            )}

            <p className="mt-4 text-xs text-gray-400">
              O Hyago pode pegar este arquivo, tirar uma informação dele e
              postar em outro lugar — o derivado fica grudado aqui.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

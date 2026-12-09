import { Suspense } from "react";
import { connection } from "next/server";
import { getInitialData } from "@/lib/data";
import Hub from "@/components/Hub";

// `connection()` faz a busca esperar a requisição, para o modo ao vivo
// (Firestore) refletir os dados mais recentes. O Suspense deixa a página
// carregar com um placeholder enquanto os dados chegam.
// (No Next 16 com Cache Components, `export const dynamic` não existe mais.)
async function HubLoader() {
  await connection();
  const initialData = await getInitialData();
  return <Hub initialData={initialData} />;
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="app-viewport flex items-center justify-center text-sm text-gray-500">
          Carregando o hub…
        </div>
      }
    >
      <HubLoader />
    </Suspense>
  );
}

import { Suspense } from "react";
import { connection } from "next/server";
import { getInitialData, isLiveMode } from "@/lib/data";
import { getOwnerSession } from "@/lib/auth";
import Hub from "@/components/Hub";
import LoginScreen from "@/components/LoginScreen";

// `connection()` faz a busca esperar a requisição, para o modo ao vivo
// (Firestore) refletir os dados mais recentes. O Suspense deixa a página
// carregar com um placeholder enquanto os dados chegam.
// (No Next 16 com Cache Components, `export const dynamic` não existe mais.)
async function HubLoader() {
  await connection();
  const initialData = await getInitialData();
  return <Hub initialData={initialData} />;
}

// Portão do hub: sem sessão válida do dono, nenhum dado é renderizado
// no servidor — só a tela de login. Fica dentro do Suspense porque
// `cookies()` é dado de requisição e não pode ser pré-renderizado.
// O `connection()` é obrigatório aqui: sem ele, com Cache Components, o
// Gate era avaliado no build (sem cookies → sem sessão) e a tela de
// login ficava congelada no cache da borda — o login nunca entrava,
// porque a sessão nunca era conferida na requisição de verdade.
async function Gate() {
  await connection();
  // Sem Firebase Admin configurado não existe dado real para proteger:
  // o hub abre direto em modo demonstração, como o README promete. Com o
  // Firebase configurado (produção), continua exigindo a sessão do dono.
  if (!isLiveMode) {
    return <HubLoader />;
  }
  const session = await getOwnerSession();
  if (!session) {
    return <LoginScreen />;
  }
  return <HubLoader />;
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
      <Gate />
    </Suspense>
  );
}

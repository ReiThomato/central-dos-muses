// Saúde do deploy: responde sem autenticação e sem segredos.
// Serve para confirmar qual commit está no ar e se o app está de pé.

export function GET() {
  return Response.json({
    ok: true,
    app: "central-dos-muses",
    version: "0.3.1",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    env: process.env.VERCEL_ENV ?? "local",
    now: new Date().toISOString(),
  });
}

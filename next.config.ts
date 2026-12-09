import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // firebase-admin/auth carrega o jose (ESM) via jwks-rsa (CJS), e o
  // require do Turbopack não carrega esse ESM (ERR_REQUIRE_ESM no ar).
  // Como pacote externo do servidor, o Node carrega o firebase-admin
  // direto de node_modules, com o require nativo.
  serverExternalPackages: ["firebase-admin"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

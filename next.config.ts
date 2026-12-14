import type { NextConfig } from "next";

// Versión del despliegue (commit en Vercel): el navegador la compara con la del servidor para recargarse solo tras publicar.
const VERSION = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? "local";

const nextConfig: NextConfig = {
  serverExternalPackages: ["postgres"],
  env: { NEXT_PUBLIC_VERSION_APP: VERSION },
};

export default nextConfig;

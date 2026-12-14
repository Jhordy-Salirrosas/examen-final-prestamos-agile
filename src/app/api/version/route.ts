// Versión que sirve el despliegue de producción actual (sin caché).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { version: process.env.NEXT_PUBLIC_VERSION_APP ?? "local" },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

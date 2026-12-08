/**
 * IP del cliente detrás de un proxy. El encabezado X-Forwarded-For lo puede escribir cualquiera: solo se confía en la
 * entrada que agregó NUESTRO proxy (la última si hay 1 proxy; TRUSTED_PROXY_HOPS = cuántos proxies propios hay).
 * Detrás de Cloudflare Tunnel, con TRUST_CLOUDFLARE=1 se usa CF-Connecting-IP.
 */
export function clientIp(get: (name: string) => string | null | undefined): string | null {
  if (process.env.TRUST_CLOUDFLARE === "1") {
    const cf = get("cf-connecting-ip")?.trim();
    if (cf) return cf.slice(0, 64);
  }
  const parts = (get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1);
  return (parts[Math.max(0, parts.length - hops)] ?? null)?.slice(0, 64) ?? null;
}

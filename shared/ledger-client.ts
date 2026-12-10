// Server-to-server only. Refuse redirects so service credentials never follow the destination.
export function ledgerFetch(path: string, token: string | undefined, init: RequestInit = {}) {
  const address = process.env.LUMINAFLOW_LEDGER_URL;
  if (!address || !token || token.length < 32) throw new Error("缺少账本地址或服务凭证");
  const headers = new Headers(init.headers);
  headers.set("x-lf-service-key", token);
  return fetch(new URL("/v1/" + path, address), {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
    signal: init.signal ?? AbortSignal.timeout(10000),
  });
}

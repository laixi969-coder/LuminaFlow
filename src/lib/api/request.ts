const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function reject(status: number, message: string) {
  return Response.json({ error: message, message }, { status });
}

export function checkStudioOrigin(req: Request): Response | undefined {
  const denied = () => reject(403, "仅接受来自当前工作区的请求");
  try {
    const url = new URL(req.url);
    const host = req.headers.get("host") ?? url.host;
    if (!/^(?:[a-z\d.-]+|\[[a-f\d:]+\])(?::\d+)?$/i.test(host)) return denied();
    const destination = new URL(url.protocol + "//" + host);
    // A TLS-terminating proxy must preserve Host. Forwarded headers are not authoritative.
    const configured = process.env.LUMINAFLOW_ORIGIN;
    const external = configured ? new URL(configured) : undefined;
    const origin = external?.host === destination.host ? external.origin : destination.origin;
    if (!loopbackHosts.has(destination.hostname) && origin !== external?.origin) return denied();
    const source = req.headers.get("origin");
    const site = req.headers.get("sec-fetch-site");
    if ((source !== null && source !== origin) || site === "cross-site" || site === "same-site") return denied();
  } catch {
    return denied();
  }
}

export async function readRequestBody(req: Request, mediaType: string, maxBytes: number) {
  const denied = checkStudioOrigin(req);
  if (denied) return denied;
  if (req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== mediaType)
    return reject(415, "请求的内容类型不受支持");
  if (Number(req.headers.get("content-length")) > maxBytes) return reject(413, "请求内容超过大小限制");
  if (!req.body) return reject(400, "缺少请求内容");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return reject(413, "请求内容超过大小限制");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } catch {
    return reject(400, "无法读取请求内容");
  } finally {
    reader.releaseLock();
  }
}

export async function readJsonRequest<T>(req: Request, maxBytes = 2 * 1024 * 1024): Promise<T | Response> {
  const bytes = await readRequestBody(req, "application/json", maxBytes);
  if (bytes instanceof Response) return bytes;
  try {
    const body = JSON.parse(bytes.toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) {
      const config = body.apiConfig;
      if (config != null && (typeof config !== "object" || Array.isArray(config) ||
        Object.values(config).some(value => typeof value !== "string")))
        return reject(400, "API 配置格式无效");
      return body;
    }
  } catch {
    // The same client error covers invalid JSON and an invalid top-level value.
  }
  return reject(400, "请求内容必须是 JSON 对象");
}

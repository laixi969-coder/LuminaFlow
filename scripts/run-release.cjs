const { isAbsolute } = require("node:path");
const { service, entry } = require("./release.json");
if (service === "product" || service === "operations") {
  const token = process.env[service === "product" ? "LUMINAFLOW_PRODUCT_KEY" : "LUMINAFLOW_OPS_KEY"];
  const address = process.env.LUMINAFLOW_LEDGER_URL;
  if (!address || !/^https?:$/.test(new URL(address).protocol) || !token || token.length < 32)
    throw new Error("发布服务需要有效的账本地址和专用服务凭证");
}
if (service === "product" && !isAbsolute(process.env.LUMINAFLOW_USAGE_OUTBOX || ""))
  throw new Error("产品发布版需要 LUMINAFLOW_USAGE_OUTBOX 指向持久目录中的绝对路径");
require("./" + entry);

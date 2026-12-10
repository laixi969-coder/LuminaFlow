import { fileURLToPath } from "node:url";
export default {
  devIndicators: false,
  output: process.env.LUMINAFLOW_RELEASE_BUILD === "1" ? "standalone" : undefined,
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
};

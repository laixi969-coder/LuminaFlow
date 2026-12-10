const assert = require("node:assert/strict");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { createJiti } = require("jiti");
const { MockAgent } = require("undici");

const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { checkStudioOrigin, readJsonRequest } = load("@/lib/api/request");
const { localConnection, publicConnection, checkAddress, checkedLookup } = load("@/lib/providers/addresses");
const { providerUrlOptions, fetchWithTimeout } = load("@/lib/providers/mediaAdapters");
const { resolveProviders } = load("@/lib/providers");
const route = name => load("@/app/api/" + name + "/route");
const studio = "http://localhost:3000";
const json = (name, body, headers = {}) => new Request(studio + "/api/" + name, {
  method: "POST", headers: { "content-type": "application/json", origin: studio, ...headers },
  body: JSON.stringify(body),
});

// All upstream dispatches in this suite terminate in mock transports, including unexpected ones.
let publicNet, privateNet, savedEnv;
beforeEach(t => {
  savedEnv = { ...process.env };
  for (const key of Object.keys(process.env))
    if (/^(?:LLM_|IMAGE_|VIDEO_|COMFYUI_|LUMINAFLOW_ORIGIN$)/.test(key)) delete process.env[key];
  publicNet = new MockAgent();
  privateNet = new MockAgent();
  for (const [connection, mock] of [[publicConnection, publicNet], [localConnection, privateNet]]) {
    mock.disableNetConnect();
    t.mock.method(connection, "dispatch", mock.dispatch.bind(mock));
  }
});
afterEach(async () => {
  for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
  Object.assign(process.env, savedEnv);
  await Promise.all([publicNet.close(), privateNet.close()]);
});

test("all eight API routes apply the workspace origin check before processing", async () => {
  for (const name of ["agent", "env-status", "generate", "generate/poll", "reference-style", "rewrite-prompt", "test-connection", "remake/assemble"]) {
    const res = await route(name).POST(json(name, {}, { origin: "https://other.example" }));
    assert.equal(res.status, 403, name);
  }
  assert.equal((await route("env-status").GET(new Request(studio, { headers: { host: "unlisted.example" } }))).status, 403);
  assert.equal((await route("env-status").GET(new Request(studio))).status, 200);
});

test("only the configured proxy origin and matching browser origin are accepted", () => {
  process.env.LUMINAFLOW_ORIGIN = "https://studio.example";
  const headers = { host: "studio.example", origin: "https://studio.example" };
  assert.equal(checkStudioOrigin(new Request(studio, { headers })), undefined);
  for (const override of [{ origin: "null" }, { origin: "http://studio.example" }, { "sec-fetch-site": "same-site" },
    { host: "other.example", "x-forwarded-host": "studio.example" }]) {
    assert.equal(checkStudioOrigin(new Request(studio, { headers: { ...headers, ...override } })).status, 403);
  }
});

test("JSON input enforces its media type, shape and byte limit, including chunked input", async () => {
  assert.equal((await route("env-status").POST(json("env-status", {}, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await route("env-status").POST(json("env-status", []))).status, 400);
  assert.equal((await route("env-status").POST(json("env-status", { apiConfig: { imageApiKey: [] } }))).status, 400);
  assert.equal((await route("env-status").POST(json("env-status", { apiConfig: { imageProtocol: "unsupported" } }))).status, 400);
  assert.equal((await readJsonRequest(json("agent", {}, { "content-length": "80" }), 64)).status, 413);
  const makeRequest = () => {
    const chunks = ['{"prompt":', '"茶杯"}'];
    const stream = new ReadableStream({ pull(controller) {
      if (chunks.length) controller.enqueue(new TextEncoder().encode(chunks.shift()));
      else controller.close();
    } });
    return new Request(studio, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: stream, duplex: "half" });
  };
  assert.deepEqual(await readJsonRequest(makeRequest(), 64), { prompt: "茶杯" });
  assert.equal((await readJsonRequest(makeRequest(), 12)).status, 413);
  const res = await route("generate").POST(json("generate", { appSlug: "image-generate", appName: "商品图", prompt: "白色茶杯", count: 2 }));
  assert.equal(res.status, 200);
  const demo = await res.json();
  assert.equal(demo.providerMode, "demo");
  assert.equal(demo.outputs.length, 2);
});

test("provider errors retain their status without exposing echoed credentials", async () => {
  process.env.LLM_API_KEY = "fixture-private";
  process.env.LLM_BASE_URL = "https://provider.example/v1";
  privateNet.get("https://provider.example").intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(401, { error: "Invalid key fixture-private" });
  const res = await route("test-connection").POST(json("test-connection", { target: "llm" }));
  assert.equal(res.status, 502);
  const { message } = await res.json();
  assert.match(message, /401/);
  assert.doesNotMatch(message, /fixture-private/);
  privateNet.assertNoPendingInterceptors();
});

test("private provider access follows the exact channel configuration and local presets", async () => {
  const address = "http://10.20.30.40:8188";
  const probe = apiConfig => route("test-connection").POST(json("test-connection", { target: "comfyui", apiConfig }));
  assert.equal((await probe({ comfyBaseUrl: address })).status, 400);
  process.env.COMFYUI_BASE_URL = address + "/studio";
  assert.equal((await probe({ comfyBaseUrl: address + "/other" })).status, 400);
  assert.throws(() => providerUrlOptions("llm", address + "/studio"));
  privateNet.get(address).intercept({ path: "/studio/system_stats" }).reply(200, { devices: [{ name: "fixture" }] });
  assert.equal((await (await probe({ comfyBaseUrl: address + "/studio/" })).json()).ok, true);
  assert.ok(providerUrlOptions("llm", "http://127.0.0.1:11434/v1").privateBase);
  assert.ok(providerUrlOptions("comfy", "http://localhost:8188").privateBase);
  assert.equal(providerUrlOptions("llm", "https://provider.example/v1").privateBase, undefined);
  assert.throws(() => checkAddress("10.20.30.40"));
  assert.throws(() => checkAddress("169.254.1.2", true));
  privateNet.assertNoPendingInterceptors();
});

test("server keys stay with the configured provider and credentialed redirects stay on their origin", async () => {
  process.env.LLM_API_KEY = "fixture-server-key";
  process.env.LLM_BASE_URL = "https://provider.example/v1";
  const llm = resolveProviders({ llmBaseUrl: "https://different.example/v1" }).llm;
  assert.equal(llm.baseUrl, process.env.LLM_BASE_URL);
  publicNet.get("https://provider.example").intercept({ path: "/start" })
    .reply(307, "", { headers: { location: "https://different.example/result" } });
  await assert.rejects(fetchWithTimeout("https://provider.example/start", { headers: { authorization: "Bearer fixture" } }), /跨源/);
  publicNet.assertNoPendingInterceptors();
});

test("a browser media key uses the selected protocol's endpoint and model defaults", async () => {
  process.env.IMAGE_PROTOCOL = "fal";
  process.env.IMAGE_API_BASE_URL = "https://queue.fal.run";
  process.env.IMAGE_MODEL = "fal-ai/flux-2-pro";
  process.env.VIDEO_PROTOCOL = "kling";
  process.env.VIDEO_API_BASE_URL = "https://kling.example";
  const apiConfig = { imageProtocol: "openai-compat", imageApiKey: "image-fixture" };
  publicNet.get("https://api.openai.com")
    .intercept({ path: "/v1/images/generations", method: "POST", headers: { authorization: "Bearer image-fixture" } })
    .reply(async ({ body }) => {
      assert.equal((await new Response(body).json()).model, "gpt-image-1.5");
      return { statusCode: 200, data: { data: [{ url: "https://media.example/cover.png" }] } };
    });
  const result = await route("generate").POST(json("generate", { appSlug: "image-generate", prompt: "茶杯", apiConfig }));
  assert.equal(result.status, 200, await result.text());
  const custom = resolveProviders({ videoProtocol: "custom-http", videoApiKey: "video-fixture" }).video;
  assert.equal(custom.baseUrl, "");
  assert.equal(custom.isLive, false);
  assert.equal(resolveProviders({ videoProtocol: "kling", videoApiKey: "own-fixture" }).video.baseUrl, "https://kling.example");
  publicNet.assertNoPendingInterceptors();
});

test("Fal video uses the configured text-to-video preset when only the protocol and key are selected", async () => {
  const base = "https://queue.fal.run";
  const modelPath = "/fal-ai/kling-video/v2.6/pro/text-to-video";
  const resultPath = "/fal-ai/kling-video/requests/clip-1";
  const queue = publicNet.get(base);
  queue.intercept({ path: modelPath, method: "POST" }).reply(async ({ body }) => {
    const submitted = await new Response(body).json();
    assert.equal(submitted.prompt, "茶杯");
    assert.equal(submitted.start_image_url, undefined);
    return { statusCode: 200, data: { request_id: "clip-1", status_url: base + resultPath + "/status", response_url: base + resultPath } };
  });
  queue.intercept({ path: resultPath + "/status" }).reply(200, { status: "COMPLETED" });
  queue.intercept({ path: resultPath }).reply(200, { video: { url: "https://media.example/clip.mp4" } });
  const response = await route("generate").POST(json("generate", {
    appSlug: "video-generate", prompt: "茶杯", apiConfig: { videoProtocol: "fal", videoApiKey: "fixture" },
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).outputUrl, "https://media.example/clip.mp4");
  publicNet.assertNoPendingInterceptors();
});

test("the socket lookup checks every DNS answer before returning addresses to the connector", async () => {
  const entries = [{ address: "8.8.8.8", family: 4 }, { address: "10.20.30.40", family: 4 }];
  const lookup = allowed => new Promise((resolve, reject) => {
    checkedLookup(allowed, async () => entries)("fixture.example", { all: true }, (error, records) =>
      error ? reject(error) : resolve(records));
  });
  await assert.rejects(lookup(false), /网络地址/);
  assert.deepEqual(await lookup(true), entries);
  entries[1] = { address: "::ffff:a9fe:102", family: 6 };
  await assert.rejects(lookup(true), /网络地址/);
});

test("Fal polls a matching status and result pair for the submitted task", async () => {
  const origin = "https://queue.fal.run";
  const resultPath = "/fal-ai/flux/requests/job-1";
  const ref = { kind: "image", protocol: "fal", taskId: "job-1", responseUrl: origin + resultPath, statusUrl: origin + resultPath + "/status" };
  process.env.IMAGE_API_KEY = "fixture-key";
  const poll = externalPoll => route("generate/poll").POST(json("generate/poll", { externalPoll }));
  for (const patch of [{ taskId: "job-2" }, { responseUrl: "https://other.fal.run" + resultPath },
    { statusUrl: origin + resultPath + "/details" }]) {
    assert.equal((await poll({ ...ref, ...patch })).status, 400);
  }
  const queue = publicNet.get(origin);
  const headers = { authorization: "Key fixture-key" };
  queue.intercept({ path: resultPath + "/status", headers }).reply(200, { status: "COMPLETED" });
  queue.intercept({ path: resultPath, headers }).reply(200, { images: [{ url: "https://media.example/cup.png" }] });
  const result = await (await poll(ref)).json();
  assert.equal(result.outputUrl, "https://media.example/cup.png");
  queue.intercept({ path: resultPath + "/status", headers }).reply(200, { status: "FAILED" });
  const failed = await poll(ref);
  assert.equal(failed.status, 502);
  assert.equal((await failed.json()).status, "failed");
  publicNet.assertNoPendingInterceptors();
});

test("Kling and Jimeng reconstruct poll paths for existing tasks", async () => {
  for (const [protocol, origin, basePath, taskPath, response] of [
    ["kling", "https://kling.example", "", "/v1/videos/image2video/job-1", { data: { task_status: "processing" } }],
    ["jimeng", "https://ark.example", "/api/v3", "/contents/generations/tasks/job-1", { status: "running" }],
  ]) {
    publicNet.get(origin).intercept({ path: basePath + taskPath }).reply(200, response);
    const ref = { protocol, kind: "video", videoMode: "image2video", taskId: "job-1" };
    const poll = patch => route("generate/poll").POST(json("generate/poll", {
      externalPoll: { ...ref, ...patch },
      apiConfig: { videoProtocol: protocol, videoBaseUrl: origin + basePath, videoApiKey: "fixture" },
    }));
    assert.equal((await poll({ statusUrl: "https://previous.example/old" })).status, 400);
    assert.equal((await poll({ baseUrl: "https://previous.example" })).status, 400);
    const res = await poll(protocol === "kling" ? { statusUrl: origin + basePath + taskPath } : {});
    assert.equal((await res.json()).status, "running");
  }
  publicNet.assertNoPendingInterceptors();
});

test("agent confirmation and estimated credits follow the media nodes in the plan", async () => {
  const apiConfig = { llmBaseUrl: "https://llm.example/v1", llmApiKey: "fixture" };
  const plan = { reply: "准备生成", estimatedCredits: 0, plannedNodes: [
    { nodeType: "image", label: "样张" }, { nodeType: "video", label: "短片" },
  ] };
  publicNet.get("https://llm.example").intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(200, { choices: [{ message: { content: JSON.stringify(plan) } }] });
  const res = await route("agent").POST(json("agent", { apiConfig, prompt: "制作茶杯短片", manualConfirm: true }));
  const body = await res.json();
  assert.equal(body.estimatedCredits, 39);
  assert.equal(body.needsConfirmation, true);
  publicNet.assertNoPendingInterceptors();
});

test("custom video metadata keeps additional options and respects the selected generation parameters", async () => {
  const apiConfig = { videoProtocol: "custom-http", videoBaseUrl: "https://video.example/render", videoApiKey: "fixture" };
  let submitted;
  publicNet.get("https://video.example").intercept({ path: "/render", method: "POST" }).reply(async ({ body }) => {
    submitted = await new Response(body).json();
    return { statusCode: 200, data: { video_url: "https://media.example/cup.mp4" } };
  });
  const res = await route("generate").POST(json("generate", {
    apiConfig, appSlug: "video-generate", prompt: "茶杯", model: "selected-model", duration: "5s",
    extraMeta: { model: "previous-model", duration: "10s", quality: "high" },
  }));
  assert.equal(res.status, 200);
  assert.equal(submitted.model, "selected-model");
  assert.equal(submitted.duration, "5s");
  assert.equal(submitted.quality, "high");
  publicNet.assertNoPendingInterceptors();
});

test("ComfyUI checks expanded workflow size and preserves ordinary workflow substitutions", async () => {
  const run = (workflow, prompt) => route("generate").POST(json("generate", {
    appSlug: "image-generate", prompt, apiConfig: { imageProtocol: "comfyui", comfyWorkflowJson: JSON.stringify(workflow) },
  }));
  const graph = text => ({ "1": { class_type: "CLIPTextEncode", inputs: { text } } });
  assert.equal((await run(graph("{{PROMPT}}".repeat(2200)), "a".repeat(4000))).status, 400);
  const comfy = privateNet.get("http://127.0.0.1:8188");
  const prompt = '茶杯的"侧面"';
  let submitted;
  comfy.intercept({ path: "/prompt", method: "POST" }).reply(async ({ body }) => {
    submitted = await new Response(body).json();
    return { statusCode: 200, data: { prompt_id: "job-1" } };
  });
  comfy.intercept({ path: "/history/job-1" }).reply(200, { "job-1": {
    status: { completed: true }, outputs: { "2": { images: [{ filename: "sample.png" }] } },
  } });
  const result = await (await run(graph("{{PROMPT}}"), prompt)).json();
  assert.equal(result.status, "succeeded", result.error);
  assert.equal(submitted.prompt["1"].inputs.text, prompt);
  privateNet.assertNoPendingInterceptors();
});

test("a canvas ComfyUI job uses its previous output as the reference and submits 4:3 dimensions", async () => {
  const base = "http://127.0.0.1:8188";
  const comfy = privateNet.get(base);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  const view = "/view?filename=cast.png&subfolder=&type=output";
  comfy.intercept({ path: view }).reply(200, png, { headers: { "content-type": "image/png" } });
  comfy.intercept({ path: "/upload/image", method: "POST" }).reply(200, { name: "cast-ref.png" });
  let submitted;
  comfy.intercept({ path: "/prompt", method: "POST" }).reply(async ({ body }) => {
    submitted = (await new Response(body).json()).prompt;
    return { statusCode: 200, data: { prompt_id: "stage-1" } };
  });
  comfy.intercept({ path: "/history/stage-1" }).reply(200, { "stage-1": {
    status: { completed: true }, outputs: { "3": { images: [{ filename: "stage.png" }] } },
  } });
  comfy.intercept({ path: "/view?filename=stage.png&subfolder=&type=output" })
    .reply(200, png, { headers: { "content-type": "image/png" } });
  const workflow = {
    "1": { class_type: "LoadImage", inputs: { image: "{{REFERENCE_IMAGE}}" } },
    "2": { class_type: "ImageScale", inputs: { image: ["1", 0], width: "{{WIDTH}}", height: "{{HEIGHT}}" } },
    "3": { class_type: "SaveImage", inputs: { images: ["2", 0] } },
  };
  const res = await route("generate").POST(json("generate", {
    appSlug: "image-generate", prompt: "舞台站位", aspectRatio: "4:3",
    referenceImageUrl: base + view, requireReference: true,
    apiConfig: { imageProtocol: "comfyui", comfyWorkflowJson: JSON.stringify(workflow) },
  }));
  const result = await res.json();
  assert.equal(result.status, "succeeded", result.error);
  assert.equal(submitted["1"].inputs.image, "cast-ref.png");
  assert.equal(Number(submitted["2"].inputs.width) * 3, Number(submitted["2"].inputs.height) * 4);
  privateNet.assertNoPendingInterceptors();
});

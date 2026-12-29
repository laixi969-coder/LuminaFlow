const assert = require("node:assert/strict");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { createJiti } = require("jiti");
const { MockAgent } = require("undici");

const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { localConnection, publicConnection } = load("@/lib/providers/addresses");
const { VISUAL_IDEAS } = load("@/data/visualCraft");
const sound = VISUAL_IDEAS.find(idea => idea.code === "sensory");
const frame = VISUAL_IDEAS.find(idea => idea.code === "breakout");
const speaker = "给音箱做海报，用画面表现声音";
const cat = "给小猫做海报，让主体冲出画面";
const studio = "http://localhost:3000";
const origin = "https://creative.example";
const llm = { llmBaseUrl: origin + "/v1", llmApiKey: "fixture", llmModel: "test-model" };
const image = { imageBaseUrl: origin + "/v1", imageProtocol: "openai-compat", imageApiKey: "fixture" };
const video = { videoBaseUrl: origin + "/video", videoProtocol: "custom-http", videoApiKey: "fixture" };

let net, savedEnv;
beforeEach(t => {
  savedEnv = { ...process.env };
  for (const key of Object.keys(process.env))
    if (/^(?:LLM_|IMAGE_|VIDEO_|COMFYUI_|LUMINAFLOW_ORIGIN$)/.test(key)) delete process.env[key];
  net = new MockAgent();
  net.disableNetConnect();
  for (const connection of [publicConnection, localConnection])
    t.mock.method(connection, "dispatch", net.dispatch.bind(net));
});
afterEach(async () => {
  for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
  Object.assign(process.env, savedEnv);
  await net.close();
});

async function post(route, body) {
  const response = await load("@/app/api/" + route + "/route").POST(new Request(studio + "/api/" + route, {
    method: "POST", headers: { "content-type": "application/json", origin: studio },
    body: JSON.stringify(body),
  }));
  const result = await response.json();
  assert.equal(response.status, 200, result.error);
  assert.equal(result.providerMode, body.apiConfig ? "live" : "demo");
  return result;
}

async function submitted(route, body, endpoint, data) {
  let payload;
  net.get(origin).intercept({ path: endpoint, method: "POST" }).reply(async request => {
    payload = await new Response(request.body).json();
    return { statusCode: 200, data };
  });
  await post(route, body);
  net.assertNoPendingInterceptors();
  return payload;
}

const chat = (route, body) => {
  const content = route === "agent" && !body.skill
    ? JSON.stringify({ reply: "已编排", plannedNodes: [{ nodeType: "image", label: "海报", prompt: "小猫" }] })
    : "画面指令";
  return submitted(route, { ...body, apiConfig: llm }, "/v1/chat/completions", {
    choices: [{ message: { content } }],
  });
};
const generate = (appSlug, prompt) => appSlug === "video-generate"
  ? submitted("generate", { appSlug, prompt, apiConfig: video }, "/video", { video_url: origin + "/result.mp4" })
  : submitted("generate", { appSlug, prompt, apiConfig: image }, "/v1/images/generations", { data: [{ url: origin + "/result.png" }] });

test("local image rewrite turns a sound brief into a visible action", async () => {
  const { rewritten } = await post("rewrite-prompt", { appSlug: "image-generate", prompt: speaker });
  assert.ok(rewritten.includes(sound.usage), rewritten);
  assert.ok(!rewritten.includes(frame.usage));
});

test("local image demo shows the chosen composition and a locked brief keeps its ordinary placeholder", async () => {
  const demo = async prompt => {
    const data = await post("generate", { appName: "生成图片", appSlug: "image-generate", prompt });
    return Buffer.from(data.outputUrl.split(",")[1], "base64").toString();
  };
  assert.match(await demo(cat), /破版出框示意/);
  assert.doesNotMatch(await demo(cat + "，构图锁定"), /破版出框示意/);
  const assistant = await post("agent", { prompt: speaker });
  const planned = assistant.plannedNodes.find(n => n.nodeType === "image");
  assert.match(planned.prompt, /水面.*波纹/);
  assert.ok(!planned.prompt.includes(sound.check));
  assert.match(await demo(planned.prompt), /感官可视化示意/);
});

for (const [route, body] of [
  ["agent", {}],
  ["agent", { skill: { id: "visual-prompt-studio" } }],
  ["rewrite-prompt", { appSlug: "image-generate" }],
]) {
  test(route + " with " + (body.skill?.id || "no skill") + " sends the breakout action to the model", async () => {
    const { messages } = await chat(route, { ...body, prompt: cat });
    const system = messages.find(m => m.role === "system").content;
    assert.ok(system.includes(frame.usage));
    assert.ok(!system.includes(sound.usage));
  });
}

test("direct generation and resubmitted image prompts reach OpenAI-compatible models with one action", async () => {
  const { rewritten } = await post("rewrite-prompt", { appSlug: "image-generate", prompt: speaker });
  for (const source of [speaker, rewritten]) {
    const { prompt } = await generate("image-generate", source);
    assert.match(prompt, /音箱/);
    assert.equal(prompt.split(sound.usage).length - 1, 1, prompt);
    assert.ok(!prompt.includes(sound.check));
  }
});

test("image generation honors an explicit ban even when the subject suggests an effect", async () => {
  const source = "给音箱做海报，突出低音，禁止特效";
  assert.equal((await generate("image-generate", source)).prompt, source);
});

test("video and region editing leave the same composition request untouched", async () => {
  for (const appSlug of ["video-generate", "region"]) {
    const body = { appSlug, prompt: speaker };
    const { rewritten } = await post("rewrite-prompt", body);
    assert.ok(!rewritten.includes(sound.usage), appSlug);
    const { messages } = await chat("rewrite-prompt", body);
    assert.ok(!messages.find(m => m.role === "system").content.includes(sound.usage), appSlug);
    assert.equal((await generate(appSlug, speaker)).prompt, speaker);
  }
});

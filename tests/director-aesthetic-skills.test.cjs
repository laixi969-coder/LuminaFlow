const assert = require("node:assert/strict");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { createJiti } = require("jiti");
const { MockAgent } = require("undici");

const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { OFFICIAL_SKILLS } = load("@/data/skills");
const { readCustomSkill, readSkillFile, skillFile, planSkill } = load("@/lib/skills/workflow");
const { publicConnection } = load("@/lib/providers/addresses");
const route = (name) => load("@/app/api/" + name + "/route");

const studio = "http://localhost:3000";
const json = (name, body) =>
  new Request(studio + "/api/" + name, {
    method: "POST",
    headers: { "content-type": "application/json", origin: studio },
    body: JSON.stringify(body),
  });

let publicNet, savedEnv;
beforeEach((t) => {
  savedEnv = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/^(?:LLM_|IMAGE_|VIDEO_|COMFYUI_|LUMINAFLOW_ORIGIN$)/.test(key)) delete process.env[key];
  }
  publicNet = new MockAgent();
  publicNet.disableNetConnect();
  t.mock.method(publicConnection, "dispatch", publicNet.dispatch.bind(publicNet));
});
afterEach(async () => {
  for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
  Object.assign(process.env, savedEnv);
  await publicNet.close();
});

test("new director and aesthetic skills are valid, unique, and exportable", () => {
  const ids = OFFICIAL_SKILLS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, "OFFICIAL_SKILLS ids must be unique");

  for (const id of ["director-emotion-shots", "video-prompt-camera-audit", "poster-3d-breakout"]) {
    const skill = OFFICIAL_SKILLS.find((s) => s.id === id);
    assert.ok(skill, `missing skill ${id}`);
    assert.ok(skill.workflow, `missing workflow for ${id}`);
    assert.ok(skill.systemPrompt.length > 300 && skill.systemPrompt.length < 60000);

    const exported = skillFile(skill);
    const parsed = readSkillFile(exported, `${id}.json`);
    assert.equal(parsed.name, skill.name);
    assert.ok(readCustomSkill(skill));

    const plan = planSkill(skill, { subject: "测试主题", details: "9:16 竖屏 15 秒" });
    assert.ok(plan.length >= 2);
  }
});

test("upgraded official skills incorporate camera, continuity, and aesthetic refinement rules", () => {
  const byId = (id) => OFFICIAL_SKILLS.find((s) => s.id === id);
  assert.match(byId("pro-camera-motion").systemPrompt, /三脚架/);
  assert.match(byId("short-video-storyboard").systemPrompt, /9:16/);
  assert.match(byId("multi-shot-commercial").systemPrompt, /跨段连续性/);
  assert.match(byId("creative-brainstorm").systemPrompt, /剪影/);
  assert.match(byId("result-diagnostics").systemPrompt, /四查诊断/);
  assert.match(byId("result-diagnostics").systemPrompt, /不够高级/);
  assert.match(byId("poster-single-edit").systemPrompt, /锁定不变/);
  assert.match(byId("brand-key-visual").systemPrompt, /接触影/);
});

test("generate API prepends camera angle and lens cues ahead of subject prompt", async () => {
  const apiConfig = {
    videoProtocol: "custom-http",
    videoBaseUrl: "https://video.example/render",
    videoApiKey: "fixture",
  };
  let submitted;
  publicNet
    .get("https://video.example")
    .intercept({ path: "/render", method: "POST" })
    .reply(async ({ body }) => {
      submitted = await new Response(body).json();
      return { statusCode: 200, data: { video_url: "https://media.example/shot.mp4" } };
    });

  const res = await route("generate").POST(
    json("generate", {
      apiConfig,
      appSlug: "video-generate",
      prompt: "咖啡杯在木桌上冒着热气",
      extraMeta: {
        cameraAzimuth: 0,
        cameraElevation: -20,
        focalLength: "35mm",
        cameraMotion: "固定三脚架（无位移）",
      },
    })
  );
  assert.equal(res.status, 200);
  assert.ok(submitted.prompt.startsWith("低角度仰拍，正面朝向，镜头 35mm；咖啡杯在木桌上冒着热气"));
  assert.match(submitted.prompt, /相机完全固定在三脚架上，画面无位移/);
  publicNet.assertNoPendingInterceptors();
});

test("rewrite-prompt applies camera-first vertical formula for video and director apps", async () => {
  const res = await route("rewrite-prompt").POST(
    json("rewrite-prompt", {
      appSlug: "video-generate",
      appName: "AI 生成视频",
      prompt: "女孩独自站在雨夜车站",
      context: "画幅 9:16 / 时长 5s / 运镜 固定三脚架",
    })
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.rewritten.startsWith("9:16"));
  assert.match(data.rewritten, /三脚架/);
  assert.match(data.rewritten, /女孩独自站在雨夜车站/);
});

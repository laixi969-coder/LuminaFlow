const assert = require("node:assert/strict");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { createJiti } = require("jiti");
const { MockAgent } = require("undici");

const load = createJiti(__filename, {
  alias: { "@": path.resolve(__dirname, "../src") },
});

const {
  measureSpace,
  parseHexColor,
  layerBounds,
} = load("@/lib/artwork/spaceMeasure");
const {
  VISUAL_TERMS,
  VISUAL_METHODS,
  VISUAL_IDEAS,
  matchVisualTerms,
  matchVisualMethods,
  matchVisualIdea,
  selectedVisualIdea,
  withVisualIdea,
  formatVisualCraftHint,
} = load("@/data/visualCraft");
const { publicConnection } = load("@/lib/providers/addresses");
const rewriteRoute = load("@/app/api/rewrite-prompt/route");
const agentRoute = load("@/app/api/agent/route");

function fillRgba(width, height, r, g, b, a = 255) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    buf[o] = r;
    buf[o + 1] = g;
    buf[o + 2] = b;
    buf[o + 3] = a;
  }
  return buf;
}

const studio = "http://localhost:3000";
const postJson = (routeName, body) =>
  new Request(`${studio}/api/${routeName}`, {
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

test("measureSpace computes P10 contrast, detects specular glare hazards, and recommends readable ink", () => {
  const dark = fillRgba(100, 100, 18, 22, 26, 255);
  const darkRes = measureSpace({
    rgba: dark,
    width: 100,
    height: 100,
    box: { x: 0.1, y: 0.1, width: 0.8, height: 0.3 },
    ink: "#ffffff",
    lines: ["春山乌龙"],
  });
  assert.equal(darkRes.outOfBounds, false);
  assert.equal(darkRes.recommendedInk, "#ffffff");
  assert.equal(darkRes.readable, true);
  assert.ok(darkRes.p10Contrast.white > 14);
  assert.ok(darkRes.p10Contrast.black < 2);
  assert.equal(darkRes.maxFontSize.horizontal, 20);
  assert.equal(darkRes.maxFontSize.hasNonFullWidth, false);

  // Add a 20% bright highlight patch inside the text box: P10 for white ink must drop sharply.
  const noisy = new Uint8ClampedArray(dark);
  for (let y = 10; y < 40; y++) {
    for (let x = 10; x < 30; x++) {
      const o = (y * 100 + x) * 4;
      noisy[o] = 245;
      noisy[o + 1] = 245;
      noisy[o + 2] = 245;
    }
  }
  const noisyRes = measureSpace({
    rgba: noisy,
    width: 100,
    height: 100,
    box: { x: 0.1, y: 0.1, width: 0.8, height: 0.3 },
    ink: "#ffffff",
  });
  assert.ok(noisyRes.p10Contrast.white < 1.5, "P10 must reflect low-contrast glare pixels");
  assert.equal(noisyRes.readable, false);
});

test("measureSpace guards transparent pixels, boundary clamps, protect overlaps, and mixed-width text", () => {
  // Fully transparent background (alpha = 0, RGB = 0) must NEVER be misread as black.
  const transparent = fillRgba(40, 40, 0, 0, 0, 0);
  const transRes = measureSpace({
    rgba: transparent,
    width: 40,
    height: 40,
    box: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    ink: "#ffffff",
  });
  assert.equal(transRes.hasTransparency, true);
  assert.equal(transRes.transparentRatio, 1);
  assert.equal(transRes.p10Contrast, null);
  assert.equal(transRes.recommendedInk, null);
  assert.equal(transRes.readable, null);

  // Partial transparency > 50% keeps readable as null to avoid misleading judgment.
  const mostlyTrans = fillRgba(40, 40, 240, 240, 240, 255);
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) mostlyTrans[(y * 40 + x) * 4 + 3] = 0;
  }
  const partialRes = measureSpace({
    rgba: mostlyTrans,
    width: 40,
    height: 40,
    box: { x: 0, y: 0, width: 1, height: 1 },
    ink: "#111111",
  });
  assert.equal(partialRes.hasTransparency, true);
  assert.ok(partialRes.transparentRatio >= 0.5);
  assert.equal(partialRes.readable, null);
  assert.equal(partialRes.recommendedInk, "#111111");

  // Clamping, out-of-bounds, and strict protect overlap (touching edge is not an overlap).
  const light = fillRgba(100, 100, 250, 250, 250, 255);
  const clamped = measureSpace({
    rgba: light,
    width: 100,
    height: 100,
    box: { x: -0.2, y: 0.1, width: 0.5, height: 0.3 },
    protect: [
      { x: 0.3, y: 0.1, width: 0.2, height: 0.3 }, // touching at x=0.3 -> no overlap
      { x: 0.2, y: 0.2, width: 0.2, height: 0.2 }, // overlaps -> index 2
    ],
    lines: ["春山乌龙 ¥28"],
  });
  assert.equal(clamped.clamped, true);
  assert.equal(clamped.outOfBounds, false);
  assert.deepEqual(clamped.blockedBy, [2]);
  assert.equal(clamped.maxFontSize.hasNonFullWidth, true);
  assert.ok(clamped.maxFontSize.horizontal > 0);

  const outside = measureSpace({
    rgba: light,
    width: 100,
    height: 100,
    box: { x: 1.2, y: 0.1, width: 0.3, height: 0.2 },
  });
  assert.equal(outside.outOfBounds, true);

  // Extreme negative tracking on ASCII must safely yield null instead of negative/Infinity.
  const negativeTrack = measureSpace({
    rgba: light,
    width: 100,
    height: 100,
    box: { x: 0, y: 0, width: 1, height: 1 },
    lines: ["ABCDEF"],
    track: -0.8,
  });
  assert.equal(negativeTrack.maxFontSize, null);

  assert.throws(() => measureSpace({ rgba: light, width: 100, height: 100, box: { x: 0, y: 0, width: 1, height: 1 }, track: -1 }));
  assert.throws(() => measureSpace({ rgba: new Uint8ClampedArray(10), width: 100, height: 100, box: { x: 0, y: 0, width: 1, height: 1 } }));
  assert.deepEqual(parseHexColor("#abc"), [0xaa, 0xbb, 0xcc]);
  assert.equal(parseHexColor("rgb(0,0,0)"), null);

  const bounds = layerBounds({ id: "t", kind: "text", x: 0.1, y: 0.2, width: 0.5, height: 0.05, color: "#fff", text: "第一行\n第二行" });
  assert.equal(Number(bounds.height.toFixed(3)), 0.12);
});

test("visualCraft lexicon and methods are structurally valid, noise-free, and domain-aware", () => {
  assert.equal(VISUAL_METHODS.length, 26 + VISUAL_IDEAS.length);
  assert.equal(new Set(VISUAL_METHODS.map((m) => m.code)).size, VISUAL_METHODS.length);
  assert.equal(new Set(VISUAL_TERMS.map((t) => t.id)).size, VISUAL_TERMS.length);

  for (const term of VISUAL_TERMS) {
    assert.ok(term.keywords.length >= 2, `term ${term.id} should have keywords`);
    for (const kw of term.keywords) {
      assert.ok(kw.trim().length >= 2, `term ${term.id} has single-char dead keyword "${kw}"`);
    }
  }
  for (const method of VISUAL_METHODS) {
    for (const kw of method.keywords) {
      assert.ok(kw.trim().length >= 2, `method ${method.code} has single-char dead keyword "${kw}"`);
    }
  }

  // Empty or noisy input returns no terms/methods.
  assert.deepEqual(matchVisualTerms(""), []);
  assert.deepEqual(matchVisualTerms("一"), []);
  assert.deepEqual(formatVisualCraftHint("测试一段毫无相关词的句子"), "");

  // Domain retrieval works accurately.
  const glassTerms = matchVisualTerms("透明玻璃香水瓶，水波折射质感", { limit: 3 });
  assert.ok(glassTerms.some((t) => t.id === "A006" && t.en === "Caustics"));

  // Video mode suppresses print-only craft unless explicitly mentioned.
  const videoNoPrint = matchVisualTerms("极简暗调高级质感大片", { isVideo: true, limit: 6 });
  assert.ok(videoNoPrint.every((t) => t.domain !== "print"));
  const videoWithPrint = matchVisualTerms("烫金礼盒开箱特写", { isVideo: true, limit: 4 });
  assert.ok(videoWithPrint.some((t) => t.domain === "print"));

  const portraitMethods = matchVisualMethods("人像杂志封面，前景压字遮挡", { limit: 2 });
  assert.equal(portraitMethods[0].code, "C");
});

const briefs = [
  ["用色彩抢焦点", "跳色聚焦", "配色锁定"],
  ["把大小差拉开", "大小对比", "保持比例"],
  ["把画面斜过来", "倾斜构图", "中轴对称"],
  ["让主体冲出画面", "破版出框", "不要边框"],
  ["用动态线条", "动态线条", "禁忌 线条、点阵"],
  ["把留白留给主角", "留白聚焦", "必须满版"],
  ["只留一个记忆点", "图形合并", "实物保真"],
  ["把卖点放大到离谱", "比例夸张", "真实比例"],
  ["用画面表现声音", "感官可视化", "禁止特效"],
];

test("the nine composition briefs outrank generic poster keywords and honor locks", () => {
  assert.equal(VISUAL_IDEAS.length, briefs.length);
  for (const [cue, name, lock] of briefs) {
    const prompt = "做一张商业创意海报，产品主图，" + cue;
    assert.deepEqual(matchVisualMethods(prompt).map(m => m.name), [name]);
    assert.equal(matchVisualIdea(prompt, lock), undefined, lock);
    assert.equal(matchVisualIdea("海报，避免使用" + name), undefined);
    assert.equal(matchVisualIdea("标题「" + name + "」"), undefined);
    assert.equal(matchVisualIdea("海报", name), undefined);
  }
  for (const text of [
    "留白给标题", "给音箱做一张海报", "整理画布节点，倾斜构图", "只改价签，保留原来的大小对比",
    "海报标题：冲出画面", "猫咪海报，不要让主体冲出画面", "音箱海报，不要突出低音", "骑行海报，不要速度感",
  ])
    assert.equal(matchVisualIdea(text), undefined);
  assert.match(matchVisualIdea("音箱海报，突出低音").usage, /波纹/);
  const perfume = matchVisualIdea("香水海报，突出香气");
  assert.match(perfume.usage, /香气/);
  assert.doesNotMatch(perfume.usage, /水面|声源/);
  assert.doesNotMatch(formatVisualCraftHint("海报，单点跳色", { includeMethods: true, context: "配色锁定" }), /跳色|醒目主色/);
  assert.doesNotMatch(formatVisualCraftHint("海报，不要对角线构图", { includeMethods: true }), /对角线/);
});

test("a manual choice replaces only the selection and can be cleared to restore automatic matching", () => {
  const original = "滑板封面，斜向色带\n保留服装颜色";
  assert.equal(matchVisualIdea(original).name, "倾斜构图");
  const first = withVisualIdea(original, "动态线条");
  assert.equal(matchVisualIdea(first).name, "动态线条");
  assert.equal(matchVisualIdea(first, "禁止线条"), undefined);
  const next = withVisualIdea(first, "破版出框");
  assert.equal(selectedVisualIdea(next).name, "破版出框");
  assert.equal(withVisualIdea(next, "破版出框"), next);
  assert.equal(withVisualIdea(next), original);
});

test("skill search, canvas, director image submission and review carry the same selected idea", () => {
  const { planSkill, searchSkills, applySkillQuery } = load("@/lib/skills/workflow");
  const { skills, routeSkills } = load("@/lib/director/routing");
  const { makePlan, verifyPlan, cost } = load("@/lib/director/plan");
  const { mediaPrompt } = load("@/lib/director/run");
  const poster = skills.get("poster-production");
  for (const [, name, lock] of briefs) {
    const idea = VISUAL_IDEAS.find(i => i.name === name);
    assert.ok(searchSkills([...skills.values()], name).includes(poster));
    const request = applySkillQuery("给春茶做一张海报，售价28元 /" + name, poster);
    assert.equal(selectedVisualIdea(request).name, name);
    const brief = { subject: "春茶", details: request };
    const image = brand => planSkill(poster, { ...brief, brand }).find(n => n.nodeType === "image");
    assert.ok(image().prompt.includes(idea.usage));
    assert.ok(!image({forbiddenRules: lock}).prompt.includes(idea.usage));
    for (const mode of ["live", "preview"]) {
      const p = makePlan({ request, selection: routeSkills(request), mode, strategy: "auto" });
      const plan = verifyPlan(p);
      assert.equal(cost(plan.steps), 11);
      assert.equal(plan.title, "春茶");
      const s = plan.steps.find(t => t.action === "image");
      const visual = plan.steps.find(t => t.skill === "visual-prompt-studio");
      const review = plan.steps.find(t => t.skill === "visual-layout");
      assert.ok(visual.instruction.includes(idea.usage));
      assert.ok(review.instruction.includes(idea.check));
      const upstream = p.nodes.filter(n => s.inputs.includes(n.id));
      upstream.find(n => n.id === visual.id).data.content = "商业摄影";
      const prompt = mediaPrompt(p, s, upstream, request);
      assert.match(prompt, /无字底图/);
      assert.doesNotMatch(prompt, /28元|画面手法/);
      assert.equal(prompt.split(idea.usage).length, 2, name);
      assert.ok(!prompt.includes(idea.check));
      upstream.find(n => n.id === visual.id).data.content = idea.usage;
      assert.equal(mediaPrompt(p, s, upstream, request).split(idea.usage).length, 2);
    }
  }
});

test("rewrite-prompt and agent inject matched visual craft terms without polluting lipsync or video rules", async () => {
  // Demo fallback enriches matched product image rewrite, leaves lipsync clean.
  const imgDemo = await (
    await rewriteRoute.POST(postJson("rewrite-prompt", { prompt: "陶瓷茶杯配竹材茶席", appSlug: "image-generate" }))
  ).json();
  assert.match(imgDemo.rewritten, /陶瓷釉面|竹材肌理/);

  const lipDemo = await (
    await rewriteRoute.POST(postJson("rewrite-prompt", { prompt: "陶瓷茶杯配竹材茶席", appSlug: "lipsync" }))
  ).json();
  assert.doesNotMatch(lipDemo.rewritten, /光学质感|陶瓷釉面/);

  // Live rewrite-prompt injects bilingual optical/material terms and composition methods.
  const apiConfig = { llmBaseUrl: "https://craft.example/v1", llmApiKey: "fixture", llmModel: "test-model" };
  let capturedSys = "";
  publicNet
    .get("https://craft.example")
    .intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(async ({ body }) => {
      const payload = await new Response(body).json();
      capturedSys = payload.messages[0].content;
      return { statusCode: 200, data: { choices: [{ message: { content: "已优化商业生图提示词" } }] } };
    });

  const liveRes = await rewriteRoute.POST(
    postJson("rewrite-prompt", {
      prompt: "透明玻璃香水瓶放在洞石台面，杂志封面压字",
      appSlug: "image-generate",
      apiConfig,
    }),
  );
  assert.equal(liveRes.status, 200);
  assert.match(capturedSys, /Caustics/);
  assert.match(capturedSys, /让主体压住标题/);

  // Live agent visual-layout includes read-image-before-type & triple-check acceptance rules.
  let layoutSys = "";
  publicNet
    .get("https://craft.example")
    .intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(async ({ body }) => {
      const payload = await new Response(body).json();
      layoutSys = payload.messages[0].content;
      return { statusCode: 200, data: { choices: [{ message: { content: "保留主体完整，标题落右上净空。" } }] } };
    });

  const layoutRes = await agentRoute.POST(
    postJson("agent", {
      skill: { id: "visual-layout" },
      prompt: "帮我优化这张玻璃瓶海报的排版",
      apiConfig,
    }),
  );
  assert.equal(layoutRes.status, 200);
  assert.match(layoutSys, /读图落字四步/);
  assert.match(layoutSys, /三联验收/);

  publicNet.assertNoPendingInterceptors();
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": path.resolve(__dirname, "../src") },
});
const { OFFICIAL_SKILLS: all } = load("@/data/skills");
const { skillGraph, readSkillFile, skillFile, nextDesignSkills, searchSkills } =
  load("@/lib/skills/workflow");
const { designMeasurements } = load("@/lib/skills/designMeasurements");
const { parseProof, renderProof } = load("@/lib/artwork/typeProof");

const cases = [
  ["视觉排版诊断与优化", "visual-layout", "poster-single-edit"],
  ["视觉层级与单点精修", "critique-composition", "poster-single-edit"],
  ["中文排版与字阶校样", "cjk-typesetting", "editable-type-layout"],
  ["网格间距与跨幅重排", "layout-grid", "channel-relayout"],
  ["审美定向三视角", "aesthetic-direction", "visual-prompt-studio"],
  ["视觉规范与材质转译", "approved-guide", "brand-check"],
  ["界面质感与状态审查", "interface-states", "mobile-empty"],
  ["可编辑文字层排样", "editable-type-layout", undefined],
];
test("design capabilities have one entry each, keep existing ids, and route only finished text", () => {
  for (const [query, id, next] of cases) {
    const skills = searchSkills(all, query);
    assert.deepEqual(
      skills.map((x) => x.id),
      [id],
    );
    const skill = skills[0];
    assert.equal(skill.responseMode, "visual-text");
    assert.equal(readSkillFile(skillFile(skill)).responseMode, "visual-text");
    const { nodes, edges } = skillGraph(skill, {
      subject: "菜单",
      details: "保留 ¥28",
      references: Array.from({ length: 4 }, (_, i) => ({
        name: "稿" + i,
        url: "/" + i + ".jpg",
      })),
    });
    assert.deepEqual(
      nodes.map((n) => n.data.nodeType),
      ["upload", "upload", "upload", "upload", "text", "text"],
    );
    const result = nodes.at(-1);
    assert.equal(result.data.textSkillId, id);
    assert.equal(edges.filter((e) => e.target === result.id).length, 5);
    assert(!nextDesignSkills(result).length);
    result.data.status = "done";
    assert.equal(nextDesignSkills(result)[0]?.id, next);
    result.data.content = "";
    assert(!nextDesignSkills(result).length);
  }
  assert.equal(
    all.find((s) => s.id === "channel-relayout").workflow.deliverables.length,
    3,
  );
});

test("CJK and grid arithmetic uses the brief, rejects mixed units and ambiguous dimensions", () => {
  const calc = (text) => designMeasurements("cjk-typesetting", text);
  const menu =
    "网页卡片宽328 CSS px，两边各16，右侧价格留64，列间距12。标题18px。原文“燕麦冰拿铁”";
  assert.match(calc(menu), /220 px[\s\S]*5 字.*90 px/);
  assert.match(
    calc("容器宽420，左右内边距各20，价格区宽72，列间距8"),
    /300 px/,
  );
  assert.equal(calc(menu + "，卡片宽400"), "");
  assert.equal(calc(menu.replace("各16", "各16%")), "");
  assert.equal(calc("标题18px"), "");
  assert.equal(designMeasurements("creative-brainstorm", menu), "");
  assert.match(
    designMeasurements(
      "layout-grid",
      "海报宽1080高1440，边距左右各72，6列，列沟24，跨三列",
    ),
    /136 px[\s\S]*456 px/,
  );
  assert.match(
    designMeasurements(
      "layout-grid",
      "画布宽960，左右各40，8列，沟宽16，跨4列",
    ),
    /96 px[\s\S]*432 px/,
  );
});
const base = {
  width: 900,
  height: 600,
  background: "#ffffff",
  avoid: [[600, 0, 300, 600]],
  layers: [
    { text: "<茶&水>", x: 40, y: 60, w: 440, size: 50, color: "#222222" },
    { text: "¥28", x: 40, y: 160, w: 250, size: 40, color: "#EEEEEE" },
  ],
};
test("editable proof uses escaped text and warns about faint layers", () => {
  const { svg, faint } = renderProof(JSON.stringify(base), () => 120);
  assert.deepEqual(faint, [2]);
  assert.match(svg, /&lt;茶&amp;水&gt;/);
  assert.equal((svg.match(/<text /g) || []).length, 2);
  assert.match(svg, /¥28/);
});
test("invalid model replies cannot be exported as layout proofs", () => {
  const bad = (patch) =>
    JSON.stringify({
      ...base,
      layers: [{ ...base.layers[0], ...patch }, base.layers[1]],
    });
  for (const patch of [
    { x: -1 },
    { x: 200 },
    { y: 151 },
    { text: "x\ny" },
    { size: -1 },
    { color: "red" },
    { text: 1 },
    { w: "500" },
  ])
    assert.throws(() => parseProof(bad(patch)));
  assert.throws(() => renderProof(bad({}), () => 501), /过宽/);
  assert.throws(
    () => parseProof(bad({}).replace('"layers":', '"layers":[],"layers":')),
    /一个 layers/,
  );
  assert.throws(() => parseProof('{"error":"请补原文"}'), /补原文/);
  assert.throws(() => parseProof("bad JSON"), /不完整/);
});

test("design review reuses measured reference tone and dominant colors", () => {
  const { reviewEvidence } = load("@/lib/skills/referenceStyle");
  const sample = new Uint8ClampedArray([
    247, 240, 215, 255, 247, 240, 215, 255, 247, 240, 215, 255, 12, 42, 32, 255,
  ]);
  const summary = reviewEvidence(sample, 2, 0);
  assert.match(summary, /图1.*偏亮.*#F7F0D7 约75%.*#0C2A20 约25%/);
});

test("review nodes show only editable brief and send validated widths with a brand font", async (t) => {
  const { MockAgent } = require("undici");
  const { publicConnection } = load("@/lib/providers/addresses");
  const { POST } = load("@/app/api/agent/route");
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  const skill = all.find((s) => s.id === "cjk-typesetting");
  const details =
    "卡片宽328，两侧各16，价格留64，列间距12。原文“冰拿铁”“¥28”。";
  const { nodes } = skillGraph(skill, { subject: "菜单", details });
  const prompt = nodes[1].data.content;
  assert.equal(prompt, "菜单\n" + details);
  let payload;
  mock
    .get("https://design.example")
    .intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(async ({ body }) => {
      payload = await new Response(body).json();
      return {
        statusCode: 200,
        data: {
          choices: [{ message: { content: "冰拿铁放左侧，¥28 右对齐" } }],
        },
      };
    });
  const origin = "http://localhost:3000";
  const result = await POST(
    new Request(origin + "/api/agent", {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        skill: { id: skill.id },
        prompt,
        brandKit: { name: "山野", fontFamily: "示例黑体" },
        apiConfig: {
          llmApiKey: "fixture",
          llmBaseUrl: "https://design.example/v1",
          llmModel: "test-model",
        },
      }),
    }),
  );
  assert.equal(result.status, 200);
  const response = await result.json();
  assert.match(payload.messages[0].content, /示例黑体/);
  assert.match(payload.messages[1].content, /220 px/);
  assert.equal(response.estimatedCredits, 0);
  assert.deepEqual(
    response.plannedNodes.map((n) => n.nodeType),
    ["text", "text"],
  );
  assert.match(response.plannedNodes[1].content, /220 px[\s\S]*¥28/);
  mock.assertNoPendingInterceptors();
});

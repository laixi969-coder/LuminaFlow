const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { createJiti } = require("jiti");
const { MockAgent } = require("undici");
const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { OFFICIAL_SKILLS } = load("@/data/skills");
const { searchSkills, skillGraph, skillFile, readSkillFile } = load("@/lib/skills/workflow");
const { publicConnection } = load("@/lib/providers/addresses");
const { POST } = load("@/app/api/agent/route");
const brief = { subject: "咖啡菜单", details: "右侧预留价格区", reference: { name: "菜单", url: "/menu.jpg" } };

test("design skills are searchable and preserve the reference and deliverable on export", () => {
  for (const [name, type] of [["视觉提示词设计", "text"], ["海报构图评审", "text"], ["像素拼贴封面", "image"]]) {
    const [skill] = searchSkills(OFFICIAL_SKILLS, name);
    assert.equal(skill.name, name);
    const imported = { ...readSkillFile(skillFile(skill)), id: "imported", source: "custom" };
    for (const version of [skill, imported]) {
      const { nodes, edges } = skillGraph(version, brief);
      assert.deepEqual(nodes.map(n => n.data.nodeType), ["upload", "text", type]);
      const output = nodes[2];
      assert.equal(output.data.status, "idle");
      assert.ok(edges.some(e => e.source === nodes[0].id && e.target === output.id));
      if (type === "text") assert.equal(output.data.textSkillId, version.id);
      else assert.equal(output.data.aspectRatio, "3:4");
    }
  }
});

test("canvas review sends selected image pixels and returns only a written review", async t => {
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  const image = "data:image/jpeg;base64,/9j/2Q==";
  let submitted;
  mock.get("https://vision.example").intercept({ path: "/v1/chat/completions", method: "POST" })
    .reply(async ({ body }) => {
      submitted = await new Response(body).json();
      return { statusCode: 200, data: { choices: [{ message: { content: "将日期移近标题，以便成组阅读。" } }] } };
    });
  const url = "http://localhost:3000";
  const run = referenceImage => POST(new Request(url + "/api/agent", {
    method: "POST", headers: { "Content-Type": "application/json", origin: url },
    body: JSON.stringify({ skill: { id: "critique-composition" }, prompt: brief.details, referenceImage,
      apiConfig: { llmBaseUrl: "https://vision.example/v1", llmModel: "vision-model", llmApiKey: "fixture" } }),
  }));
  assert.equal((await run("https://example.org/menu.jpg")).status, 400);
  const res = await run(image);
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.deepEqual(submitted.messages[1].content, [{ type: "text", text: brief.details }, { type: "image_url", image_url: { url: image } }]);
  assert.deepEqual(result.plannedNodes.map(n => n.nodeType), ["text", "text"]);
  assert.equal(result.plannedNodes[1].content, "将日期移近标题，以便成组阅读。");
  assert.equal(result.estimatedCredits, 0);
  mock.assertNoPendingInterceptors();
});

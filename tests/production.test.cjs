const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { MockAgent } = require("undici");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { OFFICIAL_SKILLS } = load("@/data/skills");
const { productionSkills } = load("@/data/productionSkills");
const { skillGraph, skillFile, readSkillFile } = load("@/lib/skills/workflow");
const { inputImages, referenceLimit, requireSupportedImages } = load("@/lib/skills/references");
const { kitPlan, slotDirections, productFacts } = load("@/lib/kit");
const { affectedPlan } = load("@/lib/affectedNodes");
const { reviewBatch, revisionGraph, suggestRules, commissionPlan } = load("@/lib/production");
const { readDetections, splitLayers, samplePatch, detector } = load("@/lib/artwork/extract");
const skill = (id) => productionSkills.find((s) => s.id === id);
const references = [
  { name: "包装", url: "/product.jpg", role: "商品外观" },
  { name: "夕阳", url: "/scene.jpg", role: "光色" },
];
const brand = { id: "green", name: "春茶", rules: [{ text: "包装不能压字" }] };
const brief = { subject: "新品", details: "上新套图", brand, references };

test("the ten production workflows have distinct IDs and portable deliverables", () => {
  assert.equal(productionSkills.length, 10);
  assert.equal(new Set(OFFICIAL_SKILLS.map((s) => s.id)).size, OFFICIAL_SKILLS.length);
  for (const s of productionSkills) {
    assert.ok(OFFICIAL_SKILLS.some((o) => o.id === s.id));
    const restored = readSkillFile(skillFile(s));
    assert.deepEqual(
      restored.workflow.deliverables.map((o) => o.name),
      s.workflow.deliverables.map((o) => o.name),
    );
    assert.equal(restored.responseMode, s.responseMode);
  }
  const { nodes } = skillGraph(skill("live-graphics"), brief);
  const media = nodes.filter((n) => n.data.nodeType === "image");
  assert.equal(media.length, 3);
  assert.ok(media.every((n) => n.data.prompt.includes("假文字")));
});

test("image work and written reviews use the same ordered reference roles, brand and capability checks", () => {
  for (const id of ["reference-director", "sku-check"]) {
    const { nodes, edges } = skillGraph(skill(id), brief);
    const target = nodes.at(-1);
    assert.equal(target.data.status, "idle");
    assert.equal(target.data.textSkillId, id === "sku-check" ? id : undefined);
    const parents = nodes.filter((n) => edges.some((e) => e.source === n.id && e.target === target.id));
    assert.deepEqual(inputImages(parents), references);
    assert.match(nodes[2].data.content, /图2「夕阳」仅参考光色/);
    assert.match(nodes[2].data.content, /包装不能压字/);
  }
  assert.throws(
    () => skillGraph(skill("sku-check"), { ...brief, references: Array(5).fill(references[0]) }),
    /四张/,
  );
  assert.throws(
    () => requireSupportedImages(references, referenceLimit("fal", "fal-ai/imagen4/preview")),
    /最多/,
  );
  assert.doesNotThrow(() => requireSupportedImages(references, referenceLimit("fal", "fal-ai/flux-2-pro")));
  assert.equal(referenceLimit("openai-compat", "gpt-image-1.5"), 4);
});

test("the kit only skips accepted and pending slots for the selected SKU and settings", () => {
  const slots = Object.keys(slotDirections);
  const run = (index, status, accepted = true, signature = "a") => ({
    status,
    outputUrl: status === "succeeded" ? "/a.jpg" : undefined,
    kit: { signature, slot: slots[index], trial: index === 0, accepted },
  });
  const trial = run(0, "succeeded", false);
  const plan = (tasks) => kitPlan(slots, tasks, "a", slots[0]);
  assert.equal(productFacts({ name: "洁面乳", sku: "GRN", sellingPoints: "温和" }), "洁面乳 · GRN · 温和");
  assert.equal(plan([trial]).remaining.length, 9);
  assert.equal(plan([trial]).first, trial);
  const chosen = run(0, "succeeded");
  assert.equal(plan([chosen]).remaining.length * 4, 32);
  const result = plan([
    chosen,
    run(1, "running"),
    run(2, "failed"),
    run(3, "succeeded", true, "b"),
    run(4, "queued"),
  ]);
  assert.equal(result.first, undefined);
  assert.equal(result.trial, slots[2]);
  assert.deepEqual(result.remaining, [slots[2], slots[3], ...slots.slice(5)]);
  assert.equal(kitPlan(slots.slice(1), [chosen], "a", slots[1]).saved.length, 0);
});

test("a revision keeps the locked source and all feedback open until approval", () => {
  const base = {
    id: "base",
    position: { x: 0, y: 0 },
    data: { label: "A", nodeType: "image", outputUrl: "/a", approved: true, status: "done" },
  };
  const notes = ["价格改成89，字号加大", "价格改成79，字号缩小"].map((content, i) => ({
    id: "n" + i,
    position: { x: 0, y: i },
    data: { nodeType: "text", reviewState: "open", content },
  }));
  const project = { nodes: [base, ...notes], edges: notes.map((n) => ({ source: base.id, target: n.id })) };
  const ids = notes.map((n) => n.id);
  assert.deepEqual(reviewBatch(project, ids).conflicts, ["尺寸", "数值"]);
  assert.throws(() => revisionGraph(project, ids, " "), /核对/);
  const result = revisionGraph(project, ids, "价格改成89");
  assert.equal(result.nodes[0], base);
  assert.equal(project.nodes.length, 3);
  assert.equal(result.version.data.status, "idle");
  assert.deepEqual(result.version.data.revisionNoteIds, ids);
  assert.ok(notes.every((n) => n.data.reviewState === "open"));
  assert.deepEqual(
    affectedPlan(result, {}, "", []).map((s) => s.id),
    [result.version.id],
  );
  assert.throws(() => revisionGraph({ ...project, edges: project.edges.slice(0, 1) }, ids, "改图"), /同一张/);
});

test("detection ignores invalid regions and generates independent repair, text and cutout layers", () => {
  const data = [
    { kind: "text", box: [-8, 100, 400, 210], label: " 99 ", color: "#fff123" },
    { kind: "object", box: [500, 0, 1000, 1000], label: "瓶身" },
    { kind: "text", box: [0, 0, 0, 0], label: "x" },
    { kind: "code", box: [0, 0, 1000, 1000], label: "y" },
  ];
  const detected = readDetections(JSON.stringify(data));
  assert.equal(detected[0].x, 0);
  assert.equal(detected[0].label, "99");
  const layers = splitLayers(detected);
  assert.deepEqual(
    layers.map((l) => l.kind),
    ["repair", "repair", "text", "cutout"],
  );
  assert.equal(new Set(layers.map((l) => l.id)).size, 4);
  const pixels = new Uint8ClampedArray(Array(9).fill([18, 110, 190, 255]).flat());
  pixels.set([0, 0, 0, 255], 16);
  const before = pixels.slice();
  assert.deepEqual([...samplePatch(pixels, 3, 3, 1, 1, 1, 1)], [18, 110, 190, 255]);
  assert.deepEqual(pixels, before);
});

test("memory suggestions exclude other brands, open notes, deleted projects and existing rules", () => {
  const project = (name, brandKitId = "green", reviewState = "resolved") => ({
    name,
    brandKitId,
    nodes: ["标题靠左", "包装不能压字"].map((content) => ({ data: { content, reviewState } })),
  });
  const projects = [
    project("a"),
    project("b", "red"),
    project("c", "green", "open"),
    { ...project("d"), deleted: true },
  ];
  assert.deepEqual(suggestRules(projects, brand), []);
  assert.deepEqual(suggestRules([...projects, project("e")], brand), [["标题靠左", ["a", "e"]]]);
});

test("commissions preview deltas and stop on missing assets, wrong brand or projected overspend", () => {
  const assets = ["a", "b"].map((id) => ({ id, name: id, url: "/" + id, type: "image" }));
  const prior = {
    id: "past",
    brandKitId: "green",
    nodes: [{ data: { textSkillId: "competitive-brief", status: "done", content: "上期证据" } }],
  };
  const job = {
    details: "对比",
    brandKitId: "green",
    attachments: ["a", "b"],
    targetProjectId: prior.id,
    runs: [{ projectId: prior.id, attachments: ["a"] }],
  };
  const preview = (extra = {}, id = "competitive-brief") =>
    commissionPlan({ ...job, ...extra }, skill(id), assets, [brand], [prior]);
  assert.equal(preview().reason, "");
  assert.equal(preview().history, "上期证据");
  assert.deepEqual(preview().fresh, ["b"]);
  assert.match(preview({ attachments: ["a"] }).details, /没有新增/);
  assert.match(preview({ brandKitId: null }).reason, /品牌/);
  assert.match(preview({ attachments: ["missing"] }).reason, /附件/);
  assert.match(preview({ targetProjectId: "gone" }).reason, /画布/);
  assert.match(preview({ creditLimit: 32 }, "channel-relayout").reason, /上限/);
  assert.equal(preview({ creditLimit: 33 }, "channel-relayout").estimate, 33);
});

const image1 = "data:image/jpeg;base64,/9j/2Q==",
  image2 = "data:image/jpeg;base64,/9j/3Q==";
const request = (name, body) =>
  load("@/app/api/" + name + "/route").POST(
    new Request("http://localhost:3000/api/" + name, {
      method: "POST",
      headers: { origin: "http://localhost:3000", "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
function provider(t) {
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  const { publicConnection } = load("@/lib/providers/addresses");
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  return mock;
}
test("the vision API receives both thumbnails and accepts the editor detection workflow", async (t) => {
  const mock = provider(t);
  const run = (skill, referenceImages) =>
    request("agent", {
      prompt: "核对",
      skill,
      referenceImages,
      apiConfig: { llmBaseUrl: "https://vision.example/v1", llmModel: "vision", llmApiKey: "fixture" },
    });
  assert.equal((await run(skill("sku-check"), Array(5).fill(image1))).status, 400);
  for (const s of [skill("sku-check"), detector]) {
    let sent;
    mock
      .get("https://vision.example")
      .intercept({ method: "POST", path: "/v1/chat/completions" })
      .reply(async ({ body }) => {
        sent = await new Response(body).json();
        return { statusCode: 200, data: { choices: [{ message: { content: "[]" } }] } };
      });
    const res = await run(s, [image1, image2]);
    const data = await res.json();
    assert.equal(res.status, 200, data.error);
    assert.deepEqual(
      sent.messages[1].content.slice(1).map((im) => im.image_url.url),
      [image1, image2],
    );
    assert.equal(data.plannedNodes[1].content, "[]");
  }
  mock.assertNoPendingInterceptors();
});
test("FLUX edit sends both images in order and unsupported models reject extra references", async (t) => {
  const mock = provider(t);
  const base = "https://queue.fal.run";
  const run = (model, additionalImages) =>
    request("generate", {
      appSlug: "image-generate",
      prompt: "合成",
      referenceImageUrl: image1,
      additionalImages,
      apiConfig: { imageProtocol: "fal", imageBaseUrl: base, imageModel: model, imageApiKey: "fixture" },
    });
  const unsupported = await run("fal-ai/imagen4/preview", [image2]);
  assert.equal(unsupported.status, 400);
  assert.equal((await unsupported.json()).submitted, false);
  let sent;
  const path = "/fal-ai/flux-2-pro/requests/reference-test";
  mock
    .get(base)
    .intercept({ path: path + "/status" })
    .reply(200, { status: "COMPLETED" });
  mock
    .get(base)
    .intercept({ path })
    .reply(200, { images: [{ url: "https://example.org/result.jpg" }] });
  mock
    .get(base)
    .intercept({ method: "POST", path: "/fal-ai/flux-2-pro/edit" })
    .reply(async ({ body }) => {
      sent = await new Response(body).json();
      return {
        statusCode: 200,
        data: {
          request_id: "reference-test",
          status_url: base + path + "/status",
          response_url: base + path,
        },
      };
    });
  const res = await run("fal-ai/flux-2-pro", [image2]);
  const data = await res.json();
  assert.equal(res.status, 200, data.error);
  assert.deepEqual(sent.image_urls, [image1, image2]);
  mock.assertNoPendingInterceptors();
});

test("a length-truncated creative vote cannot reach production even when its JSON looks complete", async (t) => {
  const mock = provider(t);
  mock
    .get("https://vision.example")
    .intercept({ method: "POST", path: "/v1/chat/completions" })
    .reply(200, {
      choices: [
        { finish_reason: "length", message: { content: JSON.stringify({ winner: "B", reason: "比稿" }) } },
      ],
    });
  const res = await request("agent", {
    director: "write",
    directorPurpose: "judge",
    skill: { id: "creative-brainstorm" },
    prompt: "选择构图方向",
    apiConfig: { llmBaseUrl: "https://vision.example/v1", llmModel: "vision", llmApiKey: "fixture" },
  });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /截断/);
});

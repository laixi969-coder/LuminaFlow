const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createJiti } = require("jiti");
const values = new Map();
global.window = new EventTarget();
global.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
};
const load = createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { makePlan, chosenDirection, signature, pricePlan } = load("@/lib/director/plan");
const { sourceStamp } = load("@/lib/artwork/layout");
const { runDirector, editPlan, mediaPrompt } = load("@/lib/director/run");
const { useStudioStore: store } = load("@/store/useStudioStore");
const request = "为春山乌龙做三套创意比稿，择优制作一张海报，售价 28 元";
function project(options) {
  const p = makePlan({
    request,
    selection: ["poster-production"],
    mode: "live",
    strategy: "confirm",
    ...options,
  });
  const { id } = store.getState().createProject("比稿", p.nodes, p.edges, p.director);
  const current = () => store.getState().projects.find((item) => item.id === id);
  return { id, current, run: () => runDirector(id, new AbortController().signal) };
}
function mockAgent(t, concepts, winner = "A", onGenerate) {
  const calls = [];
  t.mock.method(global, "fetch", async (url, options) => {
    if (url === "/api/activity") return Response.json({});
    if (url === "/api/env-status") return Response.json({ llm: true, image: true });
    const body = JSON.parse(options.body);
    if (url === "/api/generate" && onGenerate) return onGenerate(body);
    assert.equal(url, "/api/agent");
    calls.push(body);
    let content = "窗上雨滴和杯中涟漪相接，350 mL 茶罐。券后价28，满100减20，原价￥３９。";
    if (body.directorPurpose === "judge") {
      const vote = typeof winner === "function" ? await winner() : winner;
      content = JSON.stringify(
        typeof vote === "string" ? { winner: vote, reason: "对比竹影、雨窗及印章，选择 " + vote } : vote,
      );
    } else if (body.directorPurpose === "concept") {
      const concept = concepts.shift();
      content = typeof concept === "function" ? await concept() : concept;
    }
    return Response.json({ content, providerMode: "live" });
  });
  return calls;
}
beforeEach(() => {
  values.clear();
  store.setState(store.getInitialState(), true);
});

test("a human choice goes straight to the matching artwork and never requests a conflicting vote", async (t) => {
  const calls = mockAgent(t, ["竹影", "雨窗", "印章"]);
  const { id, current, run } = project({ choice: "B", variant: "brand" });
  assert.match(await run(), /确认创意方向/);
  const p = current();
  const judge = p.director.steps.find((s) => s.purpose === "judge");
  const note = p.nodes.find((n) => n.id === judge.id).data.outputNote;
  assert.match(note, /人工选择 B/);
  assert.doesNotMatch(note, /竹影|印章/);
  assert.equal(p.director.design.variant, "emotion");
  assert.match(chosenDirection(p), /雨窗/);
  assert.deepEqual(
    calls.map((c) => c.directorPurpose),
    ["concept", "concept", "concept"],
  );
  editPlan(id, { strategy: "step" });
  await run();
  assert.match(calls.at(-1).prompt, /雨窗/);
  assert.doesNotMatch(calls.at(-1).prompt, /竹影|印章/);
});

test("a duplicate direction is retried independently before judging or charging for images", async (t) => {
  const calls = mockAgent(t, ["方案 A：茶罐斜切竹影。", "方案 B：茶罐 斜切竹影。", "雨窗", "印章"]);
  const { current, run } = project();
  await assert.rejects(run(), /重复/);
  assert.equal(calls.length, 2);
  assert.equal(current().director.spent, 0);
  assert.match(await run(), /确认创意方向/);
  assert.equal(calls.length, 5);
  assert.notEqual(calls[1].prompt, calls[2].prompt);
  assert.match(calls.at(-1).prompt, /竹影/);
  assert.match(calls.at(-1).prompt, /雨窗/);
  assert.match(calls.at(-1).prompt, /印章/);
  assert.match(chosenDirection(current()), /竹影/);
});

test("preview honours each explicit route without contacting the model and otherwise defaults to A", async (t) => {
  t.mock.method(global, "fetch", (url) => {
    assert.equal(url, "/api/activity");
    return Promise.resolve(Response.json({}));
  });
  for (const [choice, variant] of [
    ["A", "product"],
    ["B", "emotion"],
    ["C", "brand"],
    [undefined, "product"],
  ]) {
    const { id, current, run } = project({ mode: "preview", choice });
    assert.match(await run(), /确认创意方向/);
    assert.equal(current().director.design.variant, variant);
    assert.match(chosenDirection(current()), new RegExp("方案 " + (choice || "A")));
    editPlan(id, { strategy: "step" });
    await run();
    const visual = current().director.steps.find((s) => s.skill === "visual-prompt-studio");
    const prompt = current().nodes.find((n) => n.id === visual.id).data.content;
    assert.ok(prompt.includes(chosenDirection(current())));
  }
});

test("a long brief leaves room to compare all three candidates within the 6000-character agent limit", async (t) => {
  const calls = mockAgent(
    t,
    ["竹影", "雨窗", "印章"].map((text) => text.repeat(550)),
  );
  const { run } = project({
    request: request + "，主标题「雨落茶山」",
    product: "商品资料🌿".repeat(800),
    facts: { verified: "罐装 350 mL", pending: "原产地", forbidden: "全网第一" },
    brand: { name: "春山", forbiddenRules: "不得遮挡瓶标" },
    brandMemory:
      "通用品牌约定 · 保留包装原色\n仅用于小红书品牌约定 · " +
      "茶园".repeat(160) +
      "\n仅用于小红书复盘建议 · 缩略图先认商品",
  });
  assert.match(await run(), /确认创意方向/);
  assert.equal(calls.length, 4);
  for (const { prompt } of calls) {
    assert.ok(prompt.length <= 6000);
    assert.doesNotMatch(prompt, /[\uD800-\uDFFF]/u);
    for (const text of [
      request,
      "最终海报标题 雨落茶山",
      "最终价签 ¥28",
      "罐装 350 mL",
      "原产地",
      "全网第一",
      "不得遮挡瓶标",
      "通用品牌约定 · 保留包装原色",
      "仅用于小红书复盘建议 · 缩略图先认商品",
    ])
      assert.ok(prompt.includes(text), "missing " + text);
  }
  const { prompt } = calls.at(-1);
  for (const text of ["竹影", "雨窗", "印章"]) assert.ok(prompt.includes(text.repeat(200)));
});

test("short briefs pass through intact once and long inherited directions keep channel labels", async (t) => {
  const calls = mockAgent(t, ["竹影", "雨窗", "印章", "竹影", "雨窗", "印章"]);
  const short = project({ memory: "竹林做背景\n仅用于小红书复盘建议 · 前景留白" });
  await short.run();
  const brief = short.current().nodes.find((n) => n.id === short.current().director.brief).data.content;
  for (const { prompt } of calls) assert.equal(prompt.split(brief).length, 2);
  const long = project({
    product: "规格资料".repeat(1200),
    memory: "竹林做背景" + "保留绿色".repeat(710) + "\n仅用于小红书复盘建议 · 前景留白",
  });
  await long.run();
  for (const { prompt } of calls.slice(4)) {
    assert.ok(prompt.length <= 6000);
    assert.match(prompt, /沿用方向 竹林做背景/);
    assert.match(prompt, /仅用于小红书复盘建议 · 前景留白/);
  }
});

test("late votes cannot change a replacement node, its status or its design", async (t) => {
  const { id, current, run } = project({ variant: "product" });
  const judge = current().director.steps.find((s) => s.purpose === "judge");
  mockAgent(t, ["竹影", "雨窗", "印章"], () => {
    editPlan(id, { design: { variant: "emotion", ink: "#123456" } });
    store
      .getState()
      .updateNodeData(id, judge.id, { status: "done", content: "新稿", outputNote: "人工选定" });
    return "C";
  });
  await assert.rejects(run(), /任务已变更/);
  assert.deepEqual(current().director.design, { variant: "emotion", ink: "#123456" });
  const data = current().nodes.find((n) => n.id === judge.id).data;
  assert.equal(data.status, "done");
  assert.equal(data.outputNote, "人工选定");
  assert.equal(data.content, "新稿");
});

test("a failed concept cannot undo a reset while the model is responding", async (t) => {
  const { id, current, run } = project();
  const first = current().director.steps.find((s) => s.purpose === "concept");
  mockAgent(t, [
    () => {
      store.getState().updateNodeData(id, first.id, { status: "idle", outputNote: "已重置" });
      throw Error("旧任务超时");
    },
  ]);
  await assert.rejects(run(), /旧任务超时/);
  const data = current().nodes.find((n) => n.id === first.id).data;
  assert.equal(data.status, "idle");
  assert.equal(data.outputNote, "已重置");
});

test("a pending concept cannot overwrite a revised brief or proceed to the next vote", async (t) => {
  const { id, current, run } = project();
  const { brief, steps } = current().director;
  const first = steps.find((s) => s.purpose === "concept");
  const calls = mockAgent(t, [
    () => {
      store.getState().updateNodeData(id, brief, { content: "改用白瓷茶杯" });
      return "过时的铁罐";
    },
  ]);
  await assert.rejects(run(), /任务已变更/);
  assert.equal(calls.length, 1);
  const data = current().nodes.find((n) => n.id === first.id).data;
  assert.equal(data.status, "error");
  assert.notEqual(data.content, "过时的铁罐");
});

test("an in-flight vote respects a new direction even when the candidates have not changed", async (t) => {
  const { id, current, run } = project({ variant: "product" });
  mockAgent(t, ["竹影", "雨窗", "印章"], () => {
    editPlan(id, { design: { ...current().director.design, variant: "emotion" } });
    return "C";
  });
  await assert.rejects(run(), /任务已变更/);
  assert.equal(current().director.design.variant, "emotion");
  assert.ok(!chosenDirection(current()));
});

test("a vote on an edited candidate is discarded and the retry compares the corrected candidates", async (t) => {
  const { id, current, run } = project({ variant: "product" });
  const judge = current().director.steps.find((s) => s.purpose === "judge");
  let firstVote = true;
  const calls = mockAgent(t, ["竹影", "雨窗", "印章"], () => {
    if (!firstVote) return "B";
    firstVote = false;
    store.getState().updateNodeData(id, judge.inputs[1], { content: "山间茶田" });
    return "C";
  });
  await assert.rejects(run(), /任务已变更/);
  assert.equal(current().director.design.variant, "product");
  assert.equal(current().nodes.find((n) => n.id === judge.id).data.status, "error");
  assert.match(await run(), /确认创意方向/);
  assert.match(calls.at(-1).prompt, /山间茶田/);
  assert.equal(calls.length, 5);
  assert.match(chosenDirection(current()), /山间茶田/);
});

test("a valid vote updates the direction and content together without reverting a newer design edit", async (t) => {
  const { id, current, run } = project({ variant: "product" });
  mockAgent(t, ["竹影", "雨窗", "印章"], () => {
    editPlan(id, { design: { ...current().director.design, ink: "#123456" } });
    return "B";
  });
  const snapshots = [];
  const unsubscribe = store.subscribe(() => {
    const p = current();
    if (p.director.design.variant === "emotion") snapshots.push(chosenDirection(p));
  });
  t.after(unsubscribe);
  assert.match(await run(), /确认创意方向/);
  assert.equal(current().director.design.ink, "#123456");
  assert.ok(snapshots.length && snapshots.every((choice) => /雨窗/.test(choice)));
});

for (const choice of ["B", "C"]) {
  for (const manual of [false, true]) {
    test(`${manual ? "explicit" : "automatic"} ${choice} determines the actual clean plate request`, async (t) => {
      const controller = new AbortController();
      let submitted;
      const calls = mockAgent(t, ["竹影", "雨窗", "印章"], manual ? "A" : choice, (body) => {
        submitted = body;
        controller.abort();
        return Response.json({
          status: "running",
          providerMode: "live",
          externalPoll: { protocol: "fal", kind: "image", taskId: "sample" },
        });
      });
      const { id } = project({
        request: request.replace("一张海报", "一张1:1海报"),
        strategy: "auto",
        variant: "product",
        choice: manual ? choice : undefined,
      });
      await runDirector(id, controller.signal);
      assert.equal(submitted.aspectRatio, "1:1");
      assert.match(submitted.prompt, choice === "B" ? /下方/ : /左栏/);
      // The visual rewrite in the mock omits the winning motif entirely.
      assert.match(submitted.prompt, choice === "B" ? /雨窗/ : /印章/);
      assert.doesNotMatch(submitted.prompt, choice === "B" ? /印章/ : /雨窗/);
      assert.match(submitted.prompt, /350 mL 茶罐/);
      assert.doesNotMatch(submitted.prompt, /竹影|28|３９|100减20/);
      assert.equal(calls.filter((c) => c.directorPurpose === "judge").length, manual ? 0 : 1);
    });
  }
}

test("clean plates retain the packaging reference and variant without the price in the file name", () => {
  const p = makePlan({
    request,
    selection: ["poster-production"],
    mode: "live",
    strategy: "auto",
    references: [{ name: "春山乌龙350ml券后价28.png", url: "/tea.png", role: "商品外观" }],
  });
  const image = p.director.steps.find((s) => s.action === "image");
  const inputs = image.inputs.map((id) => p.nodes.find((n) => n.id === id));
  const prompt = mediaPrompt(p, image, inputs, request);
  assert.match(prompt, /春山乌龙350ml/);
  assert.doesNotMatch(prompt, /28/);
});

test("an explicit title preserves the amount until the customer reprices the poster", () => {
  const p = {
    id: "spring",
    ...makePlan({
      request: "给春山乌龙做海报，主标题「仅28元的午后」，售价28元",
      mode: "preview",
      strategy: "auto",
      selection: ["poster-production"],
    }),
  };
  assert.equal(p.director.title, "仅28元的午后");
  const step = p.director.steps.find((s) => s.action === "layout");
  const data = (id) => p.nodes.find((n) => n.id === id).data;
  const base = "/spring.png";
  data(step.inputs[0]).outputUrl = base;
  Object.assign(data(step.id), {
    artwork: { sourceId: step.inputs[0], sourceStamp: sourceStamp(base), layout: { layers: [] } },
    status: "done",
    outputUrl: "/poster.png",
    outputMediaType: "image",
    inputStamp: signature(p, step),
  });
  const revised = pricePlan("只把春山乌龙海报的价格从28元改为19.90元", [p], p.id);
  assert.equal(revised.director.title, "仅19.90元的午后");
  assert.equal(revised.director.price, "19.90");
  assert.equal(p.director.title, "仅28元的午后");
});

const first = [
  "焦点｜茶罐圆口",
  "动作｜茶汤注入瓷杯",
  "构图｜茶罐居中，俯拍，视线由左向右",
  "光色｜斜射暖光",
  "取舍｜杯缘反光过亮时用黑卡挡光",
].join("\n");
const repaint = [
  "焦点｜红茶杯",
  "动作｜茶汤倒入瓷杯",
  "构图｜茶罐位于画面正中央，顶拍，视线从左往右",
  "光色｜冷灰天光",
  "取舍｜注意瓷杯高光",
].join("\n");
const alternate =
  "焦点｜打开的书页\n动作｜茶杯压住翻动的书页\n构图｜从窗缝平视\n光色｜雨后天光\n取舍｜书页虚化以免分散注意";
const last =
  "焦点｜浮雕茶章\n动作｜茶章倒影叠入山峰\n构图｜低角度对角线\n光色｜掠射光\n取舍｜虚实交界避开商标";

test("the second pitch sees the used device and cannot resubmit its action and framing in other words", async (t) => {
  const calls = mockAgent(t, [first, repaint, alternate, last]);
  const { current, run } = project();
  await assert.rejects(run(), /与方案 A 动作与构图重复.*茶汤倒入瓷杯.*顶拍/);
  assert.equal(calls.length, 2);
  assert.match(calls[1].prompt, /茶汤注入瓷杯/);
  assert.doesNotMatch(calls[1].prompt, /用黑卡挡光/);
  assert.equal(current().director.spent, 0);
  await run();
  assert.equal(calls.length, 5);
  assert.match(calls[3].prompt, /茶杯压住翻动的书页/);
  assert.equal(calls.filter((call) => call.directorPurpose === "judge").length, 1);
});

test("explicitly locked staging and a new action in the same frame remain legitimate alternatives", async (t) => {
  const calls = mockAgent(t, [
    first,
    repaint,
    alternate,
    first,
    repaint.replace("茶汤倒入瓷杯", "手指旋开罐盖"),
    last,
  ]);
  const locked = project({ request: request + "，统一采用茶罐居中，俯拍，视线由左向右" });
  assert.match(await locked.run(), /确认创意方向/);
  assert.match(await project().run(), /确认创意方向/);
  assert.equal(calls.length, 8);
});

test("the existing vote can flag semantic overlap from verifiable quotations, kept out of image instructions", async (t) => {
  const calls = mockAgent(t, [first, alternate, last], {
    winner: "C",
    reason: "浮雕将商标和山峰联系起来，依赖反射角度。",
    evidence: { A: "茶罐圆口", B: "打开的书页", C: "浮雕茶章" },
    overlap: { pair: ["A", "B"], shared: "均由杯子承接动作", change: "改用画外手势" },
  });
  const { current, run } = project();
  await run();
  assert.equal(calls.length, 4);
  const p = current();
  const node = (id) => p.nodes.find((n) => n.id === id);
  const note = node(p.director.steps.find((s) => s.purpose === "judge").id).data.outputNote;
  assert.match(note, /入选 C/);
  assert.match(note, /A「茶罐圆口」.*B「打开的书页」.*C「浮雕茶章」/);
  assert.match(note, /A 与 B 可能雷同.*改用画外手势/);
  assert.doesNotMatch(chosenDirection(p), /黑卡|书页|画外手势/);
  const image = p.director.steps.find((s) => s.action === "image");
  const prompt = mediaPrompt(p, image, image.inputs.map(node), request);
  assert.match(prompt, /茶章倒影叠入山峰/);
  assert.doesNotMatch(prompt, /黑卡|书页|画外手势|虚实交界|反射角度/);
});

test("the comparison cannot attribute invented quotations or an ungrounded overlap to an author", async (t) => {
  mockAgent(t, [first, alternate, last], {
    winner: "B",
    reason: "书页体现阅读时刻",
    evidence: { A: "珐琅杯", B: "打开的书页" },
    overlap: { pair: ["A", "B"], shared: "都是珐琅杯", change: "去掉珐琅杯" },
  });
  const { current, run } = project();
  await run();
  const p = current();
  const judge = p.director.steps.find((s) => s.purpose === "judge");
  const note = p.nodes.find((n) => n.id === judge.id).data.outputNote;
  assert.doesNotMatch(note, /珐琅杯|可能雷同/);
  assert.match(note, /茶罐圆口.*打开的书页.*浮雕茶章/);
});

test("a copied focal detail and the same staging do not count as a new pitch", async (t) => {
  const focus = "茶罐的竹叶纹饰在光线下形成微弱的立体感，是唯一的视觉焦点。";
  const one = [
    "焦点｜" + focus,
    "动作｜茶杯与茶罐呈对称姿态，茶罐的罐盖与茶杯的杯口相互呼应。",
    "构图｜茶罐为构图主轴，位于中上部，茶杯在左下方，礼盒在中下部，形成稳定的视觉三角。",
    "光色｜暖光",
    "取舍｜强化纹饰",
  ].join("\n");
  const two = [
    "**焦点**：" + focus,
    "**动作**：茶杯在左，茶罐在右，礼盒在中下部，形成稳定的视觉三角。",
    "**构图**：竖版海报，茶罐在中上部，茶杯在左下方，礼盒在中下部，形成稳定的视觉三角。",
    "**光色**：晨光",
    "**取舍**：保留礼盒",
  ].join("\n");
  const calls = mockAgent(t, [
    one,
    two,
    two.replace(/构图.*\n/, "构图｜侧逆光微距，先见杯口的竹叶倒影再拉远至双罐全貌。\n"),
    last,
  ]);
  const p = project();
  await assert.rejects(p.run(), /焦点与构图重复/);
  assert.equal(calls.length, 2);
  assert.match(await p.run(), /确认创意方向/);
});

test("a model cannot turn the field directions into a completed creative action", async (t) => {
  const { conceptFormat } = load("@/lib/director/concepts");
  const calls = mockAgent(t, [conceptFormat, first, alternate, last]);
  const p = project();
  await assert.rejects(p.run(), /复述|照抄/);
  assert.equal(calls.length, 1);
  assert.match(await p.run(), /确认创意方向/);
});

test("automatic judging sees the real package, never a layout reference as a fourth proposal", async (t) => {
  const original = [global.Image, global.document, global.window.location];
  t.after(() => {
    [global.Image, global.document, global.window.location] = original;
  });
  global.window.location = { href: "http://localhost/" };
  global.Image = class {
    naturalWidth = 32;
    naturalHeight = 32;
    async decode() {}
  };
  global.document = {
    createElement: () => ({
      getContext: () => ({
        drawImage(img) {
          this.src = img.src;
        },
        fillRect() {},
        getImageData: () => ({ data: new Uint8ClampedArray(32 * 32 * 4) }),
      }),
      toDataURL: () => "data:image/jpeg;base64,/9j/2Q==",
    }),
  };
  const calls = mockAgent(t, [first, alternate, last], "C");
  const p = project({ references: [{ name: "原罐", url: "/tea.png", role: "商品外观" }] });
  assert.match(await p.run(), /确认创意方向/);
  const judge = calls.find((c) => c.directorPurpose === "judge");
  assert.equal(judge.referenceImages.length, 1);
  assert.match(judge.prompt, /原罐/);
  assert.match(chosenDirection(p.current()), /浮雕茶章/);
  const q = project({ references: [{ name: "构图照片", url: "/layout.png", role: "构图" }] });
  const plan = q.current().director;
  assert.equal(plan.steps.find((s) => s.purpose === "judge").inputs.length, 3);
});

test("looped pitches have one vote and conflicting drafts require a retry", async (t) => {
  const calls = mockAgent(t, [first + "\n" + first, alternate + "\n" + last, alternate, last]);
  const p = project();
  await assert.rejects(p.run(), /多份不同/);
  assert.equal(calls.length, 2);
  assert.match(await p.run(), /确认创意方向/);
  assert.equal(calls.at(-1).prompt.split("茶罐圆口").length, 2);
  assert.equal(chosenDirection(p.current()).split("茶罐圆口").length, 2);
});

test("hard breaks after labels keep risk notes out of the image prompt and cannot hide a duplicate", async (t) => {
  const hardBreaks = (text) => text.replaceAll("｜", "｜  \n");
  mockAgent(t, [hardBreaks(first), repaint, alternate, last]);
  const p = project();
  await assert.rejects(p.run(), /动作与构图重复/);
  assert.match(await p.run(), /确认创意方向/);
  const current = p.current();
  const image = current.director.steps.find((s) => s.action === "image");
  const inputs = image.inputs.map((id) => current.nodes.find((n) => n.id === id));
  const prompt = mediaPrompt(current, image, inputs, request);
  assert.match(prompt, /茶汤注入瓷杯/);
  assert.doesNotMatch(prompt, /黑卡挡光/);
});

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
const { routeSkills, skills, directorExamples, readSelection } = load("@/lib/director/routing");
const { makePlan, verifyPlan, cost, completed } = load("@/lib/director/plan");
const { readReview, runDirector, editPlan, invalidate } = load("@/lib/director/run");
const { useStudioStore: store } = load("@/store/useStudioStore");
const { exportWorkspaceBackup, restoreWorkspaceBackup } = load("@/store/workspaceBackup");
const plan = (request, options = {}) =>
  makePlan({ request, selection: routeSkills(request), mode: "preview", strategy: "auto", ...options });
const deliveries = (p) =>
  p.director.steps.filter((s) => s.deliver).map((s) => p.nodes.find((n) => n.id === s.id).data.label);
beforeEach(() => {
  values.clear();
  store.setState(store.getInitialState(), true);
});

test("catalog names resolve to the original skills and can build valid plans", () => {
  for (const skill of skills.values()) {
    const ids = routeSkills(skill.name);
    assert.ok(ids.includes(skill.id), skill.name);
    const p = plan(skill.name, { references: [{ name: "商品图", url: "/images/studio/cyber-audio.webp" }] });
    verifyPlan(p);
    assert.ok(deliveries(p).length, skill.name);
  }
});
test("one-line campaigns produce only the requested media and preserve role, price and duration", () => {
  const cases = directorExamples.map(([, t]) => plan(t));
  assert.deepEqual(deliveries(cases[0]), ["可编辑海报"]);
  assert.equal(cases[0].director.title, "春山乌龙");
  assert.equal(cases[0].director.price, "28");
  assert.deepEqual(deliveries(cases[1]), ["店铺首图", "使用场景图", "详情页模块"]);
  assert.ok(deliveries(cases[2]).includes("小红书发布文案"));
  assert.equal(cases[3].nodes.find((n) => n.data.nodeType === "video").data.duration, "10s");
  assert.deepEqual(cases[4].director.cut.seconds, [5, 5, 5]);
  assert.ok(!deliveries(cases[4]).includes("使用场景图"));
  assert.equal(cost(cases[4].director.steps), 2 * 11 + 3 * (11 + 28));
  const p = plan("给咖啡做海报", { references: [{ name: "原图", url: "/cup.jpg", role: "构图" }] });
  assert.equal(p.nodes.find((n) => n.data.nodeType === "upload").data.referenceRole, "构图");
});
test("review only never generates media and missing inputs or illegal plans cannot run", () => {
  assert.throws(() => plan("只评审海报"), /待审图片/);
  const p = plan("只评审海报和品牌", { references: [{ name: "待审稿", url: "/draft.jpg" }] });
  assert.equal(cost(p.director.steps), 0);
  assert.throws(() => readSelection(["poster-production"], "只评审海报"));
  assert.throws(() => readSelection(["unknown"], "海报"));
  assert.throws(() => readSelection(["short-video-storyboard"], "不需要视频"));
  p.edges[0].source = p.edges[0].target;
  assert.throws(() => verifyPlan(p), /依赖/);
});
test("a branch reset preserves other deliverables and immutable originals", () => {
  const p = plan(directorExamples[4][1]);
  const images = p.nodes.filter(
    (n) => n.data.nodeType === "image" && p.director.steps.find((s) => s.id === n.id)?.deliver,
  );
  assert.equal(images.length, 2);
  for (const n of images) {
    n.data.status = "done";
    n.data.outputUrl = "/" + n.id;
  }
  const reset = invalidate(p, images[0].id, "增加留白");
  assert.equal(reset.find((n) => n.id === images[0].id).data.outputUrl, undefined);
  assert.ok(images[0].data.outputUrl);
  assert.equal(reset.find((n) => n.id === images[1].id).data.outputUrl, images[1].data.outputUrl);
  assert.throws(() => readReview("应该还可以"));
  assert.throws(() => readReview('{"decision":"pass"}'));
  assert.equal(readReview('{"decision":"repair","reason":"移开价签"}').decision, "repair");
});
function open(p) {
  return store.getState().createProject("试作", p.nodes, p.edges, p.director).id;
}
const get = (id) => store.getState().projects.find((p) => p.id === id);
const start = (id, signal = new AbortController().signal) => runDirector(id, signal);
test("checkpoint, single step, rehydration and repeated starts preserve progress", async () => {
  const id = open(plan("做一张海报", { strategy: "confirm" }));
  assert.match(await start(id), /确认创意方向/);
  const count = () => get(id).director.steps.filter((s) => completed(get(id), s)).length;
  assert.equal(count(), 1);
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  assert.equal(count(), 1);
  editPlan(id, { strategy: "step" });
  await start(id);
  assert.equal(count(), 2);
  const abort = new AbortController();
  abort.abort();
  await start(id, abort.signal);
  assert.equal(count(), 2);
});
test("bad or unaffordable media calls are stopped before submission", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  editPlan(id, { budget: 10 });
  const sent = [];
  t.mock.method(global, "fetch", async (url, options) => {
    sent.push(url);
    return Response.json({ llm: true, image: true, video: true, content: "文字成稿", providerMode: "live" });
  });
  await assert.rejects(start(id), /积分上限/);
  assert.ok(!sent.includes("/api/generate"));
  assert.equal(get(id).director.spent, 0);
});
test("resuming an accepted task queries the original job, never resubmits media", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  const c = new AbortController(),
    calls = [];
  t.mock.method(global, "fetch", async (url, options) => {
    calls.push(url);
    if (url === "/api/generate") {
      c.abort();
      return Response.json({
        status: "running",
        providerMode: "live",
        externalPoll: { protocol: "fal", kind: "image", taskId: "task1" },
      });
    }
    if (url === "/api/generate/poll") {
      assert.equal(JSON.parse(options.body).externalPoll.taskId, "task1");
      return Response.json({ status: "failed", error: "任务终止" });
    }
    return Response.json({ llm: true, image: true, video: true, content: "文字成稿", providerMode: "live" });
  });
  await start(id, c.signal);
  await store.persist.rehydrate();
  await assert.rejects(start(id), /任务终止/);
  assert.equal(calls.filter((v) => v === "/api/generate").length, 1);
  assert.equal(calls.filter((v) => v === "/api/generate/poll").length, 1);
  assert.equal(get(id).director.spent, 11);
});
test("model routing accepts catalog IDs, rejects fabricated skills and requires a real text channel", async (t) => {
  const { MockAgent } = require("undici");
  const { publicConnection } = load("@/lib/providers/addresses");
  const { POST } = load("@/app/api/agent/route");
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  const origin = "http://localhost:3000";
  async function send(apiConfig = {}, prompt = "面向通勤女性做咖啡杯新品推广，需要套图与社交笔记") {
    return POST(
      new Request(origin + "/api/agent", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          director: "plan",
          prompt,
          apiConfig,
        }),
      }),
    );
  }
  assert.equal((await send()).status, 409);
  const config = { llmApiKey: "test", llmBaseUrl: "https://director.example/v1", llmModel: "test" };
  for (const content of [
    '["shop-gallery","rednote-series"]',
    '["missing-skill"]',
    JSON.stringify({
      selection: ["short-video-storyboard", "poster-production", "shop-gallery"],
      guides: ["commerce-strategy", "director-emotion-shots"],
      shotCount: 4,
    }),
    JSON.stringify({ selection: ["short-video-storyboard"], guides: ["missing-skill"] }),
  ]) {
    mock
      .get("https://director.example")
      .intercept({ path: "/v1/chat/completions", method: "POST" })
      .reply(200, { choices: [{ message: { content } }] });
  }
  assert.deepEqual((await (await send(config)).json()).selection, ["shop-gallery", "rednote-series"]);
  assert.equal((await send(config)).status, 502);
  const request = "做一条15秒茶叶广告，突出香味";
  const reply = await (await send(config, request)).json();
  assert.deepEqual(reply, {
    selection: ["short-video-storyboard"],
    guides: ["commerce-strategy", "director-emotion-shots"],
    shotCount: 4,
  });
  const d = verifyPlan(plan(request, { mode: "live", ...reply }));
  assert.deepEqual(d.cut.seconds, [4, 4, 4, 3]);
  assert.equal(cost(d.steps), 4 * 39);
  assert.equal((await send(config, request)).status, 502);
});

test("a price revision creates an independent local project without billable steps", () => {
  const { signature, pricePlan } = load("@/lib/director/plan");
  const { sourceStamp } = load("@/lib/artwork/layout");
  const p = plan(directorExamples[0][1], { mode: "live" });
  const s = p.director.steps.find((s) => s.action === "layout");
  const base = p.nodes.find((n) => n.id === s.inputs[0]);
  const poster = p.nodes.find((n) => n.id === s.id);
  base.data.outputUrl = "/test.webp";
  Object.assign(poster.data, {
    status: "done",
    outputMediaType: "image",
    outputUrl: "/poster.png",
    inputStamp: signature(p, s),
    artwork: { sourceId: base.id, sourceStamp: sourceStamp(base.data.outputUrl), layout: { layers: [] } },
  });
  const q = pricePlan("只把春山乌龙海报的价格从28元改为19.90元", [p], "");
  assert.equal(verifyPlan(q).price, "19.90");
  assert.equal(p.director.price, "28");
  assert.equal(q.nodes[0].data.outputUrl, base.data.outputUrl);
  assert.deepEqual(
    q.director.steps.map((s) => s.action),
    ["layout"],
  );
  assert.equal(cost(q.director.steps), 0);
});

test("a disconnected submission cannot be silently replayed", async (t) => {
  const id = open(plan("做一张海报", { mode: "live" }));
  editPlan(id, { budget: 100 });
  let media = 0;
  t.mock.method(global, "fetch", async (url) => {
    if (url === "/api/generate") {
      media++;
      throw new TypeError("offline");
    }
    return Response.json({ llm: true, image: true, content: "方向", providerMode: "live" });
  });
  await assert.rejects(start(id), /连接中断/);
  await assert.rejects(start(id), /未知/);
  assert.equal(media, 1);
});

test("explicit image groups keep individual counts and ratios even if the router misses a skill", () => {
  for (const request of [
    directorExamples[5][1],
    "三张方形主图和两张竖屏封面不要生成视频",
    "3张1：1主图、2张9：16封面，不要视频",
  ]) {
    const chosen = readSelection(["shop-gallery"], request);
    assert.deepEqual(readSelection(chosen, request), chosen);
    for (const p of [plan(request), plan(request, { mode: "live", selection: chosen })]) {
      const d = verifyPlan(p);
      assert.deepEqual(
        d.manifest.map((m) => m.ratio),
        ["1:1", "1:1", "1:1", "9:16", "9:16"],
      );
      assert.equal(cost(d.steps), 55);
      assert.equal(d.steps.filter((s) => s.action === "video").length, 0);
      d.manifest.pop();
      assert.throws(() => verifyPlan(p), /交付清单/);
    }
  }
  assert.deepEqual(deliveries(plan("只做一张视频封面")), ["视频封面"]);
  assert.equal(cost(plan("只写3个镜头的脚本").director.steps), 0);
  assert.equal(
    cost(plan("3张主图和两张抖音封面", { selection: ["short-video-storyboard"] }).director.steps),
    55,
  );
  assert.equal(
    cost(
      plan("设计3张电商海报，不要视频", { selection: ["shop-gallery", "short-video-storyboard"] }).director
        .steps,
    ),
    33,
  );
  assert.deepEqual(deliveries(plan("做两张方形海报")), ["海报 1 · 可编辑海报", "海报 2 · 可编辑海报"]);
  const notes = plan("做小红书图文，配2张3:4封面");
  assert.equal(cost(notes.director.steps), 22);
  assert.ok(deliveries(notes).includes("小红书发布文案"));
  assert.throws(() => plan("做0张主图"), /图片数量/);
  assert.throws(() => plan("做3张2:7主图"), /画幅/);
});

test("multi-shot campaign ties each clip to its keyframe, script and final position", () => {
  const p = plan(directorExamples[6][1], { mode: "live" });
  const d = verifyPlan(p);
  assert.deepEqual(d.cut, {
    seconds: [5, 5, 5],
    ratio: "9:16",
    narration: true,
    captions: true,
    music: true,
  });
  assert.equal(cost(d.steps), 117);
  assert.deepEqual(deliveries(p), ["逐镜脚本", "广告成片"]);
  const frames = d.steps.filter((s) => s.action === "image");
  const clips = d.steps.filter((s) => s.action === "video");
  assert.ok(frames[2].inputs.includes(frames[0].id));
  const final = d.steps.find((s) => s.action === "assemble");
  assert.deepEqual(
    final.inputs.slice(1),
    clips.map((s) => s.id),
  );
  for (const n of p.nodes) n.data.status = "done";
  const reset = invalidate(p, frames[1].id, "改第二镜光线");
  const status = (id) => reset.find((n) => n.id === id).data.status;
  assert.deepEqual(
    [...clips, final].map((s) => status(s.id)),
    ["done", "idle", "done", "idle"],
  );
  d.cut.seconds[0] = 4;
  assert.throws(() => verifyPlan(p), /镜头/);
  const preview = plan("16：9 横版广告，十四秒，三个镜头，不用配音，加字幕");
  assert.deepEqual(verifyPlan(preview).cut, {
    seconds: [5, 5, 4],
    ratio: "16:9",
    narration: false,
    captions: true,
    music: false,
  });
  assert.equal(deliveries(preview).length, 4);
  assert.ok(!preview.director.steps.some((s) => s.action === "assemble"));
  assert.throws(() => plan("20秒广告，3个镜头，每镜5秒"), /总时长/);
  assert.throws(() => plan("拍广告，13个镜头"), /12 个镜头/);
  assert.equal(cost(plan("只写脚本，15秒的3个镜头").director.steps), 0);
});

test("the product photo and brand trigger independent checks on every frame", () => {
  const p = plan(directorExamples[6][1], {
    mode: "live",
    brand: { name: "清晨", primaryColor: "#333333" },
    references: [{ name: "香水原照", role: "商品外观", url: "/original.jpg" }],
  });
  const d = verifyPlan(p),
    original = p.nodes.find((n) => n.data.nodeType === "upload");
  const frames = d.steps.filter((s) => s.action === "image");
  for (const [i, frame] of frames.entries()) {
    assert.ok(frame.inputs.includes(original.id));
    const reviews = d.steps.filter((s) => s.action === "check" && s.inputs[0] === frame.id);
    assert.deepEqual(
      reviews.map((s) => s.skill),
      ["sku-check", "brand-check", "critique-composition"],
    );
    for (const check of reviews) {
      assert.ok(check.inputs.includes(original.id));
      if (i) assert.ok(check.inputs.includes(frames[0].id));
    }
  }
});

test("only the winning direction is handed off and reused after restoring a project", async (t) => {
  const { chosenDirection } = load("@/lib/director/plan");
  const id = open(plan(directorExamples[7][1], { mode: "live", strategy: "confirm" }));
  const concepts = ["青山", "雨窗", "木桌"],
    prompts = [];
  let index = 0,
    verdict = { winner: "D", reason: "无效选择" };
  t.mock.method(global, "fetch", async (url, options) => {
    assert.notEqual(url, "/api/generate");
    const body = JSON.parse(options.body);
    if (url === "/api/env-status") return Response.json({ llm: true, image: true });
    prompts.push(body.prompt);
    const content =
      body.directorPurpose === "judge"
        ? JSON.stringify(verdict)
        : body.directorPurpose === "concept"
          ? concepts[index++]
          : "绘制雨窗";
    return Response.json({ content, providerMode: "live" });
  });
  await assert.rejects(start(id), /比稿/);
  assert.equal(chosenDirection(get(id)), undefined);
  verdict = { winner: "B", reason: "雨窗比青山、木桌更契合" };
  assert.match(await start(id), /确认创意方向/);
  assert.equal(index, 3);
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  assert.match(chosenDirection(get(id)), /雨窗/);
  assert.doesNotMatch(chosenDirection(get(id)), /青山|木桌/);
  editPlan(id, { strategy: "step" });
  await start(id);
  assert.match(prompts.at(-1), /雨窗/);
  assert.doesNotMatch(prompts.at(-1), /青山|木桌/);
  assert.equal(get(id).director.spent, 0);
});

test("invalid script stops before any paid media and subtitle timings follow variable shot lengths", async (t) => {
  const { shots, subtitles } = load("@/lib/director/film");
  const id = open(plan("拍一条14秒的广告短片，3个镜头，配字幕", { mode: "live" }));
  const sent = [];
  t.mock.method(global, "fetch", async (url, options) => {
    sent.push(url);
    return Response.json({ llm: true, image: true, video: true, providerMode: "live", content: "[]" });
  });
  await assert.rejects(start(id), /分镜数量/);
  assert.ok(!sent.includes("/api/generate"));
  assert.equal(get(id).director.spent, 0);
  const cut = get(id).director.cut;
  const lines = shots(
    JSON.stringify(["开场", "发展", "收尾"].map((voice) => ({ visual: "镜头", voice }))),
    cut,
  );
  assert.match(subtitles(lines, cut), /00:00:10,000 --> 00:00:14,000\n收尾/);
});

test("the assembler requires uploaded music and writes two silent cuts with caption pixels", async (t) => {
  const { spawnSync, execFileSync } = require("node:child_process");
  if (["ffmpeg", "ffprobe"].some((tool) => spawnSync(tool, ["-version"]).error?.code === "ENOENT"))
    return t.skip("FFmpeg and ffprobe are required for the media test");
  const { POST } = load("@/app/api/remake/assemble/route");
  const ffmpeg = (args, input) =>
    execFileSync("ffmpeg", ["-v", "error", "-nostdin", ...args, "pipe:1"], { input, timeout: 15000 });
  const png = (color, size) =>
    new Blob(
      [
        ffmpeg([
          "-f",
          "lavfi",
          "-i",
          "color=c=" + color + ":s=" + size + ":d=1",
          "-frames:v",
          "1",
          "-c:v",
          "png",
          "-f",
          "image2pipe",
        ]),
      ],
      { type: "image/png" },
    );
  const form = new FormData();
  form.set("kind", "boards");
  form.set("ratio", "1:1");
  form.set("music", "yes");
  const caption = png("white", "1080x220");
  for (const color of ["red", "blue"]) {
    form.append("input", png(color, "120x120"), "frame.png");
    form.append("caption", caption, "caption.png");
    form.append("seconds", "1");
  }
  const origin = "http://localhost:3000";
  const missing = await POST(
    new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body: form }),
  );
  assert.equal(missing.status, 422);
  assert.match((await missing.json()).error, /上传并启用配乐/);
  form.delete("music");
  const res = await POST(
    new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body: form }),
  );
  if (!res.ok) assert.fail(await res.text());
  assert.equal(res.headers.get("content-type"), "video/mp4");
  const input = Buffer.from(await res.arrayBuffer());
  const streams = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", "pipe:0"], { input }),
  ).streams;
  const video = streams.find((s) => s.codec_type === "video");
  assert.equal(video.width, video.height);
  assert.ok(Math.abs(Number(video.duration) - 2) < 0.1);
  const insufficient = new FormData();
  insufficient.set("kind", "clips");
  insufficient.set("verifyClips", "yes");
  insufficient.set("ratio", "1:1");
  insufficient.set("seconds", "5");
  insufficient.set("input", new Blob([input], { type: "video/mp4" }), "short.mp4");
  const rejected = await POST(
    new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body: insufficient }),
  );
  assert.equal(rejected.status, 422);
  const reason = await rejected.json();
  assert.equal(reason.code, "SHORT_CLIP");
  assert.equal(reason.shot, 1);
  const pixel = (t, y) =>
    ffmpeg(
      [
        "-i",
        "pipe:0",
        "-ss",
        t,
        "-vf",
        "crop=2:2:450:" + y,
        "-frames:v",
        "1",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
      ],
      input,
    ).subarray(0, 3);
  assert.ok(pixel("0.5", 300)[0] > 200);
  assert.ok(pixel("1.5", 300)[2] > 200);
  assert.ok(pixel("1.5", 750).every((n) => n > 200));
  assert.equal(streams.some(s => s.codec_type === "audio"), false);
});

function finished(p) {
  const { signature } = load("@/lib/director/plan");
  for (const s of p.director.steps) {
    const data = p.nodes.find((n) => n.id === s.id).data;
    data.status = "done";
    if (data.nodeType === "text") data.content = "冷色侧光";
    else {
      data.outputUrl = "https://example.org/" + s.id;
      data.outputMediaType = s.action === "video" || s.action === "assemble" ? "video" : "image";
    }
    data.inputStamp = signature(p, s);
  }
  return p;
}

test("review can switch typography for free without resetting the paid artwork", () => {
  const { planRepair } = load("@/lib/director/run");
  const p = finished(plan(directorExamples[0][1], { mode: "live" }));
  const check = p.director.steps.find((s) => s.action === "check");
  const layout = p.nodes.find((n) => n.id === check.inputs[0]);
  layout.data.artwork = { layout: { layers: [{ kind: "text", text: "¥28", x: 0.8 }] } };
  const fix = planRepair(
    p,
    check,
    readReview('{"decision":"repair","reason":"价格置前","fix":"price-first"}'),
  );
  assert.equal(fix.credits, 0);
  assert.equal(fix.target.id, layout.id);
  assert.equal(fix.target.layoutPriority, "price-first");
  const after = invalidate(p, fix.target.id, fix.reason);
  assert.ok(after.find((n) => n.data.nodeType === "image").data.outputUrl);
  const repaint = planRepair(p, check, readReview('{"decision":"repair","reason":"商品偏色","fix":"image"}'));
  assert.equal(repaint.credits, 11);
  assert.equal(repaint.target.action, "image");
  assert.equal(
    planRepair(p, check, readReview('{"decision":"repair","reason":"改片","fix":"clip","shot":1}')),
    undefined,
  );
});

test("film review only regenerates the requested clip and downstream edit within retry limits", () => {
  const { planRepair } = load("@/lib/director/run");
  const p = finished(plan(directorExamples[6][1], { mode: "live" }));
  const d = verifyPlan(p),
    check = d.steps.find((s) => s.purpose === "film");
  const verdict = readReview('{"decision":"repair","reason":"第二镜运动跳变","fix":"clip","shot":2}');
  const repair = planRepair(p, check, verdict);
  assert.equal(repair.credits, 28);
  assert.equal(repair.target.shot, 1);
  const after = invalidate(p, repair.target.id, repair.reason);
  assert.deepEqual(
    after.filter((n) => n.data.status === "idle").map((n) => n.data.label),
    ["镜头 2 · 片段", "广告成片", "成片验收"],
  );
  assert.match(after.find((n) => n.id === repair.target.id).data.prompt, /运动跳变/);
  assert.equal(planRepair(p, check, { ...verdict, shot: 4 }), undefined);
  assert.equal(planRepair(p, check, { ...verdict, shot: undefined }), undefined);
  d.strategy = "step";
  assert.equal(planRepair(p, check, verdict), undefined);
  d.strategy = "auto";
  const edited = p.nodes.find((n) => n.id === check.inputs[0]);
  edited.data.approved = true;
  assert.equal(planRepair(p, check, verdict), undefined);
  edited.data.approved = false;
  d.retries[repair.target.id] = 2;
  assert.equal(planRepair(p, check, verdict), undefined);
  assert.throws(() => readReview('{"decision":"repair","reason":"改","fix":"clip","shot":0}'));
  assert.throws(() => readReview('{"decision":"repair","reason":"改","fix":"all"}'));
});

test("an over-budget review survives reload without dropping the original or repeating the review", async (t) => {
  const p = finished(plan(directorExamples[0][1], { mode: "live" }));
  const d = p.director,
    check = d.steps.find((s) => s.action === "check");
  const rejected = p.nodes.find((n) => n.id === check.id);
  Object.assign(rejected.data, {
    status: "error",
    directorRepair: JSON.stringify({ decision: "repair", reason: "增大留白", fix: "image" }),
  });
  d.spent = d.budget;
  const id = open(p),
    calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    calls.push(url);
    if (url === "/api/generate") {
      assert.match(JSON.parse(opts.body).prompt, /增大留白/);
      return Response.json({ error: "停止测试" }, { status: 422 });
    }
    return Response.json({ llm: true, image: true });
  });
  await assert.rejects(start(id), /已保留原稿/);
  assert.ok(get(id).nodes.find((n) => n.id === check.inputs[0]).data.outputUrl);
  assert.deepEqual(get(id).director.retries, {});
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  editPlan(id, { budget: 22 });
  await assert.rejects(start(id), /停止测试/);
  assert.equal(calls.filter((x) => x === "/api/generate").length, 1);
  assert.ok(!calls.includes("/api/agent"));
  assert.equal(get(id).director.repairs.length, 1);
});

test("confirmed brand preferences persist across projects and stay isolated by team and kit", async () => {
  const { remember, memoryFor } = load("@/lib/director/memory");
  const brand = store.getState().brandKits[0];
  const team = store.getState().activeTeamId;
  store.getState().setActiveBrandKitId(brand.id);
  const id = open(plan(directorExamples[0][1], { mode: "live", brand }));
  assert.throws(() => remember([], team, get(id), "冷色侧光"), /验收/);
  const project = finished(structuredClone(get(id)));
  assert.throws(() => remember([], "other", project, "冷色侧光"), /当前团队/);
  const records = remember([], team, project, "冷色侧光");
  const next = remember(records, team, project, "保留原色");
  assert.equal(next.length, 1);
  assert.equal(memoryFor(next, team, brand.id).text, "保留原色");
  assert.equal(memoryFor(next, "other", brand.id), undefined);
  assert.equal(memoryFor(next, team, "other"), undefined);
  const makeBrief = (options) =>
    plan("做电商主图", { brand, brandMemory: "保留原色", ...options }).nodes[0].data.content;
  assert.match(makeBrief({}), /保留原色/);
  assert.doesNotMatch(makeBrief({ brand: null }), /保留原色/);
  assert.doesNotMatch(makeBrief({ memory: "新方向" }), /保留原色/);
  store.setState({ directorMemories: next });
  const backup = exportWorkspaceBackup();
  store.setState({ directorMemories: [] });
  await restoreWorkspaceBackup(backup);
  assert.deepEqual(store.getState().directorMemories, next);
  const invalid = JSON.parse(backup);
  invalid.state.directorMemories[0].text = 23;
  await assert.rejects(restoreWorkspaceBackup(JSON.stringify(invalid)), /品牌记忆/);
  store.getState().deleteBrandKit(brand.id);
  assert.equal(store.getState().directorMemories.length, 0);
});

test("a single sentence plans the whole film; explicit timing and other deliverables constrain the budget", () => {
  const request = "给春山乌龙拍一条15秒竖屏广告，配旁白、字幕和音乐";
  const film = (t, o = {}) => verifyPlan(plan(t, { mode: "live", ...o }));
  const d = film(request);
  assert.deepEqual(d.cut, {
    seconds: [5, 5, 5],
    ratio: "9:16",
    narration: true,
    captions: true,
    music: true,
  });
  assert.equal(d.steps.filter((s) => s.action === "assemble").length, 1);
  assert.equal(d.steps.filter((s) => s.purpose === "film").length, 1);
  assert.equal(d.steps.filter((s) => s.purpose === "copy").length, 1);
  assert.equal(cost(d.steps), 117);
  assert.deepEqual(film(request, { budget: 78 }).cut.seconds, [8, 7]);
  assert.deepEqual(film(request + "，快切").cut.seconds, [3, 3, 3, 3, 3]);
  assert.deepEqual(film(request + "，慢节奏").cut.seconds, [8, 7]);
  assert.deepEqual(film(request, { shotCount: 4 }).cut.seconds, [4, 4, 4, 3]);
  assert.deepEqual(film(request, { shotCount: 1 }).cut.seconds, [5, 5, 5]);
  assert.deepEqual(film(request + "，固定三个镜头", { shotCount: 4, budget: 78 }).cut.seconds, [5, 5, 5]);
  assert.deepEqual(film("拍30秒广告，10秒一镜").cut.seconds, [10, 10, 10]);
  const mixed = film("给春山乌龙做2张主图和15秒抖音广告，配字幕", { budget: 100 });
  assert.equal(cost(mixed.steps), 100);
  assert.deepEqual(mixed.cut.seconds, [8, 7]);
  assert.equal(mixed.manifest.filter((m) => m.ratio === "1:1").length, 2);
  const plain = { seconds: [5, 5, 5], ratio: "9:16", narration: false, captions: false, music: false };
  assert.deepEqual(film("制作15秒广告，无字幕，不配音，不要音乐").cut, plain);
  assert.deepEqual(film("制作15秒广告，不要配音、字幕和背景音乐").cut, plain);
  const { planSummary } = load("@/lib/director/plan");
  assert.match(planSummary(request, routeSkills(request), true, 78), /2 镜共 15 秒.*78 媒体积分/);
  const launch = directorExamples[4][1];
  assert.match(planSummary(launch, routeSkills(launch), true, 100), /2 镜共 15 秒.*100 媒体积分/);
  assert.deepEqual(film(request, { budget: 0 }).cut.seconds, [5, 5, 5]);
  assert.equal(film("拍一条十五秒竖屏广告，一镜到底").manifest.find((m) => m.seconds).seconds, 15);
  assert.equal(cost(film("给我一条15秒广告脚本，主打香味").steps), 0);
  assert.equal(cost(film("给我一条15秒广告脚本").steps), 0);
  assert.equal(cost(film("只做一张视频封面，不要视频").steps), 11);
  assert.throws(() => film("拍一条121秒广告"), /120/);
  assert.throws(() => film("拍一条15秒广告，每镜6秒"), /总时长/);
});

test("a new storyboard changes pacing and skill dependencies while protecting other approved branches", () => {
  const { revise, applyRevision } = load("@/lib/director/revision");
  const p = finished(plan("给新品做一张1:1主图和15秒竖屏广告，带字幕", { mode: "live", budget: 245 }));
  const d = p.director;
  d.spent = cost(d.steps);
  const check = d.steps.find((s) => s.purpose === "film");
  const main = d.steps.find((s) => s.skill === "shop-gallery" && s.deliver);
  const photo = p.nodes.find((n) => n.id === main.id);
  photo.data.approved = true;
  const verdict = readReview(
    '{"decision":"replan","scope":"storyboard","reason":"重新组织叙事","seconds":[4,5,6]}',
  );
  const proposal = revise(p, check, verdict);
  assert.equal(proposal.required, 245);
  assert.equal(proposal.revision.credits, 117);
  const next = applyRevision(p, check, proposal);
  const revised = verifyPlan(next);
  assert.deepEqual(revised.cut.seconds, [4, 5, 6]);
  assert.deepEqual(p.director.cut.seconds, [5, 5, 5]);
  assert.deepEqual(revised.manifest, d.manifest);
  assert.ok(completed(next, main));
  const script = revised.steps.find((s) => s.purpose === "script");
  assert.equal(script.inputs[0], proposal.revision.id);
  assert.ok(next.nodes.find((n) => n.id === script.id).data.content.includes("4、5、6"));
  assert.ok(!completed(next, script));
  assert.equal(revise(p, check, { ...verdict, seconds: [4, 4, 4] }), undefined);
  assert.equal(revise(p, check, { scope: "direction", reason: "重做整案" }), undefined);
  assert.equal(
    revise(
      next,
      revised.steps.find((s) => s.id === check.id),
      verdict,
    ),
    undefined,
  );
  const fixed = finished(plan(directorExamples[6][1], { mode: "live" }));
  assert.equal(
    revise(
      fixed,
      fixed.director.steps.find((s) => s.purpose === "film"),
      verdict,
    ),
    undefined,
  );
  assert.throws(() => readReview('{"decision":"replan","scope":"delete","reason":"越界"}'));
  assert.throws(() => readReview('{"decision":"replan","reason":"缺少作用范围"}'));
});

test("a rejected direction waits for budget, resumes once, and restores the prior graph without refunding spend", async (t) => {
  const p = finished(plan(directorExamples[0][1], { mode: "live" }));
  const d = p.director,
    check = d.steps.find((s) => s.action === "check");
  d.spent = d.budget;
  const prior = p.nodes.find((n) => n.id === check.inputs[0]).data.outputUrl;
  Object.assign(p.nodes.find((n) => n.id === check.id).data, {
    status: "error",
    directorRepair: JSON.stringify({ decision: "replan", scope: "direction", reason: "场景与品牌偏离" }),
  });
  const id = open(p),
    calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push([url, body]);
    if (url === "/api/generate") return Response.json({ error: "停止测试" }, { status: 422 });
    return Response.json({ llm: true, image: true, providerMode: "live", content: "新创意方向" });
  });
  await assert.rejects(start(id), /重规划.*22/);
  assert.equal(get(id).nodes.find((n) => n.id === check.inputs[0]).data.outputUrl, prior);
  assert.equal(get(id).director.revisions, undefined);
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  editPlan(id, { budget: 22 });
  await assert.rejects(start(id), /停止测试/);
  assert.equal(calls.filter(([, body]) => body.directorPurpose === "revision").length, 1);
  assert.equal(calls.filter(([, body]) => body.director === "check").length, 0);
  assert.equal(calls.filter(([url]) => url === "/api/generate").length, 1);
  assert.equal(get(id).director.revisions.length, 1);
  const spent = get(id).director.spent;
  await restoreWorkspaceBackup(exportWorkspaceBackup());
  store.getState().restoreCanvasSnapshot(id, get(id).historySnapshots[0].id);
  assert.equal(verifyPlan(get(id)).spent, spent);
  assert.equal(get(id).director.revisions, undefined);
  assert.equal(get(id).nodes.find((n) => n.id === check.inputs[0]).data.outputUrl, prior);
  assert.equal(get(id).nodes.find((n) => n.id === check.id).data.status, "error");
  const newer = get(id).historySnapshots[0];
  assert.equal(newer.director.revisions.length, 1);
  store.getState().restoreCanvasSnapshot(id, newer.id);
  assert.equal(verifyPlan(get(id)).spent, spent);
  assert.equal(get(id).director.revisions[0].scope, "direction");
});

test("copy replanning stops at a bounded manual checkpoint if new versions keep failing", async (t) => {
  const id = open(plan("只写脚本，15秒竖屏广告", { mode: "live" }));
  let checks = 0;
  t.mock.method(global, "fetch", async (url, opts) => {
    assert.notEqual(url, "/api/generate");
    const body = JSON.parse(opts.body);
    const content =
      body.director === "check"
        ? JSON.stringify({ decision: "replan", scope: "copy", reason: "文案问题" + ++checks })
        : "文字版本" + checks;
    return Response.json({ llm: true, providerMode: "live", content });
  });
  await assert.rejects(start(id), /人工复核/);
  assert.equal(checks, 3);
  assert.equal(verifyPlan(get(id)).revisions.length, 2);
  assert.equal(get(id).director.spent, 0);
});

test("specialists hand off written advice while an infeasible fixed cut submits no paid media", async (t) => {
  const guides = ["commerce-strategy", "director-emotion-shots"];
  const id = open(plan("给乌龙做15秒广告，固定3个镜头，每镜5秒", { mode: "live", budget: 78, guides }));
  const calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    if (url === "/api/env-status") return Response.json({ llm: true, image: true, video: true });
    assert.equal(url, "/api/agent");
    const body = JSON.parse(opts.body);
    calls.push(body);
    const content =
      body.directorPurpose === "script"
        ? JSON.stringify([1, 2, 3].map((i) => ({ visual: "实拍" + i, voice: "茶叶" })))
        : body.director === "check"
          ? JSON.stringify({ decision: "pass", reason: "完整" })
          : "专项输出" + body.skill.id;
    return Response.json({ providerMode: "live", content });
  });
  await assert.rejects(start(id), /至少需要 117/);
  assert.deepEqual(
    calls.slice(0, 2).map((x) => x.skill.id),
    guides,
  );
  assert.ok(calls[1].prompt.includes("专项输出commerce-strategy"));
  assert.ok(calls[2].prompt.includes("专项输出director-emotion-shots"));
  assert.equal(get(id).director.spent, 0);
  assert.deepEqual(deliveries(get(id)), ["逐镜脚本", "广告成片"]);
  assert.throws(() => plan("做一张海报", { guides: ["not-a-skill"] }), /官方技能/);
});

test("preflight can split or merge unsubmitted shots without losing product, brand or clip obligations", () => {
  const { revise, applyRevision } = load("@/lib/director/revision");
  const p = plan("拍一条15秒香水广告，带字幕，保留片段", {
    mode: "live",
    budget: 117,
    brand: { name: "清晨", primaryColor: "#333333" },
    references: [{ name: "香水原照", role: "商品外观", url: "/original.jpg" }],
  });
  const d = verifyPlan(p);
  const copy = d.steps.find((s) => s.purpose === "copy");
  const ask = (p, seconds) =>
    revise(p, copy, { scope: "storyboard", reason: "节奏需要" + seconds.length + "镜", seconds });
  const split = ask(p, [3, 4, 4, 4]);
  assert.equal(split.required, 156);
  assert.throws(() => applyRevision(p, copy, split), /上限/);
  assert.deepEqual(d.cut.seconds, [5, 5, 5]);
  d.budget = 156;
  const next = applyRevision(p, copy, ask(p, [3, 4, 4, 4]));
  const revised = verifyPlan(next);
  assert.equal(revised.revisions[0].credits, 39);
  assert.equal(revised.steps.filter((s) => s.skill === "sku-check").length, 4);
  assert.equal(revised.steps.filter((s) => s.skill === "brand-check").length, 4);
  assert.deepEqual(
    revised.manifest.filter((m) => m.seconds).map((m) => m.seconds),
    [3, 4, 4, 4, 15],
  );
  assert.equal(next.nodes.find((n) => n.data.label === "逐镜脚本").data.content.includes("写 4 镜"), true);
  const merge = ask(next, [8, 7]);
  assert.equal(merge.required, 78);
  assert.deepEqual(verifyPlan(merge.candidate).cut.seconds, [8, 7]);
  assert.equal(merge.candidate.director.steps.filter((s) => s.skill === "brand-check").length, 2);
  assert.equal(ask(finished(p), [8, 7]), undefined);
});

test("visual replanning in confirmation mode shows the new approach before regenerating artwork", async (t) => {
  const p = finished(plan(directorExamples[0][1], { mode: "live", strategy: "confirm", budget: 22 }));
  const d = p.director,
    check = d.steps.find((s) => s.action === "check");
  d.spent = 11;
  d.checkpoint = check.id;
  Object.assign(p.nodes.find((n) => n.id === check.id).data, {
    status: "error",
    directorRepair: JSON.stringify({ decision: "replan", scope: "visual", reason: "光线风格错误" }),
  });
  const id = open(p),
    calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    if (url === "/api/env-status") return Response.json({ llm: true, image: true });
    assert.equal(url, "/api/agent");
    const body = JSON.parse(opts.body);
    calls.push(body.skill.id);
    return Response.json({ providerMode: "live", content: "改用柔和侧光" });
  });
  assert.match(await start(id), /确认重规划方案/);
  const current = get(id),
    change = verifyPlan(current).revisions[0];
  assert.equal(change.scope, "visual");
  assert.equal(current.nodes.find((n) => n.id === change.id).data.content, "改用柔和侧光");
  assert.deepEqual(calls, ["product-video-lighting"]);
  assert.equal(current.director.spent, 11);
});

test("graphic prompt receives original specialist advice and computed geometry without extra model calls", async t => {
  const id = open(plan("做一张海报，海报宽1080，左右各72，6列，列沟24，跨三列，价格区宽200", {
    mode: "live", budget: 0, guides: ["approved-guide", "layout-grid"],
  }));
  const calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    if (url === "/api/env-status") return Response.json({llm:true,image:true});
    assert.equal(url, "/api/agent");
    const body = JSON.parse(opts.body);
    calls.push(body);
    return Response.json({providerMode:"live",content:"交接意见-" + body.skill.id});
  });
  await assert.rejects(start(id), /积分上限/);
  assert.deepEqual(calls.map(x=>x.skill.id), ["approved-guide","layout-grid","aesthetic-direction","visual-prompt-studio"]);
  const prompt = calls.at(-1).prompt;
  for (const id of ["approved-guide","layout-grid","aesthetic-direction"]) assert.ok(prompt.includes("交接意见-" + id));
  assert.match(prompt, /456 px/);
  assert.match(prompt, /712 px/);
});

test("poster edits keep the original brief and base, advance once, and restore an independent version", () => {
  const { reviseStep } = load("@/store/directorSessions");
  const { productionState, deliveryItems, packageName, projectTitle } = load("@/lib/director/delivery");
  const work = finished(plan(directorExamples[0][1]));
  const original = work.director.request;
  const id = store.getState().createProject(original.slice(0, 24), work.nodes, work.edges, work.director).id;
  const { step } = deliveryItems(get(id))[0];
  const base = work.nodes.find((n) => n.id === step.inputs[0]);
  const change = { kind: "poster", title: "春山乌龙", price: "25" };
  assert.equal(productionState(get(id)).ready, true);
  assert.equal(projectTitle(get(id)), "春山乌龙 · 上新海报");
  assert.throws(() => reviseStep(id, step.id, { ...change, price: "-25" }), /价签/);
  store.getState().updateNodeData(id, step.id, { approved: true });
  assert.throws(() => reviseStep(id, step.id, change), /定稿/);
  assert.equal(get(id).historySnapshots.length, 0);
  store.getState().updateNodeData(id, step.id, { approved: false });
  reviseStep(id, step.id, change);
  const revised = get(id);
  assert.equal(revised.director.request, original);
  assert.equal(revised.nodes.find((n) => n.id === base.id).data.outputUrl, base.data.outputUrl);
  assert.equal(productionState(revised).next.id, step.id);
  assert.equal(revised.historySnapshots[0].director.price, "28");
  assert.throws(() => reviseStep(id, step.id, change), /未修改/);
  assert.equal(packageName(revised, false), "预演样稿_春山乌龙 · 上新海报_¥25_V02_客户成品.zip");
  assert.equal(packageName(revised, true), "预演样稿_春山乌龙 · 上新海报_¥25_V02_团队档案.zip");
  store.getState().restoreCanvasSnapshot(id, revised.historySnapshots[0].id);
  assert.equal(productionState(get(id)).ready, true);
  assert.equal(get(id).historySnapshots[0].director.price, "25");
  assert.match(packageName(get(id), false), /¥28_V03/);
});

test("a manual film revision checks funds and unlocks only the chosen clip and downstream cut for rerun", () => {
  const { reviseStep } = load("@/store/directorSessions");
  const { productionState, revisionScope } = load("@/lib/director/delivery");
  const { planRepair } = load("@/lib/director/run");
  const work = finished(
    plan("拍一条 15 秒香水广告，3 个镜头，每个 5 秒，配旁白、字幕和音乐", { mode: "live", budget: 117 }),
  );
  work.director.spent = 117;
  const id = open(work);
  const clip = work.director.steps.find((s) => s.action === "video" && s.shot === 1);
  assert.equal(productionState(get(id)).main.data.nodeType, "video-compose");
  const scope = revisionScope(get(id), clip.id);
  assert.deepEqual([scope.credits, scope.required], [28, 145]);
  const change = { kind: "clip", reason: "放慢推镜", budget: 145 };
  assert.throws(() => reviseStep(id, clip.id, { ...change, budget: 144 }), /上限/);
  assert.equal(get(id).historySnapshots.length, 0);
  reviseStep(id, clip.id, change);
  const after = get(id);
  assert.deepEqual([after.director.budget, after.director.spent, after.director.edition], [145, 117, 2]);
  assert.equal(productionState(after).remaining, 28);
  assert.deepEqual(
    after.nodes.filter((n) => n.data.status === "idle").map((n) => n.data.label),
    ["镜头 2 · 片段", "广告成片", "成片验收"],
  );
  assert.match(after.nodes.find((n) => n.id === clip.id).data.prompt, /放慢推镜/);
  for (const s of work.director.steps.filter((s) => s.shot !== undefined && s.id !== clip.id))
    assert.ok(completed(after, s));
  const check = after.director.steps.find((s) => s.purpose === "film");
  assert.equal(
    planRepair(after, check, { decision: "repair", reason: "重拍", fix: "clip", shot: 1 }),
    undefined,
  );
});

test("a text-only client archive has just the agreed work and the internal variant keeps the plan", async () => {
  const { deliveryArchive } = load("@/lib/director/files");
  const { deliveryItems } = load("@/lib/director/delivery");
  const zip = require("jszip");
  const p = get(open(finished(plan("只评审海报", { references: [{ name: "待审稿", url: "/draft.jpg" }] }))));
  const openArchive = async (internal) =>
    zip.loadAsync(await (await deliveryArchive(p, internal)).arrayBuffer());
  const item = deliveryItems(p)[0].stem + ".txt";
  const client = await openArchive(false);
  assert.deepEqual(Object.keys(client.files), [item]);
  const team = await openArchive(true);
  assert.equal(await team.file(item).async("string"), await client.file(item).async("string"));
  assert.equal(JSON.parse(await team.file("制作计划.json").async("string")).request, p.director.request);
  assert.ok(team.file("制作与验收记录.txt"));
  assert.deepEqual(Object.keys((await openArchive(false)).files), [item]);
});

test("zero media budget can still plan using a text-only channel and cannot submit media", async (t) => {
  const { productionState } = load("@/lib/director/delivery");
  const id = open(plan("给春山乌龙做一张海报", { mode: "live", budget: 0 }));
  const calls = [];
  t.mock.method(global, "fetch", async (url) => {
    calls.push(url);
    return Response.json({ llm: true, image: false, video: false, content: "文字成稿", providerMode: "live" });
  });
  await assert.rejects(start(id), /积分上限/);
  assert.ok(calls.includes("/api/agent"));
  assert.ok(!calls.includes("/api/generate"));
  assert.equal(productionState(get(id)).next.data.nodeType, "image");
  assert.equal(get(id).director.spent, 0);
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { routeSkills } = load("@/lib/director/routing");
const { makePlan, pricePlan, verifyPlan, signature, completed, cost } = load("@/lib/director/plan");
const { readReview } = load("@/lib/director/run");
const { qualityCheck, validateReview, validateOutcome, skuFindings, skuAreas, grade } =
  load("@/lib/director/quality");
const { readOffer, updateAmount } = load("@/lib/director/commerce");
const { deliveryArchive } = load("@/lib/director/files");
const { sourceStamp } = load("@/lib/artwork/layout");
const { kitPlan } = load("@/lib/kit");
const Zip = require("jszip");
function plan(request, extra = {}) {
  const p = {
    id: "project",
    name: "测试项目",
    ...makePlan({ request, selection: routeSkills(request), mode: "live", strategy: "auto", ...extra }),
  };
  verifyPlan(p);
  return p;
}
const node = (p, id) => p.nodes.find((n) => n.id === id).data;
function done(p, copy = "春山乌龙") {
  for (const s of p.director.steps) {
    const data = node(p, s.id);
    data.status = "done";
    if (data.nodeType === "text") data.content = copy;
    else {
      data.outputUrl = "/" + s.id + ".png";
      data.outputMediaType = s.action === "video" || s.action === "assemble" ? "video" : "image";
    }
    if (s.action === "layout")
      data.artwork = {
        sourceId: s.inputs[0],
        sourceStamp: sourceStamp(node(p, s.inputs[0]).outputUrl),
        layout: {
          layers: [
            { kind: "text", role: "title", text: p.director.title },
            { kind: "text", role: "price", text: "¥" + p.director.price },
          ],
        },
      };
    data.inputStamp = signature(p, s);
  }
  return p;
}
test("copy-only requests constrain both local and model-selected plans, preserving genuine layout reviews", () => {
  for (const request of [
    "只写一条春山乌龙小红书发布文案，不要图片或视频",
    "只要口播脚本，不要生图",
    "纯文案，不用视频",
    "只要小红书发布文案，不要图片，不要视频",
  ]) {
    for (const selection of [routeSkills(request), ["poster-production", "short-video-storyboard"]]) {
      const p = plan(request, { selection });
      assert.equal(cost(p.director.steps), 0);
      assert.deepEqual(
        p.director.steps.filter((s) => s.deliver).map((s) => s.action),
        ["write"],
      );
    }
  }
  assert.deepEqual(routeSkills("纯文字海报重心失衡"), ["visual-layout"]);
});
test("confirmed offers distinguish discounts, exclusions, duplicate claims and ambiguous amounts", () => {
  assert.equal(readOffer("原价 39 元，活动价 29 元，仅显示活动价").display, "29");
  const offer = readOffer("满 100 元减 20 元，到手价 28 元");
  assert.deepEqual([offer.threshold, offer.discount, offer.display], ["100", "20", "28"]);
  assert.equal(readOffer("满100减20").display, "");
  assert.equal(readOffer("售价28元，不显示价格").display, "");
  assert.throws(() => readOffer("售价39元，售价29元"), /多个金额/);
  assert.throws(() => readOffer("29元、39元"), /多个金额/);
  assert.equal(
    updateAmount("28瓶，满128元，活动价28元，¥28.00", "28", "19.90"),
    "28瓶，满128元，活动价19.90元，¥19.90",
  );
});
test("ordered pixel dimensions and file formats survive planning and cannot drift", () => {
  const p = plan(
    "给春山乌龙做一张上新海报，尺寸1080×1920，原价39元，活动价29元，仅显示活动价，交付可编辑PSD，不要PNG",
  );
  const out = p.director.manifest[0];
  assert.deepEqual([out.width, out.height, out.ratio, out.formats], [1080, 1920, "9:16", ["PSD"]]);
  out.width = 1024;
  assert.throws(() => verifyPlan(p));
  assert.throws(() => plan("做一张1:1海报，尺寸1080×1920"), /画幅/);
  assert.throws(() => plan("做一张海报，交付TIFF"), /TIFF/);
  assert.deepEqual(plan("做一张1080x1440海报，输出 PNG、SVG 和 PSD").director.manifest[0].formats, [
    "PNG",
    "SVG",
    "PSD",
  ]);
});
test("launch orders buy exactly the requested images and keep post copy independent", () => {
  const request =
    "给春山乌龙做1张3:4海报、1张1:1电商主图、1张9:16抖音封面和1篇小红书发布文案，不要视频，原价39元，活动价28元，仅展示活动价，交付PNG和可编辑SVG";
  const { planSummary } = load("@/lib/director/plan");
  for (const selection of [routeSkills(request), ["rednote-cover", "short-video-storyboard"]]) {
    const p = plan(request, { selection });
    assert.deepEqual(
      p.director.manifest.map((x) => x.name),
      ["可编辑海报", "电商主图", "抖音封面", "小红书发布文案"],
    );
    assert.equal(cost(p.director.steps), 33);
    assert.match(planSummary(request, selection, true), /小红书发布文案/);
    const { mediaPrompt } = load("@/lib/director/run");
    for (const step of p.director.steps.filter((s) => s.action === "image")) {
      const inputs = step.inputs.map((id) => p.nodes.find((n) => n.id === id));
      inputs[0].data.content = "竹影下的茶罐，原价39元，售价¥28，留出上方字区";
      const prompt = mediaPrompt(p, step, inputs, request);
      assert.match(prompt, /竹影下的茶罐/);
      assert.doesNotMatch(prompt, /39|28|小红书发布文案/);
      assert.deepEqual(prompt.match(/\d+:\d+/g), [step.expectedRatio]);
    }
  }
  assert.equal(cost(plan("给春山乌龙写一篇小红书文案").director.steps), 0);
  assert.equal(cost(plan("做一张海报和一篇小红书图文").director.steps), 22);
});

test("declared package size is checked before production and again on the final copy", () => {
  const facts = { verified: "净含量 150 mL｜档案编号 120ml", pending: "", forbidden: "", audience: "" };
  assert.throws(() => plan("给晨露洁面乳做海报，副标题「净含量 120 毫升」", { facts }), /120mL.*150mL/);
  const p = done(plan("给晨露洁面乳写一篇小红书文案", { facts }), "净含量 0.15 升");
  assert.deepEqual(qualityCheck(p).errors, []);
  const copy = p.director.steps.find((s) => s.deliver);
  node(p, copy.id).content = "净含量 120 mL";
  assert.match(qualityCheck(p).errors.join(" "), /120mL.*150mL/);
  const fields = skuAreas.map((area, i) => ({
    area,
    position: "瓶身",
    original: ["圆形翻盖", "松叶图案", "净含量 0.15 L", "淡绿"][i],
    candidate: ["圆形翻盖", "松叶图案", "净含量 150 毫升", "淡绿"][i],
    result: "一致",
  }));
  assert.match(skuFindings(fields), /150 毫升/);
  fields[2].candidate = "净重 150 克";
  assert.equal(skuFindings(fields), undefined);
});

test("home repricing validates product, amount and selected sizes and never buys another image", () => {
  const p = done(
    plan("给春山乌龙做1张1:1海报和1张9:16海报，售价28元，副标题「仅28元」", { productKey: "TEA28" }),
  );
  const prompt = "只把春山乌龙所有海报的价格从28元改为19.90元";
  for (const invalid of [
    prompt.replace("春山乌龙", "龙井茶"),
    prompt.replace("28元", "38元"),
    "只把所有龙井茶海报价格改为19.90元",
  ])
    assert.throws(() => pricePlan(invalid, [p], ""), /不匹配/);
  assert.throws(() => pricePlan(prompt, [p], "project", "TEA38"), /不匹配/);
  const next = pricePlan(prompt, [p], "project", "TEA28");
  const d = verifyPlan(next);
  assert.deepEqual(
    d.manifest.map((x) => x.ratio),
    ["1:1", "9:16"],
  );
  assert.equal(d.design.subtitle, "仅19.90元");
  assert.equal(cost(d.steps), 0);
  assert.equal(p.director.price, "28");
  assert.deepEqual(
    pricePlan(prompt.replace("所有", "9:16"), [p], "").director.manifest.map((x) => x.ratio),
    ["9:16"],
  );
});
test("visual and subtitle dependencies have different revision scopes", () => {
  const p = done(plan("拍一条15秒竖屏广告，3个镜头，分别3秒、4秒、8秒，配字幕"));
  const d = p.director;
  const script = node(p, d.steps.find((s) => s.purpose === "script").id);
  const lines = d.cut.seconds.map((n, i) => ({ visual: "产品" + i, voice: "", caption: "28元" }));
  script.content = JSON.stringify(lines);
  const media = d.steps.filter((s) => s.shot !== undefined);
  const edit = d.steps.find((s) => s.action === "assemble");
  for (const s of [...media, edit]) node(p, s.id).inputStamp = signature(p, s);
  lines[1].caption = "19元";
  script.content = JSON.stringify(lines);
  assert.ok(media.every((s) => completed(p, s)));
  assert.equal(completed(p, edit), false);
  lines[1].visual = "更换镜头";
  script.content = JSON.stringify(lines);
  assert.deepEqual([...new Set(media.filter((s) => !completed(p, s)).map((s) => s.shot))], [1]);
});
test("a client bundle requires current approval, facts and resolved comments, even after caching", async () => {
  const p = done(
    plan("只写通勤杯小红书发布文案", {
      facts: { verified: "一键锁扣｜包装", pending: "24小时不漏", forbidden: "全网第一", audience: "通勤" },
    }),
    "一键锁扣",
  );
  const item = node(p, p.director.steps.find((s) => s.deliver).id);
  await assert.rejects(deliveryArchive(p), /人工验收/);
  const draft = await Zip.loadAsync(await (await deliveryArchive(p, true)).arrayBuffer());
  assert.ok(draft.files["制作计划.json"]);
  const report = {
    decision: "accept",
    stamp: qualityCheck(p).stamp,
    edition: 1,
    reviewer: "设计",
    at: new Date().toISOString(),
    note: "核对实物与包装",
    scores: [5, 4, 4, 4, 4, 4],
  };
  assert.equal(grade(report.scores), 85);
  assert.throws(() => validateReview({ ...report, scores: [4, 5, 5, 5, 5, 5] }), /商品/);
  p.director.qualityReports = [report];
  const file = await deliveryArchive(p);
  const z = await Zip.loadAsync(await file.arrayBuffer());
  assert.equal(Object.keys(z.files).length, 1);
  assert.equal(await Object.values(z.files)[0].async("string"), "一键锁扣");
  p.nodes.push({ id: "feedback", data: { label: "净含量不一致", reviewState: "open" } });
  await assert.rejects(deliveryArchive(p), /未解决/);
  p.nodes.at(-1).data.reviewPriority = "suggestion";
  assert.equal(qualityCheck(p).errors.length, 0);
  assert.equal(qualityCheck(p).warnings.length, 1);
  p.nodes.pop();
  const n = p.nodes.find((n) => n.data === item);
  n.data = { ...item, content: "倒放24小时不漏，全网第一" };
  assert.equal(qualityCheck(p).approved, false);
  await assert.rejects(deliveryArchive(p), /待核实/);
  n.data = { ...item, content: "细看锁扣" };
  await assert.rejects(deliveryArchive(p), /人工验收/);
  assert.throws(
    () =>
      validateOutcome({
        channel: "测试",
        edition: 1,
        stamp: "a",
        lessons: "",
        impressions: 15,
        clicks: 20,
        orders: 0,
      }),
    /曝光/,
  );
});
test("vague verdicts and mismatched package quantities require human verification", () => {
  assert.equal(readReview('{"decision":"pass","reason":"可以"}').decision, "manual");
  const fields = skuAreas.map((area, i) => ({
    area,
    position: "正面",
    original: ["圆形翻盖", "松叶图案", "净含量 120ml", "淡绿"][i],
    candidate: ["圆形翻盖", "松叶图案", "净含量 120ml", "淡绿"][i],
    result: "一致",
  }));
  assert.match(skuFindings(fields), /120ml/);
  fields[2].candidate = "净含量 150ml";
  assert.equal(skuFindings(fields), undefined);
  assert.equal(skuFindings(fields.slice(1)), undefined);
});
test("batch outputs cannot be treated as approved or silently resubmitted", () => {
  const slots = ["白底主图", "卖点图 #1"];
  const tasks = slots.map((slot, i) => ({
    id: String(i),
    kit: { slot, trial: !i, signature: "sku", decision: i ? "review" : "accepted", accepted: !i },
    outputUrl: "/out",
    status: "succeeded",
  }));
  const batch = () => kitPlan(slots, tasks, "sku", slots[0]);
  assert.equal(batch().review.length, 1);
  assert.equal(batch().saved.length, 1);
  assert.equal(batch().remaining.length, 0);
  tasks[1].kit.decision = "rejected";
  assert.deepEqual(batch().remaining, [slots[1]]);
});

test("PDF proof paper, RGB scope, per-image assignment and repricing survive the plan", () => {
  const { planSummary } = load("@/lib/director/plan");
  const request = "给春山乌龙做2张3:4海报，售价28元，交付PNG和A4 PDF";
  const p = done(plan(request));
  assert.deepEqual(p.director.print, { paper: "A4", margin: 5 });
  assert.deepEqual(
    p.director.manifest.map((item) => item.formats),
    [
      ["PNG", "PDF"],
      ["PNG", "PDF"],
    ],
  );
  assert.match(planSummary(request, routeSkills(request), true), /RGB.*PDF.*A4.*5 mm/);
  const repriced = pricePlan("只把春山乌龙海报的价格从28元改为19.90元", [p], p.id);
  assert.deepEqual(verifyPlan(repriced).print, { paper: "A4", margin: 5 });
  assert.deepEqual(
    repriced.director.manifest.map((item) => item.formats),
    [
      ["PNG", "PDF"],
      ["PNG", "PDF"],
    ],
  );
  assert.equal(cost(repriced.director.steps), 0);
  p.director.print = { paper: "A3", margin: 5 };
  assert.throws(() => verifyPlan(p), /PDF/);
  p.director.print = { paper: "A4", margin: 0 };
  assert.throws(() => verifyPlan(p), /PDF/);
  delete p.director.print;
  assert.throws(() => verifyPlan(p), /PDF/);
  const mixed = plan("给春山乌龙做1张3:4海报A3 PDF和1张1:1电商主图PNG");
  assert.deepEqual(
    mixed.director.manifest.map((item) => item.formats),
    [["PDF"], ["PNG"]],
  );
  assert.deepEqual(mixed.director.print, { paper: "A3", margin: 5 });
  assert.deepEqual(plan("给春山乌龙做海报，交付PDF").director.print, { paper: "native", margin: 0 });
});

test("reference PDFs are inputs and unsupported press, paper and text-only requests fail before creation", () => {
  for (const request of [
    "参考品牌PDF手册，做一张海报，交付PNG",
    "参考说明.pdf，做一张海报，交付PNG",
    "做一张海报，要PNG，不要PDF",
  ]) {
    const p = plan(request);
    assert.equal(p.director.print, undefined);
    assert.deepEqual(p.director.manifest[0].formats, ["PNG"]);
  }
  assert.equal(plan("参考A3 PDF手册，给春山乌龙做一张海报，交付A4 PDF").director.print.paper, "A4");
  assert.equal(plan("给B5修护精华做海报，交付PDF").director.print.paper, "native");
  assert.equal(plan("做海报，交付矢量 SVG 和 PDF，不要出血").director.print.paper, "native");
  for (const request of [
    "做海报，交付矢量PDF",
    "做海报，交付PDF/X-4",
    "做海报，导出可编辑PDF",
    "做海报，交付CMYK PDF",
    "做海报，交付PDF带3mm出血",
    "做海报，交付A5 PDF",
    "做海报，交付A4 PDF和A3 PDF",
    "做海报，交付A4 PDF，边距10mm",
    "做海报，交付PDF，600dpi",
    "只写一篇春山乌龙小红书文案，交付PDF",
  ])
    assert.throws(() => plan(request), /PDF/, request);
});

test("a signed poster cannot silently switch editable sources during handoff, export or repricing", async () => {
  const p = done(plan("给春山乌龙做2张3:4海报，售价28元，交付PNG和可编辑SVG"));
  const [a, b] = p.director.steps.filter((s) => s.action === "layout");
  const original = node(p, a.id).artwork;
  const q = qualityCheck(p);
  assert.deepEqual(q.errors, []);
  p.director.qualityReports = [
    {
      stamp: q.stamp,
      edition: 1,
      decision: "accept",
      reviewer: "主编",
      note: "已校对两张图片",
      scores: [5, 4, 4, 4, 4, 4],
      at: new Date().toISOString(),
    },
  ];
  assert.equal(qualityCheck(p).approved, true);
  const other = node(p, b.id).artwork;
  node(p, a.id).artwork = { ...original, sourceId: other.sourceId, sourceStamp: other.sourceStamp };
  assert.equal(qualityCheck(p).approved, false);
  await assert.rejects(deliveryArchive(p), /底图/);
  await assert.rejects(deliveryArchive(p, true), /底图/);
  assert.throws(() => pricePlan("只把春山乌龙海报的价格从28元改为25元", [p], p.id), /底图/);
  node(p, a.id).artwork = original;
  assert.equal(qualityCheck(p).approved, true);
});

test("repricing honours SKU, product and old value on either side of the word poster", () => {
  const p = done(plan("给春山乌龙做一张3:4海报，售价28元", { productKey: "TEA28", productName: "春山乌龙" }));
  for (const request of [
    "只把海报上龙井茶的价格改成25元",
    "只把海报中SKU TEA38 的价格改成25元",
    "海报价格改成25元，只改 SKU TEA38",
    "把海报上38元的价格改为25元",
    "只把春山乌龙海报上龙井茶的价格改成25元",
    "只把海报上原价38元改价25元",
    "只把价格改为25元5",
    "价格由38元调整为25元",
  ])
    assert.throws(() => pricePlan(request, [p], p.id), /不匹配|价格/, request);
  for (const request of [
    "只把海报上春山乌龙的价格改成25元",
    "只把海报中SKU TEA28 的价格改成25元",
    "海报价格改成25元，只改 SKU TEA28",
    "把海报上28元的价格改为25元",
    "只把春山乌龙的3:4海报价格改为25元",
    "请把3:4海报价签调整为25元",
  ])
    assert.equal(pricePlan(request, [p], p.id).director.price, "25", request);
});

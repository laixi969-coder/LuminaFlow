const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Zip = require("jszip");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { routeSkills } = load("@/lib/director/routing");
const { makePlan, signature } = load("@/lib/director/plan");
const { deliveryArchive } = load("@/lib/director/files");
const { qualityCheck } = load("@/lib/director/quality");
const { changeDesign } = load("@/lib/director/commerce");
const { toSvg } = load("@/lib/artwork/layout");

function project(request, verified = "") {
  return {
    id: "example",
    name: "交付验收",
    ...makePlan({
      request,
      selection: routeSkills(request),
      mode: "live",
      strategy: "auto",
      facts: { verified, audience: "", pending: "", forbidden: "" },
    }),
  };
}

function finishCopy(p, content) {
  for (const s of p.director.steps) {
    const n = p.nodes.find((n) => n.id === s.id);
    n.data = {
      ...n.data,
      content: s.deliver ? content : "已核对",
      status: "done",
      inputStamp: signature(p, s),
    };
  }
  p.director.qualityReports = [
    {
      decision: "accept",
      stamp: qualityCheck(p).stamp,
      edition: 1,
      at: new Date().toISOString(),
      reviewer: "测试",
      note: "核对交付物",
      scores: [5, 5, 5, 5, 5, 5],
    },
  ];
}

test("client ZIP separates prices from adjacent product sizes and checks every promotional price", async () => {
  const p = project("只写一篇通勤杯小红书文案，券后价 ２８ 350ml");
  assert.equal(p.director.price, "28");
  const copy = "券后价 ¥28 350mL\n¥28\n2026 春季限定";
  finishCopy(p, copy);
  const z = await Zip.loadAsync(await (await deliveryArchive(p)).arrayBuffer());
  assert.equal(await Object.values(z.files)[0].async("string"), copy);
  for (const stale of ["券后价 29", "限时价：29", "促销价仅29", "售价是29"]) {
    finishCopy(p, stale);
    await assert.rejects(deliveryArchive(p), /与价签不一致/);
  }
});

test("repricing preserves matching coupon thresholds and discounts, and invalid offers block release", () => {
  const design = { subtitle: "满 ¥28 减 10 元，限时价 28", cta: "满100元减28元，￥28" };
  assert.deepEqual(changeDesign(design, "28", "25"), {
    subtitle: "满 ¥28 减 10 元，限时价 25",
    cta: "满100元减28元，￥25",
  });
  const p = project("只写一篇通勤杯小红书文案，满100立减20 限时，到手价28元");
  finishCopy(p, "满100.00元减20元，到手价28元");
  assert.deepEqual(qualityCheck(p).errors, []);
  for (const stale of ["满99减20", "满100减28元", "满100减18", "满100减10 限时"]) {
    finishCopy(p, stale);
    assert.match(qualityCheck(p).errors.join(" "), /与价签不一致/);
  }
});

test("fact evidence is bound to whole claims and excludes numbers in source names", () => {
  const p = project("只写一篇通勤杯小红书文案", "24小时保温｜报告 48小时\n轻量化15%｜包装");
  finishCopy(p, "２４ 小时保温，轻量化 15%");
  assert.deepEqual(qualityCheck(p).errors, []);
  for (const claim of ["4小时保温", "24小时保冷", "48小时", "5%"]) {
    finishCopy(p, claim);
    assert.match(qualityCheck(p).errors.join(" "), /缺少证明/);
  }
});

test("a single inserted headline break preserves locked text without relaxing subtitle or spacing", () => {
  const p = project("给春山乌龙做海报，副标题「春季限定」");
  p.director.title = "春山乌龙  春日茶会";
  const step = p.director.steps.find((s) => s.action === "layout");
  const target = p.nodes.find((n) => n.id === step.id);
  const check = (title, subtitle = "春季限定") => {
    const layers = [
      { kind: "text", role: "title", text: title },
      { kind: "text", role: "subtitle", text: subtitle },
    ];
    target.data = { ...target.data, artwork: { layout: { layers } } };
    return qualityCheck(p).errors;
  };
  assert.deepEqual(check("春山乌龙  \n春日茶会"), []);
  assert.ok(check("春山乌龙 \n春日茶会").length);
  assert.ok(check("春山\n乌龙  \n春日茶会").length);
  assert.ok(check(p.director.title, "春季\n限定").length);
});

test("editable SVG keeps repeated spaces, individual line widths and the painted alphabetic baseline", () => {
  const base = {
    width: 600,
    height: 400,
    toDataURL: () => "data:image/png;base64,",
    getContext: () => ({
      save() {},
      restore() {},
      measureText: (line) => ({ width: line.length * 20, alphabeticBaseline: -32 }),
    }),
  };
  const svg = toSvg(base, [
    {
      kind: "text",
      x: 0.1,
      y: 0.1,
      width: 0.25,
      height: 0.1,
      text: "SPRING   TEA\nA  B",
      color: "#123456",
    },
  ]);
  const lines = svg.match(/<text\b[^>]*>.*?<\/text>/g);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /y="72"/);
  assert.match(lines[0], /textLength="150"/);
  assert.match(lines[0], /lengthAdjust="spacingAndGlyphs"/);
  assert.match(lines[0], /xml:space="preserve".*>SPRING   TEA</);
  assert.match(lines[1], /y="120"/);
  assert.match(lines[1], /textLength="80"/);
});

test("a thousands separator never truncates the editable price or swallows a product size", () => {
  const { readOffer, stripOffer, offerConflicts, updateAmount } = load("@/lib/director/commerce");
  const { revisedPrice } = load("@/lib/director/plan");
  const text = "活动价 ¥1,299.90，350mL";
  const offer = readOffer(text);
  assert.equal(offer.display, "1299.90");
  assert.deepEqual(offerConflicts("活动价 ¥1,299.90元", offer), []);
  assert.ok(offerConflicts("¥1,299.91", offer).length);
  assert.equal(stripOffer(text), "，350mL");
  assert.equal(updateAmount(text, "1299.90", "1099"), "活动价 ¥1099，350mL");
  assert.equal(revisedPrice("只把海报价格改为 ¥1,099.90"), "1099.90");
  assert.equal(readOffer("￥１,２９９元").display, "1299");
  assert.equal(readOffer("券后价 ¥1,299.90 限时").display, "1299.90");
  assert.equal(readOffer("售价 ¥28，350mL").display, "28");
  assert.equal(readOffer("售价 ¥28,350 毫升").display, "28");
  assert.equal(readOffer("售价 ¥28,350.5 mL").display, "28");
  assert.equal(readOffer("售价 ¥28,1080×1440海报").display, "28");
  assert.equal(readOffer("满1,000减300，到手价1,299元").threshold, "1000");
});

test("editing in place invalidates sign-off and a prepared client file even after a new review", async () => {
  const p = project("只写一篇通勤杯小红书文案");
  finishCopy(p, "原稿");
  await deliveryArchive(p);
  const step = p.director.steps.find((s) => s.deliver);
  const output = p.nodes.find((n) => n.id === step.id);
  output.data.content = "签收后编辑的正文";
  assert.equal(qualityCheck(p).approved, false);
  await assert.rejects(deliveryArchive(p), /人工验收/);
  // Re-run the downstream review without replacing the data objects.
  for (const s of p.director.steps) p.nodes.find((n) => n.id === s.id).data.inputStamp = signature(p, s);
  p.director.qualityReports.push({ ...p.director.qualityReports[0], stamp: qualityCheck(p).stamp });
  const z = await Zip.loadAsync(await (await deliveryArchive(p)).arrayBuffer());
  assert.equal(await Object.values(z.files)[0].async("string"), output.data.content);
  output.data.status = "error";
  await assert.rejects(deliveryArchive(p), /未完成|验收/);
});

test("a review for another edition and an edited nested layer cannot approve a client delivery", async () => {
  const p = project("只写一篇通勤杯小红书文案");
  finishCopy(p, "已核对的正文");
  p.director.qualityReports[0].edition = 2;
  assert.equal(qualityCheck(p).approved, false);
  await assert.rejects(deliveryArchive(p), /人工验收|版本/);
  const poster = project("给春山乌龙做一张海报");
  const step = poster.director.steps.find((s) => s.action === "layout");
  const target = poster.nodes.find((n) => n.id === step.id);
  const layer = { kind: "text", role: "title", color: "#222222", text: poster.director.title };
  target.data.artwork = { layout: { layers: [layer] } };
  const before = qualityCheck(poster).stamp;
  layer.color = "#ffffff";
  assert.notEqual(qualityCheck(poster).stamp, before);
});

test("changing an existing source invalidates the dependent step even on an in-place update", () => {
  const p = project("给春山乌龙做一张海报");
  const step = p.director.steps.find((s) => s.action === "layout");
  const source = p.nodes.find((n) => n.id === step.inputs[0]);
  source.data.outputUrl = "/tea-01.png";
  const before = [signature(p, step), qualityCheck(p).stamp];
  source.data.outputUrl = "/tea-02.png";
  assert.notEqual(signature(p, step), before[0]);
  assert.notEqual(qualityCheck(p).stamp, before[1]);
});

test("repricing accepts a single explicit amount and never treats a ratio, discount or refusal as a price", () => {
  const { revisedPrice, pricePlan } = load("@/lib/director/plan");
  for (const request of [
    "只把海报价格改成9:16",
    "只把价格改成25折",
    "价格不要改为20元，保持原价",
    "把价格改为28美元",
    "只把海报价格改成35，后改成30元",
    "只把价格改成39元或35元",
    "请把价格改为 ¥1,20 元",
    "改价 -29 元",
    "把价格改到25.905元",
    "价格改成300mL",
  ]) {
    assert.equal(revisedPrice(request), undefined, request);
    assert.throws(() => pricePlan(request, [], ""), /金额|价格|改价|价签/);
  }
  for (const [request, expected] of [
    ["只把所有海报的价格由28元调为25元", "25"],
    ["只把9:16海报价签换成 ￥１，２９９．９０ 元", "1299.90"],
    ["把价格改到25元，保持9:16", "25"],
    ["只把价格改成25.", "25"],
  ])
    assert.equal(revisedPrice(request), expected, request);
});

test("a model cannot invent prices for a text-only brief, and proof excludes the source name", async () => {
  const p = project("只写春山乌龙小红书文案", "纸盒装｜定价表29元");
  finishCopy(p, "春山乌龙，会员价29元");
  await assert.rejects(deliveryArchive(p), /金额|价格|价签/);
  p.director.facts.verified = "会员价29元｜本季价目表";
  finishCopy(p, "春山乌龙，会员价29元");
  assert.ok((await deliveryArchive(p)).size);
  finishCopy(p, "春山乌龙，会员价39元");
  await assert.rejects(deliveryArchive(p), /金额|价格|价签/);
});

test("local price routing handles thousands, decimal places, negation and multiple amounts", () => {
  const { isPriceRevision, revisedPrice } = load("@/lib/director/plan");
  for (const [request, expected] of [
    ["把海报的售价调整为 25 元", "25"],
    ["价格从 1,299 元改为 999 元", "999"],
    ["只把价签从28元改为25元，不要改图", "25"],
    ["把价格从28元调整至25元", "25"],
    ["原海报价格改到 25元 5角", undefined],
    ["价签改成25元，或者30块", undefined],
    ["价格改为 25 元或 35 元", undefined],
    ["只把价格改成 ９：１６", undefined],
    ["价格改为 19.999", undefined],
  ]) {
    assert.equal(isPriceRevision(request), true, request);
    assert.equal(revisedPrice(request), expected, request);
  }
  assert.equal(isPriceRevision("给春山乌龙做一张海报，价格28元，调整光线"), false);
});

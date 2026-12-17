const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { MockAgent } = require("undici");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { routeSkills, readSelection } = load("@/lib/director/routing");
const { makePlan, cost, verifyPlan } = load("@/lib/director/plan");
const { readReview, planRepair, invalidate } = load("@/lib/director/run");
const { POST } = load("@/app/api/agent/route");
const { publicConnection } = load("@/lib/providers/addresses");
const cases = [
  ["纯文字海报重心失衡", "线条点缀"],
  ["客厅图片太大，留白不足", "缩小图片"],
  ["画面太满，人物不能缩小，没地方放字", "局部遮挡"],
  ["精油瓶和标题图文割裂", "产品文字整合"],
  ["装饰字抢戏，价格看不清", "文字虚实"],
  ["影展中英文信息分散", "文字整合"],
  ["蛋糕背景抢色，保留品牌色", "色彩控制"],
];
const plan = (request, mode = "preview") => makePlan({
  request, mode, selection: routeSkills(request), strategy: "auto",
});
const call = body => POST(new Request("http://localhost:3000/api/agent", {
  method: "POST", headers: { origin: "http://localhost:3000", "content-type": "application/json" },
  body: JSON.stringify(body),
}));

test("the seven described problems select one layout action in preview without ordering media", () => {
  for (const [request, method] of cases) {
    const p = plan(request);
    const d = verifyPlan(p);
    assert.equal(cost(d.steps), 0);
    assert.deepEqual(d.steps.map(s => s.skill), ["visual-layout"]);
    const text = p.nodes.at(-1).data.content;
    assert.ok(text.includes("未看图") && text.includes("· " + method + "。"), text);
  }
  assert.doesNotMatch(plan("画面太满，尺寸锁定").nodes.at(-1).data.content, /缩小图片/);
  assert.doesNotMatch(plan("优化海报排版，刻意留白").nodes.at(-1).data.content, /初选/);
  assert.deepEqual(readSelection(["poster-production"], "优化这张海报排版"), ["visual-layout"]);
  for (const text of ["这张海报怎么优化", "这张海报的排版有点乱", "这张图太满了"])
    assert.deepEqual(routeSkills(text), ["visual-layout"]);
  assert.deepEqual(routeSkills("给咖啡做张海报，避免图文割裂"), ["poster-production"]);
  assert.deepEqual(routeSkills("做一张海报，避免信息分散"), ["poster-production"]);
});

test("canvas distinguishes graphic feedback from arranging graph nodes", async () => {
  const existingNodes = [{ id: "1", nodeType: "image", label: "原稿" }];
  const demo = async prompt => (await call({ prompt, existingNodes })).json();
  const feedback = await demo("请优化这张图的排版");
  assert.equal(feedback.shouldAutoLayout, false);
  assert.deepEqual(feedback.plannedNodes.map(n => n.nodeType), ["text", "text"]);
  assert.equal(feedback.estimatedCredits, 0);
  const arrange = await demo("帮我整理画布节点排版");
  assert.equal(arrange.shouldAutoLayout, true);
  assert.equal(arrange.plannedNodes.length, 0);
});

test("graphic production uses layout review in place, respects locks, and passes the fix to the right image", () => {
  for (const request of ["做一张海报", "做一张电商主图", "做一张小红书封面"]) {
    const p = plan(request, "live");
    const d = verifyPlan(p);
    const checks = d.steps.filter(s => s.action === "check");
    assert.deepEqual(checks.map(s => s.skill), ["visual-layout"]);
    assert.equal(cost(d.steps), 11);
    const image = d.steps.find(s => s.action === "image");
    const reason = "色彩控制。降低右上角背景饱和度，保留商品原色。";
    const verdict = readReview(JSON.stringify({ decision: "repair", fix: "image", reason }));
    const repair = planRepair(p, checks[0], verdict);
    assert.equal(repair.target.id, image.id);
    const revised = invalidate(p, image.id, repair.reason);
    assert.ok(revised.find(n => n.id === image.id).data.prompt.includes(reason));
    p.nodes.find(n => n.id === image.id).data.approved = true;
    assert.equal(planRepair(p, checks[0], verdict), undefined);
  }
  assert.ok(!plan("做一条10秒短片").director.steps.some(s => s.skill === "visual-layout"));
});

test("implicit vision review sends the actual attachment, preflight and acceptance share the same seven methods", async t => {
  const mock = new MockAgent();
  mock.disableNetConnect();
  t.after(() => mock.close());
  t.mock.method(publicConnection, "dispatch", mock.dispatch.bind(mock));
  const image = "data:image/jpeg;base64,/9j/2Q==";
  const apiConfig = { llmBaseUrl: "https://vision.example/v1", llmApiKey: "fixture", llmModel: "vision-model" };
  const steps = plan("做一张海报", "live").director.steps;
  const preflight = steps.find(s => s.skill === "visual-prompt-studio");
  const check = steps.find(s => s.action === "check");
  for (const step of [undefined, preflight, check]) {
    let messages;
    const answer = step === check ? '{"decision":"pass","reason":"配色与留白符合简报"}' : "将日期和展名放在同一对齐轴上。";
    mock.get("https://vision.example").intercept({ path: "/v1/chat/completions", method: "POST" })
      .reply(async ({ body }) => {
        messages = (await new Response(body).json()).messages;
        return { statusCode: 200, data: { choices: [{ message: { content: answer } }] } };
      });
    const response = await call({
      director: step?.action, skill: step && { id: step.skill }, prompt: step?.instruction ?? "帮我看看排版",
      referenceImages: [image], apiConfig,
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(messages[1].content[1].image_url.url, image);
    for (const [, name] of cases) assert.ok(messages[0].content.includes(name));
    if (step) assert.equal(result.content, answer);
    else assert.equal(result.plannedNodes[1].content, answer);
  }
  mock.assertNoPendingInterceptors();
});

const { layoutChoices, layoutSuggestion, layoutFamilies } = load("@/data/visualLayout");
const { nextDesignSkills, planSkill } = load("@/lib/skills/workflow");
const { skills } = load("@/lib/director/routing");
const methods = (request, context) => layoutChoices(request, context).map(c => c.method.name);

test("all layout techniques are reachable from real symptoms and constraints", () => {
  const examples = [
    ["画面太满", ["", "主体尺寸锁定", "横版", "有多余道具", "必须满版"]],
    ["文字压脸", ["", "天空干净", "电影夜景", "有独立页脚", "长标题"]],
    ["信息分散", ["", "展示价格", "双语", "场次", "多栏"]],
    ["文字太抢", ["", "黑白印刷", "小屏", "字体锁定", "巨型装饰字"]],
    ["背景抢色", ["", "配色锁定", "同色系", "自然材质", "多个高亮"]],
    ["图文割裂", ["", "弧形瓶盖", "沿人物视线", "主体有镂空", "允许概念化"]],
    ["重心失衡", ["", "电子乐", "建筑", "自然茶园", "音乐"]],
  ];
  const selected = examples.flatMap(([issue, contexts]) =>
    contexts.map(context => methods(issue + "，" + context)[0]));
  assert.deepEqual(selected, layoutFamilies.flatMap(f => f.methods.map(m => m.name)));
  assert.equal(new Set(selected).size, 35);
});

test("constraints win over stylistic cues, alternatives stay distinct and compatible", () => {
  assert.deepEqual(methods("茶叶海报重心失衡，不用线条，信息分散"), ["文字整合", "自然光影"]);
  assert.deepEqual(methods("海报画面太空", "禁忌 线条、点阵"), ["几何呼应"]);
  assert.deepEqual(methods("画面太空，不要任何装饰"), []);
  assert.deepEqual(methods("文字太抢，信息分散，纯图"), []);
  assert.deepEqual(methods("重心失衡，画面太满"), ["缩小图片"]);
  assert.deepEqual(methods("茶叶海报信息分散，重心失衡，只改一处"), ["文字整合"]);
  assert.deepEqual(methods("图文割裂，允许概念化", "包装锁定"), ["产品文字整合"]);
  assert.deepEqual(methods("留白不足，主体锁定，禁止调色，严禁扩图"), []);
  assert.deepEqual(methods("现状已达标", "重心失衡"), []);
  const divergent = layoutSuggestion("茶礼海报重心失衡，不要线条，给三种方向");
  assert.deepEqual(divergent.split("\n").map(s => s.split(" · ")[1].split("。")[0]), ["自然光影", "点阵节奏", "几何呼应"]);
  assert.doesNotMatch(divergent, /线条点缀/);
});

test("layout combines grid and type measurements and feeds the selected result back to production", () => {
  const request = "优化排版，信息分散。海报宽1080，左右各72，6列，跨三列，列沟24，价格区宽200。";
  const text = plan(request).nodes.at(-1).data.content;
  assert.match(text, /136 px/);
  assert.match(text, /456 px/);
  assert.match(text, /712 px/);
  const brief = {subject: "茶礼海报", details: "重心失衡", brand: { forbiddenRules: "线条、自然光影" }};
  const img = planSkill(skills.get("poster-production"), brief).find(n => n.nodeType === "image");
  assert.match(img.prompt, /小点/);
  assert.doesNotMatch(img.prompt, /短线|初选|备选|窗影/);
  const targetIds = id => nextDesignSkills({data:{status:"done",textSkillId:id,content:"已确认"}}).map(s=>s.id);
  assert.ok(targetIds("aesthetic-direction").includes("visual-layout"));
  assert.ok(targetIds("brand-check").includes("visual-layout"));
  assert.deepEqual(targetIds("visual-layout"), ["poster-single-edit","visual-prompt-studio","cjk-typesetting","layout-grid"]);
});

test("combined reviews share results, and the final layout check consumes actual visual and type decisions", () => {
  const review = plan("优化这张海报的排版，中文排版与字阶校样和网格间距与跨幅重排，信息分散");
  const { steps } = verifyPlan(review);
  assert.equal(steps.at(-1).skill, "visual-layout");
  assert.equal(steps.length, 3);
  for (const source of steps.slice(0,-1)) assert.ok(steps.at(-1).inputs.includes(source.id));
  const p = makePlan({request:"做一张茶叶海报，售价28元",selection:["poster-production"],mode:"live",
    guides:["approved-guide","layout-grid"], strategy:"auto"});
  const ordered = verifyPlan(p).steps;
  const step = id => ordered.find(s => s.skill === id);
  const visual = step("visual-prompt-studio");
  for (const id of ["approved-guide","layout-grid","aesthetic-direction"]) assert.ok(visual.inputs.includes(step(id).id));
  assert.ok(step("cjk-typesetting").inputs.includes(visual.id));
  assert.ok(step("visual-layout").inputs.includes(visual.id));
  assert.ok(step("visual-layout").inputs.includes(step("cjk-typesetting").id));
  assert.equal(cost(ordered), 11);
  const {revise} = load("@/lib/director/revision");
  for(const [reason,expected] of [["网格边距不一致","layout-grid"],["标题断行错误","cjk-typesetting"],["图文关系混乱","visual-layout"]]){
    const result = revise(p,step("visual-layout"),{scope:"visual",reason});
    const steps = verifyPlan(result.candidate).steps;
    assert.equal(steps.find(s=>s.purpose==="revision").skill,expected);
    assert.ok(steps.find(s=>s.action==="check").inputs.includes(result.revision.id));
  }
});

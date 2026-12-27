const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { balancedLines } = load("../src/lib/artwork/lineBreak");
const { posterArtwork, posterSpaceHint } = load("../src/lib/artwork/poster");

test("line breaks keep the original copy, closing punctuation, model codes and measures together", () => {
  const measure = (s) => [...s].length;
  for (const [text, keep] of [
    ["轻盈降噪耳机全新款AX-3100Pro今日上新仅售¥1899.90元", "AX-3100Pro"],
    ["新品试试5G-AX5000轻便机", "5G-AX5000"],
    ["今天限时只要¥1899.90元即可带走", "¥1899.90元"],
    ["抹茶拿铁，250 mL 随身装", "250 mL"],
    ["补水清爽150毫升细腻泡沫", "150毫升"],
    ["氨基酸洁面乳150mL×2瓶即刻选购", "150mL×2瓶"],
    ["新品 150 mL × 2 支双享装", "150 mL × 2 支"],
    ["净含量2 × 150 mL便携装", "2 × 150 mL"],
    ["限时装500毫克×2粒优惠购", "500毫克×2粒"],
    ["柔软轻盈👩‍👧一起去野餐", "👩‍👧"],
  ]) {
    const lines = balancedLines(text, measure);
    assert.equal(lines.join(""), text);
    assert.equal(lines.length, 2);
    assert.ok(
      lines.some((l) => l.includes(keep)),
      lines.join("/"),
    );
    assert.doesNotMatch(lines[1], /^[，。！？]/);
  }
  assert.deepEqual(balancedLines("桂花入茶，留住一季秋天", measure), ["桂花入茶，", "留住一季秋天"]);
  assert.deepEqual(balancedLines("AX-3100Pro", measure), ["AX-3100Pro"]);
});

test("the selected direction reserves the same side when requesting a clean plate", () => {
  assert.match(posterSpaceHint("3:4", { variant: "product" }), /上方/);
  assert.match(posterSpaceHint("3:4", { variant: "emotion" }), /下方/);
  assert.match(posterSpaceHint("1:1", { variant: "brand" }), /左栏/);
  assert.match(posterSpaceHint("16:9", { variant: "emotion" }), /右栏/);
});

function blankPhoto(t) {
  const globals = ["document", "window", "Image"];
  const previous = globals.map((name) => global[name]);
  t.after(() =>
    globals.forEach((name, i) => {
      if (previous[i] === undefined) delete global[name];
      else global[name] = previous[i];
    }),
  );
  const ctx = new Proxy(
    {
      letterSpacing: "0px",
      measureText(s) {
        return {
          width: [...s].length * (Number(this.font.match(/([\d.]+)px/)[1]) + parseFloat(this.letterSpacing)),
        };
      },
      getImageData(x, y, w, h) {
        return { data: new Uint8ClampedArray(w * h * 4).fill(255) };
      },
    },
    {
      get(target, key) {
        return target[key] ?? (() => {});
      },
    },
  );
  global.document = { createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:" }) };
  global.window = { location: { href: "http://localhost" } };
  global.Image = class {
    naturalWidth = 1440;
    naturalHeight = 810;
    async decode() {}
  };
}

test("a short portrait title uses clear space without intruding on the product or changing the text", async (t) => {
  blankPhoto(t);
  const { toSvg } = load("../src/lib/artwork/layout");
  const image = Object.assign(new Image(), { naturalWidth: 1080, naturalHeight: 1440 });
  const title = "山水成双",
    subtitle = "竹纹双罐茶礼";
  const render = (y) =>
    posterArtwork(image, title, "", false, {
      variant: "emotion",
      subtitle,
      protect: [{ x: 0.1, y, width: 0.8, height: 1 - y }],
    });
  const { base, layout } = await render(0.5);
  const [headline, label] = layout.layers;
  assert.ok(headline.y > 0.1);
  assert.ok((label.height * 168 * 1440) / 1080 >= 8);
  assert.ok(label.y + label.height < 0.5);
  const svg = toSvg(base, layout.layers);
  assert.match(svg, /letter-spacing="[^"]+"[^>]*>山水成双<\/text>/);
  assert.match(svg, />竹纹双罐茶礼<\/text>/);
  const limited = await render(0.28);
  const sub = limited.layout.layers.find((l) => l.role === "subtitle");
  assert.ok(sub.y + sub.height < 0.28);
  assert.ok(sub.y < label.y);
});

test("a longer SKU title stays in its original column and off the replacement photograph", async (t) => {
  blankPhoto(t);
  const { previewVersion } = load("../src/lib/artwork/productVersions");
  const { layerBounds } = load("../src/lib/artwork/spaceMeasure");
  const copy = "龙井礼盒全新上市";
  for (const variant of ["product", "emotion", "brand"]) {
    for (const title of ["春山乌龙", "桂花入茶，留住一季秋天"]) {
      const { layout } = await posterArtwork(new Image(), title, "¥28", false, {
        variant,
        subtitle: "武夷山",
        logoText: "春山茶舍",
        cta: "选购茶礼",
      });
      const before = structuredClone(layout);
      const version = await previewVersion(layout, "poster-title", "16:9", "TEA-15", copy, "/photo.webp", {
        "poster-price": "58",
      });
      const layer = version.layout.layers.find((l) => l.role === "title");
      const box = layerBounds(layer),
        photo = version.layout.frame;
      assert.equal(layer.text.replace("\n", ""), copy);
      assert.ok(box.x + box.width <= photo.x || box.x >= photo.x + photo.width, variant);
      assert.ok(version.layout.review.thumbnailTitlePx >= 8);
      assert.ok(!version.layout.review.warnings.some((w) => /重叠|超出/.test(w)));
      assert.deepEqual(layout, before);
    }
  }
});

test("an explicit conflict between the headline and price stops before a paid generation", () => {
  const { makePlan } = load("../src/lib/director/plan");
  const plan = (text) =>
    makePlan({
      request: "给春山乌龙做海报，主标题「仅28元的午后」，" + text,
      selection: ["poster-production"],
      mode: "live",
      strategy: "auto",
    });
  assert.throws(() => plan("售价39元"), /价签/);
  assert.throws(() => plan("不显示价格"), /价签/);
  assert.equal(plan("售价28元").director.price, "28");
});

test("a composition reference is not the product even when it was attached first", () => {
  const { productReference } = load("../src/lib/skills/references");
  const layout = { role: "构图", url: "/layout.webp" };
  const model = { role: "角色", url: "/model.webp" };
  const product = { role: "商品外观", url: "/product.webp" };
  assert.equal(productReference([layout, model, product]), product.url);
  assert.equal(productReference([layout, model]), undefined);
  assert.equal(productReference([{ url: "/legacy.webp" }]), "/legacy.webp");
});

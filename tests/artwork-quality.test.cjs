const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { posterPlacement } = load("../src/lib/artwork/poster");
const { newArtwork, toSvg } = load("../src/lib/artwork/layout");
const { versionLayout } = load("../src/lib/artwork/productVersions");

const zones = [
  { side: "top", box: { x: 0, y: 0, width: 1, height: 0.3 } },
  { side: "bottom", box: { x: 0, y: 0.7, width: 1, height: 0.3 } },
];

test("portrait crops preserve both tea tins, the cleanser cap and the full headphone arch", () => {
  const { previewCrop } = load("@/lib/director/files");
  for (const aspect of [0.6, 0.84, 1.3, 1.78]) {
    for (const [name, left, right, top, bottom] of [
      ["tea-gift", 0.355, 0.923, 0.075, 0.88],
      ["green-cleanser", 0.38, 0.61, 0.09, 0.84],
      ["cyber-audio", 0.277, 0.708, 0.04, 0.8],
    ]) {
      const box = previewCrop("/images/studio/" + name + ".webp", aspect);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1 && box.y + box.height <= 1);
      assert.ok(box.x <= left && box.x + box.width >= right && box.y <= top && box.y + box.height >= bottom);
    }
    assert.deepEqual(previewCrop("data:image/png;base64,", aspect), { x: 0, y: 0, width: 1, height: 1 });
  }
});

test("a busy product edge or locked area moves text to clear space, otherwise photo and type are separated", () => {
  const rgba = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  const image = { width: 100, height: 100, rgba };
  assert.equal(posterPlacement(image, zones).side, "top");
  assert.equal(posterPlacement(image, zones, "#000000", [zones[0].box]).side, "bottom");
  for (let x = 20; x < 60; x++)
    for (let y = 8; y < 23; y++) {
      const offset = (y * 100 + x) * 4;
      rgba.fill(20, offset, offset + 3);
    }
  const result = posterPlacement(image, zones);
  assert.equal(result.side, "bottom");
  assert.equal(result.framed, false);
  assert.equal(posterPlacement(image, zones, "#ffffff").framed, true);
  assert.equal(posterPlacement(image, zones, "#000000", [zones[1].box]).framed, true);
  rgba.fill(0);
  assert.equal(posterPlacement(image, zones).framed, true);
});

test("SKU change removes obsolete amounts and gifts from editable source, including hidden layers", () => {
  const template = {
    ...newArtwork(),
    layers: [
      { id: "title", kind: "text", role: "title", text: "春山乌龙" },
      { id: "p", kind: "text", role: "price", text: "¥28" },
      { id: "gift", kind: "text", text: "赠 1 袋茶样" },
      { id: "hidden", kind: "text", hidden: true, text: "限时 26 元" },
      { id: "detail", kind: "text", role: "sellingPoint", text: "武夷岩茶" },
      { id: "brand", kind: "text", role: "brand", text: "花园茶铺" },
    ],
  };
  const change = (fields) => versionLayout(template, "title", "桂花龙井", "3:4", fields);
  assert.deepEqual(
    change().layers.map((l) => l.text),
    ["桂花龙井", "花园茶铺"],
  );
  assert.deepEqual(
    change({ p: "39.90", gift: "新客赠茶罐" }).layers.map((l) => l.text),
    ["桂花龙井", "¥39.90", "新客赠茶罐", "花园茶铺"],
  );
  assert.throws(() => change({ p: "39.999" }), /价格/);
  assert.equal(template.layers[1].text, "¥28");
});

test("SVG contains editable brand typography, escapes text and keeps the font weight", () => {
  const svg = toSvg({ width: 1080, height: 1440, toDataURL: () => "data:image/png;base64," }, [
    {
      id: "heading",
      kind: "text",
      text: "春山 & <乌龙>",
      color: "#456789",
      fontFamily: '"Noto Sans SC", sans-serif',
      weight: 700,
      x: 0.05,
      y: 0.04,
      width: 0.6,
      height: 0.06,
    },
  ]);
  assert.match(svg, /font-family="&quot;Noto Sans SC&quot;, sans-serif"/);
  assert.match(svg, /font-weight="700"/);
  assert.match(svg, />春山 &amp; &lt;乌龙&gt;<\/text>/);
});

// The layout contract can be exercised in Node using a flat photo and fixed
// glyph metrics. Pixel fidelity and real fonts are checked in the browser.
test("poster variants preserve the commercial copy and reflow for different aspect ratios", async (t) => {
  const { posterArtwork } = load("../src/lib/artwork/poster");
  const previous = global.document;
  t.after(() => {
    if (previous === undefined) delete global.document;
    else global.document = previous;
  });
  const noop = () => {};
  const context = {
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    drawImage: noop,
    fillRect: noop,
    clearRect: noop,
    fillText: noop,
    beginPath: noop,
    rect: noop,
    clip: noop,
    measureText(text) {
      return { width: [...text].length * Number(this.font.match(/([\d.]+)px/)[1]) };
    },
    getImageData(x, y, w, h) {
      return { data: new Uint8ClampedArray(w * h * 4).fill(255) };
    },
  };
  global.document = { createElement: () => ({ getContext: () => context }) };
  const design = {
    subtitle: "来自武夷山",
    cta: "立即购买",
    sellingPoint: "一盒十二袋",
    fontFamily: "PingFang SC",
    ink: "#17372e",
    background: "#fffcf8",
    accent: "#dc802b",
    logoText: "春山茶舍",
  };
  for (const [naturalWidth, naturalHeight, variant, position] of [
    [540, 960, "emotion", "下方"],
    [720, 960, "product", "上方"],
    [800, 800, "brand", "左栏"],
    [960, 540, "product", "左栏"],
  ]) {
    const { layout, base } = await posterArtwork({ naturalWidth, naturalHeight }, "新茶上市", "¥28", false, {
      ...design,
      variant,
    });
    assert.deepEqual([base.width, base.height], [naturalWidth, naturalHeight]);
    const text = layout.layers.filter((l) => l.kind === "text");
    assert.deepEqual(Object.fromEntries(text.map((l) => [l.role, l.text])), {
      title: "新茶上市",
      price: "¥28",
      subtitle: "来自武夷山",
      sellingPoint: "一盒十二袋",
      cta: "立即购买",
      brand: "春山茶舍",
    });
    assert.ok(text.every((l) => l.fontFamily === design.fontFamily));
    assert.equal(text.find((l) => l.role === "title").color, design.ink);
    assert.equal(layout.layers.find((l) => l.id === "poster-paper").color, design.background);
    assert.equal(layout.layers.find((l) => l.id === "poster-button").color, design.accent);
    assert.ok(layout.review.placement.startsWith(position));
    const swap = versionLayout(layout, "poster-title", "新款", naturalWidth + ":" + naturalHeight);
    assert.ok(swap.frame);
    assert.equal(layout.frame, undefined);
    assert.ok(position === "左栏" ? swap.frame.x > 0 : swap.frame.height < 1);
    assert.ok(text.every((l) => l.x >= 0 && l.y >= 0 && l.x + l.width <= 1 && l.y + 1.2 * l.height <= 1));
    assert.ok(!layout.review.warnings.some((s) => s.includes("重叠") || s.includes("不足 8px")));
  }
});

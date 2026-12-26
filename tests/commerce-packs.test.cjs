const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename);
const { readOffer, offerConflicts, updateAmount, stripOffer, quantities, quantityConflict } = load(
  "../src/lib/director/commerce",
);
const { versionLayout, previewVersion } = load("../src/lib/artwork/productVersions");
const { newArtwork } = load("../src/lib/artwork/layout");

test("promotional and coupon prices override the original, with explicit choices and thresholds preserved", () => {
  for (const text of [
    "原价299，会员价199",
    "日常价299，新客价199元",
    "原价299，实付199元",
    "原价299，首发价199",
    "活动价299，券后到手199元",
    "满100元减10元，199元",
    "活动价299，会员价199，仅显示会员价",
  ])
    assert.equal(readOffer(text).display, "199", text);
  assert.equal(readOffer("原价299，会员价199，仅显示原价").display, "299");
  assert.equal(readOffer("满100元减10元").display, "");
  assert.equal(readOffer("到手2瓶").display, "");
  const offer = readOffer("满1,000减300，会员价199");
  assert.deepEqual(offerConflicts("满1,000减300，会员价199元", offer), []);
  assert.ok(offerConflicts("会员价299", offer).length);
  assert.equal(stripOffer("350mL×2，会员价199元"), "350mL×2，");
  assert.equal(updateAmount("到手2瓶，满2元减1元，会员价2", "2", "3"), "到手2瓶，满2元减1元，会员价3");
});

test("pack size, count and units are checked together without interpreting model codes or purchase thresholds", () => {
  const facts = "规格 150mL×2瓶 + 50mL×3支｜规格书";
  assert.deepEqual(quantities("2 × 0.15 L + 3*50毫升"), quantities("50mLx3 + 150ml×2瓶"));
  assert.equal(quantityConflict("2 × 0.15 L + 3*50毫升", facts), undefined);
  assert.equal(quantityConflict("总净含量450mL", facts), undefined);
  assert.match(quantityConflict("总量300mL", facts), /300mL.*450mL/);
  assert.match(quantityConflict("总净含量450mL", "规格150mL×2瓶\n规格50mL×3支"), /450mL/);
  assert.match(quantityConflict("总净含量450mL", "规格150mL×2瓶 + 50g×3包"), /450mL/);
  assert.match(quantityConflict("150ml×3瓶 + 50ml×2支", facts), /150mL×3.*150mL×2/);
  assert.match(quantityConflict("2 × 150 mL", "规格 3×150 ml"), /150mL×2.*150mL×3/);
  assert.match(quantityConflict("5粒装", "规格4粒装"), /数量.*5.*4/);
  assert.equal(quantityConflict("总净含量300毫升", "规格150ml×2瓶"), undefined);
  assert.match(quantityConflict("300毫升/瓶", "规格150ml×2瓶"), /300mL/);
  assert.equal(quantityConflict("1,000毫升", "净含量1L"), undefined);
  assert.equal(quantityConflict("净含量： 1,000 mL", "规格1升"), undefined);
  assert.equal(quantityConflict("售价 28，350mL", "规格350mL"), undefined);
  assert.equal(quantityConflict("净重500mg", "净含量0.5g"), undefined);
  assert.match(quantityConflict("净重2斤", "规格500克"), /1000g.*500g/);
  assert.deepEqual(quantities("AX-3100G，5G轻薄手机，SKU500ML，第二件半价，满2件减10元"), []);
});

test("changing SKU clears old promotions and package sizes even on hidden layers while keeping reusable branding", async () => {
  const template = {
    ...newArtwork(),
    layers: [
      { id: "title", kind: "text", role: "title", text: "旧款\n茶叶" },
      { id: "price", kind: "text", role: "price", text: "¥299" },
      { id: "brand", kind: "text", role: "brand", text: "春山茶社" },
      { id: "cta", kind: "text", role: "cta", text: "立即购买" },
      ...[
        "会员价129",
        "满200减20",
        "买二免一",
        "第二件半价",
        "售价129",
        "3支装",
        "２罐",
        "120粒装",
        "旧款茶叶推荐",
        "AX-3100G",
      ].map((text, i) => ({ kind: "text", id: "item" + i, hidden: i % 2 === 0, text })),
    ],
  };
  const output = versionLayout(template, "title", "桂花乌龙", "3:4", { price: "￥１,２９９.９０元" });
  assert.deepEqual(
    output.layers.map((l) => l.text),
    ["桂花乌龙", "¥1299.90", "春山茶社", "立即购买"],
  );
  assert.equal(template.layers[1].text, "¥299");
  await assert.rejects(
    previewVersion(template, "title", "3:4", "A", "150mL×3瓶", "/image.webp", {}, "规格150mL×2瓶"),
    /150mL×3.*150mL×2/,
  );
});

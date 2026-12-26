const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { readOffer, offerConflicts, stripOffer, updateAmount, quantityConflict, quantities } = load(
  "../src/lib/director/commerce",
);
const { imageOrders, printSettings } = load("../src/lib/director/brief");
const { versionLayout } = load("../src/lib/artwork/productVersions");

test("multipacks do not consume the requested image dimensions", () => {
  for (const sku of ["2×150mL洁面乳", "3×500克米粉", "2 x 1.5L汽水", "2*12片装面膜"]) {
    const [order] = imageOrders("给" + sku + "做一张1080×1440海报");
    assert.deepEqual([order.count, order.width, order.height], [1, 1080, 1440], sku);
  }
  assert.throws(() => imageOrders("给2×150mL洁面乳做一张32×32海报"), /像素/);
  assert.deepEqual(quantities("2×150ml×3"), ["150mL×6"]);
  assert.match(quantityConflict("2×150ml×3", "规格150ml×2"), /×6.*×2/);
  assert.equal(quantityConflict("总净含量900mL", "规格2×150ml×3"), undefined);
});

test("negative price cannot silently become positive, including in a proposed revision", () => {
  const offer = readOffer("型号AX-29，售价29元");
  assert.equal(offer.display, "29");
  for (const text of ["售价-29元", "到手价：−￥29", "￥－２９", "-29元"]) {
    assert.throws(() => readOffer(text), /负数/, text);
    assert.ok(offerConflicts(text, offer).length, text);
  }
});

test("new-buyer and after-coupon copy selects, replaces and removes the same offer", () => {
  for (const label of ["新人价", "券后仅需", "到手只要", "券后：仅需"]) {
    const line = label + "89元";
    const offer = readOffer("原价99元，" + line);
    assert.equal(offer.display, "89", label);
    assert.equal(updateAmount(line, "89", "79"), label + "79元");
    assert.equal(stripOffer("春茶 " + line), "春茶 ");
    assert.ok(offerConflicts(label + "99", offer).length);
  }
});

test("switching a short product title keeps the brand and evergreen copy while clearing giveaways", () => {
  const template = {
    layers: ["茶", "春山茶舍", "配送服务", "到手即用", "买茶送礼", "送一盒", "新人价59"].map((text, i) => ({
      id: String(i),
      kind: "text",
      text,
      role: ["title", "brand", "cta"][i],
    })),
  };
  assert.deepEqual(
    versionLayout(template, "0", "桂花", "1:1").layers.map((l) => l.text),
    ["桂花", "春山茶舍", "配送服务", "到手即用"],
  );
});

test("centimetre margins obey the same preflight rule as millimetres", () => {
  for (const value of ["边距1cm", "1厘米留白", "边距10mm", "边距-5mm", "四周留白各1厘米"])
    assert.throws(() => printSettings("交付A4 PDF，" + value), /边距/);
  assert.deepEqual(printSettings("交付A4 PDF，边距0.5厘米"), { paper: "A4", margin: 5 });
});

test("a ratio, discount, malformed amount or foreign price cannot be shown as a yuan amount", () => {
  const offer = readOffer("售价29，350mL，9:16");
  assert.equal(offer.display, "29");
  for (const text of ["售价9:16", "售价25折", "售价1,99元", "售价29美元", "原价99，活动价29USD"]) {
    assert.throws(() => readOffer(text), /金额/, text);
    assert.ok(offerConflicts(text, offer).length, text);
  }
});

test("common promotional qualifiers cannot introduce an unconfirmed amount or foreign currency", () => {
  const confirmed = readOffer("售价28元");
  for (const text of ["券后低至29", "只需29块", "现价$29", "售价25元5角", "售价29元5"])
    assert.ok(offerConflicts(text, confirmed).length, text);
  assert.throws(() => readOffer("现价$29"), /金额/);
  assert.throws(() => readOffer("售价25元5角"), /金额/);
  assert.equal(readOffer("券后低至29").display, "29");
  assert.equal(readOffer("只需29块").display, "29");
  assert.equal(readOffer("3块巧克力，售价29元").display, "29");
  assert.deepEqual(offerConflicts("售价28元，3块巧克力", confirmed), []);
  assert.equal(updateAmount("券后低至29，原味3块巧克力", "29", "19"), "券后低至19，原味3块巧克力");
  assert.equal(updateAmount("只需29块", "29", "19"), "只需19块");
  assert.equal(stripOffer("春茶只需29块钱即可带走"), "春茶即可带走");
  assert.equal(updateAmount("原味3块巧克力，只需3块", "3", ""), "原味3块巧克力，");
  assert.equal(updateAmount("每盒3块", "3", "19"), "每盒3块");
});

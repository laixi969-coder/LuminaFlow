const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { isolateSubject, cutoutCrop, detailWindows } = load("@/lib/artwork/subject");
const { posterPlacement } = load("@/lib/artwork/poster");
const { skuFindings, skuAreas } = load("@/lib/director/quality");

function scene(bg = 255) {
  const rgba = new Uint8ClampedArray(100 * 100 * 4).fill(bg);
  return {
    rgba,
    width: 100,
    height: 100,
    add(x, y, w, h, color) {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) rgba.set([color, color, color, 255], (100 * j + i) * 4);
    },
  };
}
test("transparent margins can shrink without clipping a detached cap or accessory", () => {
  const image = scene(0);
  image.add(65, 28, 14, 50, 40);
  image.add(67, 16, 10, 6, 20);
  image.add(89, 68, 6, 10, 140);
  const subject = isolateSubject(image);
  assert.equal(subject.method, "alpha");
  for (const ratio of [9 / 16, 1, 16 / 9]) {
    const box = cutoutCrop(subject, ratio, 1);
    assert.ok(box.x <= 0.65 && box.y <= 0.16);
    assert.ok(box.x + box.width >= 0.95 && box.y + box.height >= 0.78);
    assert.ok(box.x + box.width <= 1 && box.y + box.height <= 1);
  }
});
test("a pale package edge in an otherwise readable area moves the type to the opposite side", () => {
  const image = scene();
  image.add(34, 18, 32, 47, 235);
  const zones = [
    { side: "top", box: { x: 0, y: 0, width: 1, height: 0.25 } },
    { side: "bottom", box: { x: 0, y: 0.75, width: 1, height: 0.25 } },
  ];
  assert.equal(posterPlacement(image, zones).side, "bottom");
  assert.equal(cutoutCrop(isolateSubject(image), 1, 1), undefined);
});
test("off-centre packaging keeps continuous label and cap coverage without manual focus", () => {
  for (const left of [4, 78]) {
    const image = scene();
    image.add(left, 12, 18, 74, 230);
    const { windows, method } = detailWindows(image, 1920, 1080);
    assert.equal(method, "matte");
    assert.equal(windows.length, 1);
    assert.ok(windows[0].y <= 0.12 && windows[0].y + windows[0].height >= 0.86);
    for (const box of windows) {
      assert.ok(box.x <= left / 100 && box.x + box.width >= (left + 18) / 100);
      assert.ok(box.y >= 0 && box.y + box.height <= 1);
    }
  }
});
test("mixed borders and blank images cannot authorize a crop", () => {
  for (const image of [scene(), scene(0), scene(255)]) {
    if (image.rgba[3]) image.add(0, 0, 15, 100, 110);
    assert.equal(isolateSubject(image), undefined);
    assert.equal(detailWindows(image, 100, 100).method, "texture");
  }
});
test("conflicting or empty product evidence cannot be hidden behind a positive summary", () => {
  const fields = skuAreas.map((area, i) => ({
    area,
    result: "一致",
    original: ["金色圆盖", "竹子图案", "120mL", "浅蓝色"][i],
    candidate: ["金色圆盖", "竹子图案", "120mL", "浅蓝色"][i],
    position: "正面",
  }));
  assert.ok(skuFindings(fields));
  assert.equal(skuFindings(fields.map(({ area }) => ({ ...fields[2], area }))), undefined);
  assert.equal(skuFindings([...fields, { ...fields[0], result: "不一致" }]), undefined);
  for (const word of ["同上", "一致", "N/A", "疑似浅蓝色", "不确定"]) {
    fields[0].original = fields[0].candidate = word;
    assert.equal(skuFindings(fields), undefined);
  }
});

test("a visual signoff needs distinct evidence of hierarchy, feed legibility and identity", () => {
  const { visualAssessment } = load("@/lib/director/visualReview");
  const verdict = { decision: "pass", reason: "标题下的杯口有完整的高光边界，未覆盖包装。" };
  const raw = {
    focus: "从右侧价签回到标题与杯口",
    thumbnail: "留白使杯盖与背景分离",
    identity: "双层杯盖红色锁扣能辨识",
  };
  const result = visualAssessment(verdict, raw);
  assert.equal(result.decision, "pass");
  for (const field of Object.keys(raw)) {
    assert.match(result.reason, new RegExp(raw[field]));
    assert.equal(visualAssessment(verdict, { ...raw, [field]: "无法确认" }).decision, "manual");
  }
  assert.equal(visualAssessment(verdict, { ...raw, thumbnail: raw.focus }).decision, "manual");
  assert.equal(visualAssessment(verdict, raw, { warnings: ["价签与标题重叠"] }).decision, "manual");
  assert.equal(visualAssessment({ ...verdict, fix: "image" }, raw).decision, "manual");
  assert.equal(
    visualAssessment({ ...verdict, decision: "repair", fix: "price-first" }, {}).decision,
    "repair",
  );
});

test("replacement keeps the type area's actual tint, including a light title on a dark photograph", () => {
  const { versionLayout } = load("@/lib/artwork/productVersions");
  const { contrastRatio, srgbLuminance, parseHexColor } = load("@/lib/artwork/spaceMeasure");
  const image = scene();
  image.add(0, 0, 100, 100, 45);
  const box = { x: 0, y: 0, width: 0.45, height: 1 };
  const area = posterPlacement(image, [{ side: "left", box }]);
  assert.equal(area.ink, "#ffffff");
  const title = { id: "poster-title", role: "title", kind: "text", text: "春山", color: area.ink };
  const swap = (color) =>
    versionLayout(
      { ratio: "1:1", layers: [title], replacementFrame: { x: 0.45, y: 0, width: 0.55, height: 1, color } },
      "poster-title",
      "龙井",
      "1:1",
    );
  assert.equal(swap(area.tint).frame.color, "#2d2d2d");
  for (const color of [area.tint, "#faf9f5"]) {
    const version = swap(color);
    assert.equal(version.layers[0].color, area.ink);
    assert.ok(contrastRatio(1, srgbLuminance(...parseHexColor(version.frame.color))) >= 4.5);
  }
});

// Run against an isolated local product build with Playwright available to Node.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");

async function openPreview(t, viewport) {
  const origin = "http://127.0.0.1:" + Number(process.env.LUMINAFLOW_TEST_PORT || 3000);
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => b.close());
  const p = await b.newPage({ viewport });
  const issues = [],
    external = [];
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => issues.push(e.message));
  await p.route("**/*", (r) => {
    const url = new URL(r.request().url());
    if (url.pathname === "/api/activity") return r.fulfill({ json: {} });
    if (url.origin !== origin || /api\/(agent|generate)/.test(url.pathname)) {
      external.push(url.origin + url.pathname);
      return r.abort();
    }
    return r.continue();
  });
  await p.goto(origin, { waitUntil: "networkidle" });
  const btn = (text) => p.getByRole("button", { name: text, exact: true }).first();
  await btn("一句话创作").click();
  return { p, btn, issues, external };
}

test("from mobile concept selection to a repriced five-format delivery", { timeout: 90000 }, async (t) => {
  const { p, btn, issues, external } = await openPreview(t, { width: 1420, height: 1040 });
  for (const invalid of ["价格改成9:16", "售价调整为25元或35元", "只把价格改成25.999元"]) {
    await p.locator("textarea").first().fill(invalid);
    await p.getByRole("alert").filter({ hasText: "明确的新价格" }).waitFor();
    assert.equal(await btn("另存改价稿").isDisabled(), true);
  }
  const brief =
    "给春山乌龙做三套创意比稿，择优制作一张3:4海报，主标题「一盒装下山间的桂花与乌龙茶香」，售价28元，交付PNG、JPEG、可编辑SVG、PSD 和 A4 PDF 校样";
  await p.locator("input[type=file]").first().setInputFiles("public/images/studio/tea-gift.webp");
  await p.locator("textarea").first().fill(brief);

  await p.locator('img[alt="情绪场景样张"]').waitFor();
  await p.getByRole("button", { name: /B · 情绪场景/ }).click();
  await p.getByLabel("灰度对照").check();
  assert.ok(
    (await p.locator('img[alt="情绪场景样张"]').evaluate((i) => getComputedStyle(i).filter)).includes(
      "grayscale",
    ),
  );
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await btn("放大看样").click();
  const zoom = p.getByRole("dialog", { name: "放大看样" });
  await zoom.waitFor();
  await zoom.getByRole("button", { name: "恢复彩色" }).click();
  await p.keyboard.press("ArrowRight");
  await zoom.getByRole("img", { name: "品牌识别大图" }).waitFor();
  assert.ok(await zoom.evaluate((d) => d.scrollWidth <= d.clientWidth));
  await zoom.getByRole("button", { name: "A · 商品识别" }).click();
  await zoom.getByRole("button", { name: "C · 品牌识别" }).click();
  await zoom.getByRole("button", { name: "采用 C 案" }).click();
  assert.equal(await p.getByRole("button", { name: /C · 品牌识别/ }).getAttribute("aria-pressed"), "true");
  await p.setViewportSize({ width: 1420, height: 1040 });
  await btn("开始预演").click();
  await p.waitForURL(/canvas\//);
  await p.getByText("核对交付清单", { exact: false }).first().waitFor({ timeout: 13000 });
  const review = p.getByRole("dialog", { name: "成品审稿" });
  await review.locator("input[inputmode=decimal]").fill("25");
  await btn("对照版式 · 本地预览").click();
  await review
    .getByRole("button", { name: /价格优先/ })
    .first()
    .waitFor();

  await btn("收起样张 · 本地预览").click();
  await btn("应用修改").click();
  await review.getByText("V02", { exact: true }).first().waitFor({ timeout: 12000 });
  await review.getByRole("button", { name: /核对交付清单/ }).click();
  await btn("下载预演成品 ZIP").waitFor();
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 844 });
    const px = p.getByText("137 ppi", { exact: true }).first();
    await px.waitFor();
    const name = p.getByText(/01-可编辑海报/).first();
    const size = await name.evaluate((n) => [n.clientWidth, n.clientHeight, n.scrollWidth]);
    // The format list used to squeeze this filename to a single character per line.
    assert.ok(size[0] > width / 2 && size[1] < 145 && size[2] === size[0], width + "px " + size);
    assert.ok(await px.evaluate((n) => n.closest("dialog").scrollWidth <= n.closest("dialog").clientWidth));
  }
  await p.setViewportSize({ width: 1420, height: 1040 });
  const proof = p.getByText("商品原图与成稿对照", { exact: true }).first();
  await proof.click();
  await p.locator('img[alt="本版成稿局部"]').first().waitFor();

  await proof.click();
  const pending = p.waitForEvent("download", { timeout: 15000 });
  await btn("下载预演成品 ZIP").click();
  const download = await pending;
  assert.match(download.suggestedFilename(), /¥25_V02/);
  const zip = await require("jszip").loadAsync(fs.readFileSync(await download.path()));
  const all = Object.keys(zip.files);
  assert.equal(all.length, 5);
  const get = (ext) => zip.files[all.find((name) => name.endsWith("." + ext))].async("nodebuffer");
  const pdfData = await get("pdf");
  const pdf = await require("pdf-lib").PDFDocument.load(pdfData);
  assert.equal(pdf.getPageCount(), 1);
  const size = pdf.getPage(0).getSize();
  assert.deepEqual(
    [size.width, size.height].map((n) => Math.round((n * 25.4) / 72)),
    [210, 297],
  );
  const svg = (await get("svg")).toString();
  const txt = Array.from(svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g), (m) => m[1]).join("");
  assert.ok(txt.includes("¥25") && txt.includes("一盒装下山间的桂花与乌龙茶香") && !txt.includes("¥28"));
  const psd = require("ag-psd").readPsd(await get("psd"), {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  });
  const psdtext = psd.children
    .flatMap((c) => (c.text ? [c.text.text] : []))
    .join("")
    .replace(/\s/g, "");
  assert.equal(psdtext, txt);
  assert.equal(psd.width * 4, psd.height * 3);
  for (const [ext, mime] of [
    ["png", "image/png"],
    ["jpg", "image/jpeg"],
    ["svg", "image/svg+xml"],
  ]) {
    const size = await p.evaluate(
      async (url) => {
        let im = new Image();
        im.src = url;
        await im.decode();
        return [im.naturalWidth, im.naturalHeight];
      },
      "data:" + mime + ";base64," + (await get(ext)).toString("base64"),
    );
    assert.deepEqual(size, [psd.width, psd.height]);
  }
  assert.deepEqual(issues, []);
  assert.deepEqual(external, []);
});

test("mobile visual ideas respect exclusions, switch, undo and produce an editable poster", { timeout: 60000 }, async t => {
  const { p: page, btn: button, issues, external } = await openPreview(t, { width: 320, height: 850 });
  const brief = page.getByLabel("创作需求", { exact: true });
  const original = "给音箱做一张海报，主标题「听见浪花」，突出低音，不用线条";
  await brief.fill(original);
  const picker = page.getByRole("region", { name: "视觉创意手法" });
  await picker.getByRole("button", { name: /自动匹配 · 感官可视化/ }).click();
  assert.ok(await button("动态线条").isDisabled());
  assert.ok(await picker.evaluate(e => e.scrollWidth <= e.clientWidth));
  await button("大小对比").click();
  await button("破版出框").click();
  assert.match(await brief.inputValue(), /破版出框/);
  assert.doesNotMatch(await brief.inputValue(), /大小对比/);
  await button("撤销指定").click();
  assert.equal(await brief.inputValue(), original);
  await picker.getByText(/水面.*波纹/).waitFor();
  await button("开始预演").click();
  const review = page.getByRole("dialog", { name: "成品审稿" });
  await review.getByRole("button", { name: /核对交付清单/ }).first().waitFor();
  assert.equal(await review.getByLabel("海报标题").inputValue(), "听见浪花");
  assert.ok(await review.getByRole("img", { name: "可编辑海报", exact: true }).evaluate(async img => {
    await img.decode();
    return img.naturalHeight > img.naturalWidth;
  }));
  assert.deepEqual(issues, []);
  assert.deepEqual(external, []);
});

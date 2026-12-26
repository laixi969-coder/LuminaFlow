const { test } = require("node:test");
const assert = require("node:assert/strict");
const { inflateSync } = require("node:zlib");
const { PDFDocument, PDFName } = require("pdf-lib");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { printLayout, artworkPdf } = load("@/lib/artwork/print");
const { exportArtwork } = load("@/lib/artwork/export");
const mm = (pt) => Math.round((pt / 72) * 25.4 * 1000) / 1000;

function page(width, height, name, png) {
  return { name, width, height, png: new Blob([Buffer.from(png, "base64")]), sourceScale: 1 };
}
const vertical = page(
  2,
  3,
  "竖图",
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWP4z8DwnwGMERQARNAF+661WskAAAAASUVORK5CYII=",
);
const horizontal = page(
  3,
  2,
  "横图",
  "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgYPgPQzAWADXeBftgadRfAAAAAElFTkSuQmCC",
);

test("actual PDF preserves page order, unmodified RGB pixels and a different orientation per sheet", async () => {
  const proof = await artworkPdf([horizontal, vertical], { paper: "A4", margin: 5 });
  assert.equal(proof.type, "application/pdf");
  const doc = await PDFDocument.load(await proof.arrayBuffer());
  const pages = doc.getPages();
  assert.deepEqual(
    pages.map((p) => [mm(p.getWidth()), mm(p.getHeight())]),
    [
      [297, 210],
      [210, 297],
    ],
  );
  for (const [i, p] of pages.entries()) {
    const images = p.node.Resources().lookup(PDFName.of("XObject"));
    assert.equal(images.keys().length, 1);
    const image = images.lookup(images.keys()[0]);
    assert.equal(image.dict.lookup(PDFName.of("Width")).asNumber(), [3, 2][i]);
    assert.equal(image.dict.lookup(PDFName.of("Height")).asNumber(), [2, 3][i]);
    assert.deepEqual(
      Array.from(inflateSync(image.contents)),
      Array(6)
        .fill(i ? [255, 0, 0] : [0, 0, 255])
        .flat(),
    );
  }
});

test("proof dimensions include minimum margins, preserve aspect ratio and flag enlarged source pixels", () => {
  const sheet = printLayout({ width: 2000, height: 2000, sourceScale: 2 }, { paper: "A4", margin: 5 });
  assert.equal(sheet.imageW, 200);
  assert.equal(sheet.imageH, 200);
  assert.equal(sheet.x, 5);
  assert.equal(sheet.y, 48.5);
  assert.equal(Math.round(sheet.ppi), 254);
  assert.equal(Math.round(sheet.sourcePpi), 127);
  const native = printLayout({ width: 3000, height: 1500, sourceScale: 1 }, { paper: "native", margin: 5 });
  assert.deepEqual([native.w, native.h, native.x, native.y, native.ppi], [254, 127, 0, 0, 300]);
  const landscape = printLayout(horizontal, { paper: "A3", margin: 15 });
  assert.deepEqual([landscape.w, landscape.h, landscape.x, landscape.imageW], [420, 297, 15, 390]);
});

test("empty, changed, unsupported or silently partial exports cannot count as a completed file", async () => {
  const settings = { paper: "A4", margin: 5 };
  await assert.rejects(artworkPdf([], settings), /至少/);
  await assert.rejects(artworkPdf([{ ...vertical, width: 3 }], settings), /不符/);
  assert.throws(() => printLayout(vertical, { paper: "A4", margin: 105 }), /超过/);
  await assert.rejects(exportArtwork("unknown", "文件", [{}]), /不支持/);
  for (const format of ["svg", "png", "jpeg"])
    await assert.rejects(exportArtwork(format, "两页", [{}, {}]), /单页/);
});

test("preflight accounts for rotation, removed transparent edges and zoom before estimating print detail", () => {
  const { basePlacement } = load("@/lib/artwork/layout");
  const image = { naturalWidth: 1200, naturalHeight: 600 };
  const frame = { width: 1, height: 1, crop: { x: 0.25, y: 0, width: 0.5, height: 1 } };
  const settings = { paper: "native", margin: 0 };
  const sheet = (layout) => {
    const { scale } = basePlacement(image, layout, 600, 1200);
    return printLayout({ width: 600, height: 1200, sourceScale: scale }, settings);
  };
  assert.equal(sheet({ turns: 1, zoom: 1 }).sourcePpi, 300);
  assert.equal(sheet({ turns: 0, zoom: 1 }).sourcePpi, 150);
  assert.equal(sheet({ turns: 1, zoom: 2, frame }).sourcePpi, 150);
});

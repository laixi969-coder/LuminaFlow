const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename);
const { newArtwork, sourceStamp } = load("../src/lib/artwork/layout");
const { appendVersion, previewVersion, versionLayout } = load("../src/lib/artwork/productVersions");

test("changing cleanser never carries hidden sizes across or previews the wrong catalog size", async () => {
  const template = { ...newArtwork(), layers: [
    { id: "title", kind: "text", role:"title", text: "晨露洁面乳" },
    { id: "old", kind: "text", hidden:true, text: "0.12L" },
    { id: "size", kind: "text", role:"subtitle", text: "120 毫升" },
    { id: "price", kind: "text", role:"price", text: "¥59" },
  ]};
  const fields={size:"150 mL",price:"79"};
  const changed=versionLayout(template,"title","新款","3:4",fields);
  assert.deepEqual(changed.layers.map(l=>l.text),["新款","150 mL","¥79"]);
  await assert.rejects(previewVersion(template,"title","3:4","FACE-150","新款","/current.webp",{...fields,size:"120mL"},"规格 150 毫升"), /120mL.*150mL/);
});

test("three SKU variants preserve their own editable source, page ratio, colors and layer positions", async () => {
  const template = { ...newArtwork(), layers: [
    { id: "title", kind: "text", x: .2, y: .3, color: "#ff2255", text: "初稿" },
    { id: "subtitle", kind: "text", x: .2, y: .5, text: "统一副标题" },
  ] };
  const initial = structuredClone(template);
  let project = { nodes: [], edges: [] };
  for (const sku of ["coffee", "tea", "water"]) {
    const layout = versionLayout(template, "title", sku, "400:300");
    project = appendVersion(project, { sku, source: "/" + sku, title: sku, preview: "/" + sku + ".webp", layout });
  }
  assert.deepEqual(template, initial);
  assert.equal(project.edges.length, 3);
  for (const e of project.edges) {
    const source = project.nodes.find(n => n.id === e.source);
    const output = project.nodes.find(n => n.id === e.target);
    const { artwork } = output.data;
    assert.equal(artwork.sourceId, source.id);
    assert.equal(artwork.sourceStamp, sourceStamp(source.data.outputUrl));
    assert.equal(artwork.layout.ratio, "400:300");
    assert.deepEqual(artwork.layout.layers[0], { ...initial.layers[0], text: source.data.outputUrl.slice(1) });
    assert.deepEqual(artwork.layout.layers[1], initial.layers[1]);
  }
  await assert.rejects(previewVersion(template, "title", "1:1", "water", "Water", ""), /缺少主体图/);
  assert.throws(() => versionLayout(template, "missing", "new", "1:1"), /标题/);
});

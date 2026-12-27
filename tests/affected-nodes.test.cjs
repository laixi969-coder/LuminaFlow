const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("jiti").createJiti(__filename);
const { affectedPlan, mediaInputStamp } = load("../src/lib/affectedNodes");

const api = { imageProtocol: "fal", imageModel: "image", videoProtocol: "kling", videoModel: "video" };
function fixture() {
  const nodes = [], edges = [];
  for (const name of ["A", "B"]) {
    let parent;
    for (const kind of ["image", "video"]) {
      const id = name + kind;
      const node = { id, data: { label: id, nodeType: kind, status: "done", prompt: id, outputUrl: "/" + id } };
      node.data.inputStamp = mediaInputStamp(node, parent ? [parent] : [], api, "red");
      if (parent) edges.push({ source: parent.id, target: id });
      nodes.push(node);
      parent = node;
    }
  }
  return { nodes, edges };
}

test("changed keyframe only schedules its own branch, in dependency order, without mutating the graph", () => {
  const p = fixture();
  assert.deepEqual(affectedPlan(p, api, "red", []), []);
  p.nodes[0].data.prompt = "new lighting";
  const before = structuredClone(p);
  const plan = affectedPlan(p, api, "red", []);
  assert.deepEqual(plan.map(s => [s.id, s.credits]), [["Aimage", 11], ["Avideo", 28]]);
  assert.deepEqual(p, before);
  p.nodes[0].data.inputStamp = plan[0].stamp;
  p.nodes[0].data.outputUrl = "/changed";
  assert.deepEqual(affectedPlan(p, api, "red", []).map(s => s.id), ["Avideo"]);
});

test("affected run blocks cycles, missing baselines and outstanding polls after a timeout", () => {
  const p = fixture();
  p.edges.push({ source: "Avideo", target: "Aimage" });
  assert.throws(() => affectedPlan(p, api, "red", []), /循环.*Aimage/);
  p.edges.pop();
  p.nodes[0].data.status = "error";
  p.nodes[0].data.generationTaskId = "pending";
  assert.throws(() => affectedPlan(p, api, "red", [{id: "pending", status: "running"}]), /Aimage.*查询/);
  delete p.nodes[0].data.inputStamp;
  assert.throws(() => affectedPlan(p, api, "red", []), /Aimage.*上次输入/);
});

test("a fresh assembly inherits its first clip ratio once and follows connection order", () => {
  const clips = ["9:16", "16:9"].map((aspectRatio, i) => ({
    id: "v" + i,
    data: { nodeType: "upload", aspectRatio, status: "done", outputUrl: "/clip" + i, outputMediaType: "video" },
  }));
  const cut = { id: "cut", data: { nodeType: "video-compose", status: "idle" } };
  const p = { nodes: [...clips, cut], edges: clips.map(n => ({ source: n.id, target: "cut" })) };
  const [{ stamp }] = affectedPlan(p, api, "", []);
  Object.assign(cut.data, { status: "done", outputUrl: "/assembled", aspectRatio: "9:16", inputStamp: stamp });
  assert.deepEqual(affectedPlan(p, api, "", []), []);
  p.edges.reverse();
  assert.deepEqual(affectedPlan(p, api, "", []).map(s => s.id), ["cut"]);
});

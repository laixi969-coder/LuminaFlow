const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const path = require("node:path");
const load = require("jiti").createJiti(__filename, { alias: { "@": path.resolve(__dirname, "../src") } });
const { planFilm, filmRatio } = load("@/lib/director/brief");
const { makePlan, verifyPlan } = load("@/lib/director/plan");
const { routeSkills } = load("@/lib/director/routing");
const { shots, subtitles, requireCutAudio } = load("@/lib/director/film");
const { timelineInputs, composeTimeline } = load("@/lib/remake/timeline");
const { inspectEdit } = load("@/app/api/remake/assemble/continuity");
const make = (request) =>
  makePlan({ request, mode: "live", strategy: "auto", selection: routeSkills(request) });

test("single takes honor landscape in the planned video, keyframe and prompt", () => {
  for (const request of ["做一条5秒横屏广告短片", "做一条5秒横屏16:9广告短片"]) {
    const p = make(request);
    verifyPlan(p);
    for (const n of p.nodes.filter((n) => ["video", "image"].includes(n.data.nodeType)))
      assert.equal(n.data.aspectRatio, "16:9");
    assert.doesNotMatch(p.nodes.find((n) => n.data.nodeType === "video").data.prompt, /竖屏/);
  }
  assert.equal(filmRatio("交付一张1:1主图和一条横版广告片"), "16:9");
  assert.throws(() => planFilm("15秒横版广告片，1080×1920"), /冲突/);
  assert.throws(() => planFilm("做15秒广告片，2160p"), /1080p/);
});

test("the exact edit list wins over a model suggestion and a small budget", () => {
  const request = "给春山乌龙拍一条15秒竖屏广告，3个镜头，分别3秒、4秒、8秒，配字幕，1080p";
  const p = make(request);
  const d = verifyPlan(p);
  assert.deepEqual(d.cut.seconds, [3, 4, 8]);
  assert.deepEqual([d.cut.width, d.cut.height], [1080, 1920]);
  assert.deepEqual(
    p.nodes.filter((n) => n.data.nodeType === "video").map((n) => n.data.duration),
    ["3s", "4s", "8s"],
  );
  assert.deepEqual(planFilm("做15秒广告，3镜分别3/4/8秒", 5, 1).cut.seconds, [3, 4, 8]);
  assert.deepEqual(planFilm("拍广告3个镜头，开头3秒，产品展示7秒，最后5秒").cut.seconds, [3, 7, 5]);
  assert.deepEqual(planFilm("拍一条视频，镜头 1：3 秒，镜头 2：4 秒，镜头 3：8 秒").cut.seconds, [3, 4, 8]);
  assert.deepEqual(planFilm("拍一条15秒广告，开头3秒突出产品").cut.seconds, [5, 5, 5]);
  assert.throws(() => planFilm("15秒广告，3个镜头，分别3秒、4秒、9秒"), /总时长/);
  assert.throws(() => planFilm("广告，3个镜头，分别3秒、12秒、9秒"), /每镜/);
});

test("silent headphone shots keep the product name, captions and motion separate", () => {
  const { productionName } = load("@/lib/director/delivery");
  const { mediaPrompt } = load("@/lib/director/run");
  const { previewShots, scriptText } = load("@/lib/director/film");
  const p = make(
    "给轻羽耳机拍一条15秒9:16竖屏广告，3个镜头，分别3秒、4秒、8秒，带字幕，静音，720p，保留片段",
  );
  const d = p.director;
  assert.equal(d.title, "轻羽耳机");
  assert.equal(productionName(d), "轻羽耳机 · 15 秒广告 · 3 镜");
  const lines = previewShots(d.cut, d.title, "/images/studio/cyber-audio.webp");
  assert.ok(lines.every((l) => l.caption && !l.voice));
  assert.doesNotMatch(scriptText(lines, d.cut), /示例口播|旁白/);
  const script = d.steps.find((s) => s.purpose === "script");
  p.nodes.find((n) => n.id === script.id).data.content = JSON.stringify(lines);
  const second = d.steps.find((s) => s.shot === 1 && s.action === "video");
  const prompt = mediaPrompt(
    p,
    second,
    second.inputs.map((id) => p.nodes.find((n) => n.id === id)),
    d.request,
  );
  assert.ok(prompt.includes(lines[1].visual));
  assert.match(prompt, /4 秒/);
  assert.doesNotMatch(prompt, /15秒|8秒|整机悬于|贴近耳边/);
  assert.equal(timelineInputs(p, d.steps.find((s) => s.action === "assemble").id).sourceGain, 0);
});

test("captions and narration can differ; SRT follows exact cut boundaries", () => {
  const cut = planFilm("拍15秒广告，3镜分别3/4/8秒，配旁白和字幕").cut;
  const lines = shots(
    JSON.stringify(
      ["春山乌龙", "¥28", "点这里"].map((caption, i) => ({ visual: "倒茶", voice: "口播" + i, caption })),
    ),
    cut,
  );
  const srt = subtitles(lines, cut);
  assert.match(srt, /00:00:03,000 --> 00:00:07,000\n¥28/);
  assert.match(srt, /00:00:07,000 --> 00:00:15,000\n点这里/);
  assert.doesNotMatch(srt, /口播/);
  const p = make("拍一条15秒广告，配旁白和字幕");
  assert.throws(() => requireCutAudio(p), /上传并启用旁白/);
});

const movie = (id, status = "done") => ({
  id,
  data: {
    nodeType: "video",
    status,
    duration: "5s",
    outputUrl: "https://example.invalid/" + id,
    outputMediaType: "video",
  },
});
const editor = () => ({
  nodes: [
    movie("a"),
    movie("b"),
    {
      id: "cut",
      data: {
        nodeType: "video-compose",
        timeline: {
          clips: [
            { id: "b", start: 2, seconds: 3 },
            { id: "a", start: 0, seconds: 5 },
          ],
        },
      },
    },
  ],
  edges: [
    { source: "a", target: "cut" },
    { source: "b", target: "cut" },
  ],
});

test("manual edit preserves clip order and trim, and never submits a generation request", async (t) => {
  const p = editor();
  assert.deepEqual(
    timelineInputs(p, "cut").clips.map((c) => c.id),
    ["b", "a"],
  );
  p.nodes[1].data.status = "idle";
  await assert.rejects(composeTimeline(p, "cut"), /镜头 1/);
  p.nodes[1].data.status = "done";
  const calls = [];
  t.mock.method(global, "fetch", async (url, { body }) => {
    calls.push(url);
    assert.deepEqual(body.getAll("input"), ["https://example.invalid/b", "https://example.invalid/a"]);
    assert.deepEqual(body.getAll("start"), ["2", "0"]);
    assert.deepEqual(body.getAll("seconds"), ["3", "5"]);
    return Response.json({ code: "SHORT_CLIP", shot: 1, error: "镜头 1 太短" }, { status: 422 });
  });
  await assert.rejects(composeTimeline(p, "cut"), /镜头 1 太短/);
  assert.deepEqual(calls, ["/api/remake/assemble"]);
});

test("an audio node contributes separate local files with independent trims and gains", async (t) => {
  const p = editor();
  const track = {
    name: "voice.wav",
    url: "data:audio/wav;base64,UklGRg==",
    gain: 0.8,
    trim: 1.5,
    offset: 0.25,
  };
  p.nodes.push({
    id: "audio",
    data: {
      nodeType: "audio",
      timeline: {
        tracks: {
          voice: track,
          ambience: { ...track, gain: 0.4, offset: 0 },
          music: { ...track, gain: 0.15, trim: 0 },
        },
      },
    },
  });
  p.edges.push({ source: "audio", target: "cut" });
  const form = [];
  const get = global.fetch;
  // File contents here are a marker only. Exercise upload transport without playing or synthesizing audio.
  t.mock.method(global, "fetch", (url, init) => {
    if (url.startsWith("data:")) return get(url);
    assert.equal(url, "/api/remake/assemble");
    form.push(init.body);
    return new Response(new Blob(["mp4"], { type: "video/mp4" }));
  });
  class Reader {
    readAsDataURL() {
      this.result = "data:video/mp4;base64,bXA0";
      this.onload();
    }
  }
  const old = global.FileReader;
  global.FileReader = Reader;
  try {
    const output = await composeTimeline(p, "cut");
    assert.equal(output.duration, "8s");
    assert.equal(output.outputMediaType, "video");
  } finally {
    if (old) global.FileReader = old;
    else delete global.FileReader;
  }
  assert.equal(form.length, 1);
  for (const role of ["voice", "ambience", "music"]) assert.equal(form[0].get(role + "File").size, 4);
  assert.equal(form[0].get("voiceTrim"), "1.5");
  assert.equal(form[0].get("voiceOffset"), "0.25");
  assert.equal(form[0].get("ambienceGain"), "0.4");
  assert.equal(form[0].get("musicGain"), "0.15");
});

test("slow product pushes are distinct from a frozen tail within the same shot", () => {
  const stride = 32 * 18;
  const pixels = new Uint8Array(stride * 8 * 24).fill(60);
  // Only one eighth of the pixels change by one level on each frame.
  for (let i = 0; i < pixels.length; i++) pixels[i] += Math.floor((Math.floor(i / stride) + (i % 8)) / 8);
  assert.deepEqual(inspectEdit(pixels, [8]), []);
  const last = pixels.slice(-36 * stride, -35 * stride);
  for (let i = 1; i <= 36; i++) pixels.set(last, pixels.length - i * stride);
  assert.match(inspectEdit(pixels, [8]).join(" "), /镜头 1 疑似定格/);
});

test("review pauses on black frames, long freeze and isolated flashes even across a cut", () => {
  const pixels = new Uint8Array(32 * 18 * 24 * 3).fill(64);
  pixels.fill(245, 23 * 576, 24 * 576);
  pixels.fill(0, 24 * 576, 30 * 576);
  assert.match(inspectEdit(pixels, [1, 2]).join(" "), /黑场/);
  pixels.fill(64, 24 * 576);
  const result = inspectEdit(pixels, [1, 2]).join(" ");
  assert.match(result, /镜头 2 疑似定格/);
  assert.match(result, /镜头 1 疑似单帧闪烁/);
  assert.throws(() => inspectEdit(pixels, [1, 1]), /帧数/);
});

test("FFmpeg rejects a short template clip without a flag, respects trims and exports exact silence and size", async (t) => {
  if (["ffprobe", "ffmpeg"].some((bin) => spawnSync(bin, ["-version"]).status !== 0))
    return t.skip("FFmpeg and ffprobe required");
  const { POST } = load("@/app/api/remake/assemble/route");
  const video = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=240x426:duration=2:rate=24",
    "-an",
    "-c:v",
    "libx264",
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov",
    "pipe:1",
  ]);
  const form = new FormData();
  form.set("kind", "clips");
  form.set("ratio", "9:16");
  form.set("height", "1920");
  form.set("width", "1080");
  form.set("input", new Blob([video], { type: "video/mp4" }), "clip.mp4");
  form.set("seconds", "5");
  const origin = "http://localhost:3000";
  const post = () =>
    POST(new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body: form }));
  const reject = await post();
  assert.equal(reject.status, 422);
  assert.equal((await reject.json()).code, "SHORT_CLIP");
  form.set("seconds", "1");
  form.set("start", "1.25");
  assert.equal((await (await post()).json()).code, "SHORT_CLIP");
  form.set("start", "1");
  const response = await post();
  if (!response.ok) assert.fail(await response.text());
  const streams = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_streams", "-of", "json", "pipe:0"], {
      input: Buffer.from(await response.arrayBuffer()),
    }),
  ).streams;
  assert.equal(streams.length, 1);
  assert.deepEqual([streams[0].width, streams[0].height, streams[0].nb_frames], [1080, 1920, "24"]);
});

test("a local nonmusical audio file passes through the real assembler without playback", async (t) => {
  const { existsSync, readFileSync } = require("node:fs");
  const fixture = "/System/Library/Sounds/Pop.aiff";
  if (!existsSync(fixture) || ["ffmpeg", "ffprobe"].some((bin) => spawnSync(bin, ["-version"]).status !== 0))
    return t.skip("Requires the macOS system click fixture and FFmpeg");
  const { POST } = load("@/app/api/remake/assemble/route");
  const video = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=240x240:duration=1:rate=24",
    "-an",
    "-c:v",
    "libx264",
    "-f",
    "mp4",
    "-movflags",
    "frag_keyframe+empty_moov",
    "pipe:1",
  ]);
  const form = new FormData();
  form.set("kind", "clips");
  form.set("ratio", "1:1");
  form.set("height", "240");
  form.set("width", "240");
  form.set("input", new Blob([video], { type: "video/mp4" }), "clip.mp4");
  form.set("seconds", "1");
  form.set("ambienceFile", new Blob([readFileSync(fixture)], { type: "audio/aiff" }), "ambient.aiff");
  form.set("ambienceOffset", "0.1");
  form.set("ambienceGain", "0.5");
  const origin = "http://localhost:3000";
  const post = () =>
    POST(new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body: form }));
  const result = await post();
  if (!result.ok) assert.fail(await result.text());
  const streams = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_streams", "-of", "json", "pipe:0"], {
      input: Buffer.from(await result.arrayBuffer()),
    }),
  ).streams;
  assert.deepEqual(
    streams.map((s) => s.codec_type),
    ["video", "audio"],
  );
  form.set("ambienceTrim", "20");
  const rejected = await post();
  assert.equal(rejected.status, 422);
  assert.match((await rejected.json()).error, /环境声/);
});

test("the free canvas timeline sends explicit delivery dimensions for portrait, landscape and square edits", async (t) => {
  const p = editor();
  const { data } = p.nodes[2];
  const forms = [];
  t.mock.method(global, "fetch", async (_, { body }) => {
    forms.push([body.get("width"), body.get("height")]);
    return Response.json({ error: "验收到此" }, { status: 422 });
  });
  for (const [ratio, fullHD] of [
    ["9:16", true],
    ["16:9", true],
    ["1:1", true],
    ["3:4", true],
    ["1:1", false],
  ]) {
    data.aspectRatio = ratio;
    data.timeline.fullHD = fullHD;
    await assert.rejects(composeTimeline(p, "cut"), /验收到此/);
  }
  assert.deepEqual(forms, [
    ["1080", "1920"],
    ["1920", "1080"],
    ["1080", "1080"],
    ["1080", "1440"],
    ["900", "900"],
  ]);
});

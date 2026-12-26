const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const load = require("jiti").createJiti(__filename, {
  alias: { "@": require("node:path").resolve(__dirname, "../src") },
});
const { captionOverlay } = load("@/lib/remake/captions");
const { POST } = load("@/app/api/remake/assemble/route");

test("caption line breaks use rendered width and preserve complete prices and model numbers", async (t) => {
  const drawn = [];
  const context = {
    measureText: (s) => ({ width: [...s].reduce((sum, c) => sum + (c.charCodeAt(0) <= 127 ? 28 : 54), 0) }),
    strokeText() {},
    fillText: (s) => drawn.push(s),
  };
  const old = global.document;
  global.document = {
    createElement: () => ({ getContext: () => context, toBlob: (cb) => cb(new Blob()) }),
  };
  t.after(() => {
    if (old) global.document = old;
    else delete global.document;
  });
  const short = "Studio AX-3100Pro Wireless";
  await captionOverlay(short);
  assert.deepEqual(drawn, [short]);
  drawn.length = 0;
  const caption = "轻盈降噪耳机全新款AX-3100Pro今日上新仅售¥1899.90元";
  await captionOverlay(caption);
  assert.equal(drawn.length, 2);
  assert.equal(drawn.join(""), caption);
  for (const token of ["AX-3100Pro", "¥1899.90元"]) assert.ok(drawn.some((row) => row.includes(token)));
});

const skip = ["ffmpeg", "ffprobe"].some((bin) => spawnSync(bin, ["-version"]).status !== 0)
  ? "Requires FFmpeg and ffprobe"
  : false;
function fixture(source, image = false) {
  const output = image
    ? ["-frames:v", "1", "-c:v", "png", "-f", "image2pipe"]
    : ["-c:v", "libx264", "-f", "mp4", "-movflags", "frag_keyframe+empty_moov"];
  const data = execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", source, ...output, "pipe:1"]);
  return new Blob([data], { type: image ? "image/png" : "video/mp4" });
}
function assemble(clips, caption, confirmed) {
  const body = new FormData();
  body.set("kind", "clips");
  body.set("ratio", "1:1");
  body.set("width", "240");
  body.set("height", "240");
  if (confirmed) body.set("confirmVisual", "yes");
  for (const clip of clips) {
    body.append("input", clip, "clip.mp4");
    body.append("seconds", "1");
    if (caption) body.append("caption", caption, "caption.png");
  }
  const origin = "http://localhost:3000";
  return POST(new Request(origin + "/api/remake/assemble", { method: "POST", headers: { origin }, body }));
}

test("square exports respect non-square pixels, preserve both edges and extend the shot into the margins", { skip }, async () => {
  // A 120×240 box with 2:1 sample pixels should appear square.
  const clip = fixture("color=white:s=240x240:r=24:d=1,drawbox=x=60:y=0:w=120:h=240:color=blue:t=fill,setsar=2");
  const response = await assemble([clip]);
  if (!response.ok) assert.fail(await response.text());
  const pixels = execFileSync("ffmpeg", [
    "-v", "error", "-i", "pipe:0", "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1",
  ], { input: Buffer.from(await response.arrayBuffer()) });
  const at = (x, y) => pixels[y * 240 + x];
  const axis = Array.from({ length: 240 }, (_, i) => i);
  const width = axis.filter((x) => at(x, 120) < 50).length;
  const height = axis.filter((y) => at(10, y) > 235).length;
  assert.ok(Math.abs(width - 120) <= 2 && Math.abs(height - width) <= 2);
  assert.ok(at(230, 120) > 235);
  assert.ok(at(10, 10) > 100 && at(10, 10) < 235 && at(10, 10) > at(120, 10));
});

test("a bright caption cannot conceal a black second shot, but an intentional blackout is confirmable", { skip }, async () => {
  const clips = [fixture("testsrc2=s=320x180:r=30:d=1"), fixture("color=black:s=240x240:r=24:d=1")];
  const caption = fixture("color=white:s=1080x220", true);
  const rejected = await assemble(clips, caption);
  assert.equal(rejected.status, 422);
  assert.match((await rejected.json()).error, /镜头 2 疑似黑场/);
  const accepted = await assemble(clips, caption, true);
  if (!accepted.ok) assert.fail(await accepted.text());
  const result = execFileSync("ffprobe", [
    "-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "json", "pipe:0",
  ], { input: Buffer.from(await accepted.arrayBuffer()) });
  assert.equal(JSON.parse(result).streams[0].nb_read_frames, "48");
});

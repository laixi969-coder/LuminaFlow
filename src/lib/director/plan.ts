import { sourceStamp } from "@/lib/artwork/layout";
import type { BrandKit, CanvasProject, StudioNode, StudioEdge } from "@/types/studio";
import { getWorkflow } from "@/lib/skills/workflow";
import type { InputImage } from "@/lib/skills/references";
import { production, readSelection, skills, isReviewOnly } from "./routing";

export type DirectorStep = {
  id: string;
  skill: string;
  action: "write" | "image" | "video" | "layout" | "check";
  inputs: string[];
  instruction: string;
  deliver: boolean;
};
export type DirectorPlan = {
  request: string;
  mode: "preview" | "live";
  strategy: "auto" | "confirm" | "step";
  brief: string;
  steps: DirectorStep[];
  budget: number;
  spent: number;
  title: string;
  price: string;
  priceFirst?: boolean;
  retries: Record<string, number>;
  checkpoint?: string;
};
export const mediaCost = (action: DirectorStep["action"]) =>
  action === "video" ? 28 : action === "image" ? 11 : 0;
export const cost = (steps: DirectorStep[]) => steps.reduce((n, s) => n + mediaCost(s.action), 0);
export const initialTitle = (request: string) =>
  (
    request.match(/[「“《]([^」”》]{1,38})[」”》]/)?.[1] ||
    request.match(/(?:为|给)(?:一款)?(.{2,24}?)(?:做|制作|设计|拍摄|出一|规划|打造)/)?.[1] ||
    request
      .split(/[，。；,]/)[0]
      .replace(/^(请|帮我|设计|制作|做|一张|一款|一套|一个)+/g, "")
      .slice(0, 18) ||
    "新品上市"
  )
    .replace(/(?:售价|定价)?[¥￥]?\s*\d+(?:\.\d+)?\s*元(?:的)?/g, "")
    .trim();
export const extractPrice = (text: string) =>
  text.match(/(?:[¥￥]|(?:售价|定价|价格|价签)\s*[:：为]?\s*)(\d+(?:\.\d+)?)/)?.[1] ??
  text.match(/(\d+(?:\.\d+)?)\s*元/)?.[1] ??
  "";

type Inputs = {
  request: string;
  selection: string[];
  references?: InputImage[];
  brand?: BrandKit | null;
  preference?: string;
  product?: string;
  memory?: string;
  mode: DirectorPlan["mode"];
  strategy: DirectorPlan["strategy"];
};
export function makePlan({
  request,
  selection,
  references = [],
  brand,
  preference,
  product,
  memory,
  mode,
  strategy,
}: Inputs) {
  if (!request.trim() || request.length > 2000) throw Error("请填写 1 至 2000 字的项目需求");
  const ids = readSelection(selection, request);
  if (references.length > 4) throw Error("最多支持 4 张参考图");
  if (
    (isReviewOnly(request) ||
      ids.some((id) => ["brand-check", "sku-check", "critique-composition"].includes(id))) &&
    !references.length
  )
    throw Error("请先添加待审图片，再创建评审计划");
  const nodes: StudioNode[] = [],
    edges: StudioEdge[] = [],
    steps: DirectorStep[] = [];
  const depth = new Map<string, number>(),
    rows = new Map<number, number>();
  function add(data: StudioNode["data"], inputs: string[] = []) {
    const id = crypto.randomUUID(),
      col = inputs.length ? 1 + Math.max(...inputs.map((i) => depth.get(i)!)) : 0,
      row = rows.get(col) || 0;
    depth.set(id, col);
    rows.set(col, row + 1);
    nodes.push({ id, type: "studioNode", position: { x: 50 + col * 390, y: 60 + row * 490 }, data });
    for (const source of inputs) edges.push({ id: source + "-" + id, source, target: id, animated: true });
    return id;
  }
  const brief = add({
    nodeType: "text",
    status: "done",
    label: "项目简报",
    content: [
      request,
      product,
      brand &&
        [
          "品牌",
          brand.name,
          brand.primaryColor,
          brand.secondaryColor,
          brand.fontFamily,
          brand.toneOfVoice,
          brand.forbiddenRules && "禁忌 " + brand.forbiddenRules,
          ...(brand.rules ?? []).map((r) => r.text),
        ]
          .filter(Boolean)
          .join(" · "),
      preference && "创作偏好 " + preference,
      memory && "沿用方向 " + memory.slice(0, 1000),
    ]
      .filter(Boolean)
      .join("\n"),
  });
  const refs = references.map((r) =>
    add({
      nodeType: "upload",
      label: r.name,
      referenceRole: r.role ?? "商品外观",
      status: "done",
      outputMediaType: "image",
      outputUrl: r.url,
    }),
  );
  const duration = request.match(/(\d{1,3})\s*(?:秒|s\b)/i)?.[1] || "5";
  function step(
    skill: string,
    action: DirectorStep["action"],
    label: string,
    instruction: string,
    parents: string[],
    deliver = false,
    aspectRatio?: string,
  ) {
    const inputs = [...new Set(parents)];
    const media = action === "video" || action === "image";
    const id = add(
      {
        label,
        nodeType: media ? action : action === "layout" ? "image-editor" : "text",
        status: "idle",
        ...(media
          ? { prompt: instruction, aspectRatio, duration: action === "video" ? duration + "s" : undefined }
          : { content: instruction }),
      },
      inputs,
    );
    steps.push({ id, skill, action, inputs, instruction, deliver });
    return id;
  }
  const creative = ids.some((i) =>
    getWorkflow(skills.get(i)!).deliverables.some((d) => ["image", "video"].includes(d.nodeType)),
  );
  let direction = brief,
    visual = brief;
  if (creative) {
    direction = step(
      "aesthetic-direction",
      "write",
      "创意方向",
      "确定统一的创意概念、主体、构图、光色和禁忌，控制在 200 字内。",
      [brief, ...refs],
    );
    visual = step(
      "visual-prompt-studio",
      "write",
      "视觉提示词",
      "将已确定方向改写为一段各渠道共用的画面指令，保留商品和品牌约束。",
      [direction, ...refs],
    );
  }
  const ratio = request.match(/(?:^|\D)(1:1|3:4|4:3|9:16|16:9)(?!\d)/)?.[1];
  for (const id of ids) {
    const skill = skills.get(id)!,
      flow = getWorkflow(skill);
    let frame = "",
      script = "";
    const [poster, shop, note, film] = production;
    const posterLayers = id === poster && !/无字|纯图|不加字/.test(request);
    for (const output of flow.deliverables) {
      const { name, instruction, nodeType } = output;
      if (
        id === shop &&
        /主图/.test(request) &&
        !/套图|组图|场景图|详情页/.test(request) &&
        name !== "店铺首图"
      )
        continue;
      if (nodeType === "text" || nodeType === "script") {
        if (id === poster) continue;
        const copy = id === note;
        const textOnly = /只(?:写|做|要)(?:脚本|文字|文案|分镜)/.test(request);
        const title = copy ? "小红书发布文案" : textOnly ? "文字成稿" : name;
        const task = copy
          ? "直接写可发布的标题、正文、话题标签。避免编造使用经历。"
          : textOnly
            ? "按原始需求直接交付文字稿，不调用媒体。"
            : instruction;
        const inputs = creative
          ? [direction, ...(script ? [script] : []), ...(frame ? [frame] : refs)]
          : [brief, ...refs];
        const t = step(id, "write", title, task, inputs, true);
        if (!frame) script = t;
        continue;
      }
      if (nodeType === "image") {
        const prompt = posterLayers
          ? "只生成无字底图，上方 20% 留空，商品与标识不得进入该区域，标题、金额和其他文案由后续步骤叠加。"
          : [instruction, flow.steps[0], flow.checks.join("。")].filter(Boolean).join("。");
        const sources = output.usePreviousImage && frame ? [frame] : refs;
        frame = step(
          id,
          "image",
          posterLayers ? "海报底图" : name,
          prompt,
          [visual, ...sources, ...(script ? [script] : [])],
          !posterLayers,
          (ids.length === 1 && ratio) || output.aspectRatio || "3:4",
        );
        let target = frame;
        if (posterLayers) {
          const type = step(
            "cjk-typesetting",
            "write",
            "标题与价签校样",
            "上方 20% 预留带内，建议标题和价签的层级。不得改价或增加文案。第一行只写「标题优先」或「价格优先」，其余说明另起一行。",
            [direction],
          );
          target = step(
            "editable-type-layout",
            "layout",
            "可编辑海报",
            "按锁定的标题和金额生成文字层，并校验边界与字宽。",
            [frame, type],
            true,
          );
        }
        const review =
          refs.length && references.some((im) => !im.role || im.role === "商品外观")
            ? "sku-check"
            : brand
              ? "brand-check"
              : "critique-composition";
        step(
          review,
          "check",
          name + " · 验收",
          "图 1 是待评稿，其他图仅作对照。检查需求、主体、文案和品牌约束。",
          [target, ...refs.slice(0, 3)],
        );
      } else {
        const source = frame ? [frame] : refs.slice(0, 1);
        step(
          id,
          "video",
          id === film ? "广告短片" : name,
          id === film ? "按分镜顺序完成 " + duration + " 秒竖屏广告，保持首帧与商品一致。" : instruction,
          [visual, ...source, ...(script ? [script] : [])],
          true,
          (ids.length === 1 && ratio) || output.aspectRatio || "9:16",
        );
      }
    }
  }
  if (steps.length > 80) throw Error("步骤过多，请分开制作");
  if (!steps.some((s) => s.deliver)) throw Error("未找到交付物，请具体说明所需成品");
  const director: DirectorPlan = {
    request,
    brief,
    steps,
    mode,
    strategy,
    title: initialTitle(request),
    price: extractPrice(request),
    budget: cost(steps),
    spent: 0,
    retries: {},
  };
  return { nodes, edges, director };
}

export function verifyPlan(p: CanvasProject) {
  const d = p.director;
  if (
    !d ||
    !Array.isArray(d.steps) ||
    !d.steps.length ||
    d.steps.length > 80 ||
    !["preview", "live"].includes(d.mode) ||
    !["auto", "confirm", "step"].includes(d.strategy) ||
    typeof d.request !== "string" ||
    typeof d.title !== "string" ||
    typeof d.price !== "string" ||
    !d.retries ||
    typeof d.retries !== "object" ||
    Object.values(d.retries).some((n) => !Number.isInteger(n) || n < 0 || n > 2) ||
    ![d.budget, d.spent].every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    throw Error("项目计划无效");
  const seen = new Set(
    p.nodes.filter((n) => n.data.nodeType === "upload" || n.id === d.brief).map((n) => n.id),
  );
  if (
    !seen.has(d.brief) ||
    p.nodes.find((n) => n.id === d.brief)?.data.nodeType !== "text" ||
    new Set(p.nodes.map((n) => n.id)).size !== p.nodes.length
  )
    throw Error("项目简报或节点编号异常");
  for (const s of d.steps) {
    const node = p.nodes.find((n) => n.id === s.id);
    const links = p.edges.filter((e) => e.target === s.id).map((e) => e.source);
    const type = { write: "text", check: "text", image: "image", video: "video", layout: "image-editor" }[
      s.action
    ];
    if (
      typeof type !== "string" ||
      !node ||
      type !== node.data.nodeType ||
      seen.has(s.id) ||
      !skills.has(s.skill) ||
      typeof s.instruction !== "string" ||
      !Array.isArray(s.inputs) ||
      new Set(s.inputs).size !== s.inputs.length ||
      s.inputs.length !== links.length ||
      !s.inputs.every((i) => seen.has(i) && links.includes(i))
    )
      throw Error("计划节点或依赖已改变，请还原连线或重新规划");
    seen.add(s.id);
  }
  return d;
}

const node = (p: CanvasProject, id: string) => p.nodes.find((n) => n.id === id)!;
function hasResult(n: StudioNode, mode: DirectorPlan["mode"]) {
  const d = n.data;
  if (d.status !== "done") return false;
  if (d.nodeType === "text") return Boolean(d.content?.trim());
  return Boolean(
    d.outputUrl && d.outputMediaType === (d.nodeType === "video" && mode === "live" ? "video" : "image"),
  );
}
// Canvas selection and movement leave the immutable data object unchanged.
const stamps = new WeakMap<StudioNode["data"], string>();
function mediaStamp(data: StudioNode["data"]) {
  if (!data.outputUrl) return;
  let hash = stamps.get(data);
  if (!hash) {
    hash = sourceStamp(data.outputUrl);
    stamps.set(data, hash);
  }
  return hash;
}
export function signature(p: CanvasProject, s: DirectorStep) {
  const d = p.director!,
    n = node(p, s.id);
  const inputs = [...new Set([d.brief, ...s.inputs])]
    .map((id) => node(p, id).data)
    .map((v) => [v.content, mediaStamp(v), v.referenceRole]);
  return sourceStamp(
    JSON.stringify([
      d.mode,
      inputs,
      n.data.prompt,
      n.data.model,
      n.data.duration,
      n.data.aspectRatio,
      n.data.quality,
      s.action === "layout" ? [d.title, d.price, d.priceFirst] : null,
    ]),
  );
}
export function completed(p: CanvasProject, s: DirectorStep) {
  const n = node(p, s.id);
  return !!n && hasResult(n, p.director!.mode) && n.data.inputStamp === signature(p, s);
}

// A price change can be derived entirely from a completed editable poster.
// Keep the old project intact and carry only its clean base into the new one.
export function revisedPrice(request: string) {
  if (/另做|重新设计|(?:和|以及|再做|还要|并制作).{0,10}(?:主图|视频|图文|海报)/.test(request)) return;
  if (!/改价|换价|(?:价格|售价|价签|金额|定价).{0,28}(?:改|调|换)/.test(request)) return;
  return request.match(
    /(?:改价|换价|改|调|换)(?:成|为|到|至|是)?\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)(?![\d.])\s*元?/,
  )?.[1];
}
export function pricePlan(request: string, projects: CanvasProject[], memoryId: string) {
  const price = revisedPrice(request);
  if (!price) throw Error("请提供新价格，例如只把价格改为 25 元");
  const available = projects.filter(
    (p) => !p.deleted && p.director?.steps.some((s) => s.action === "layout" && completed(p, s)),
  );
  const matches = available.filter((p) =>
    memoryId ? p.id === memoryId : request.includes(p.director!.title),
  );
  const p =
    matches.length === 1 ? matches[0] : !memoryId && available.length === 1 ? available[0] : undefined;
  if (!p) throw Error("请从「创意方向」选择已完成的可编辑海报，或在原项目中修改价签");
  const old = verifyPlan(p);
  const layout = old.steps.find((s) => s.action === "layout")!;
  const original = node(p, layout.id).data.artwork;
  const base = node(p, layout.inputs[0]).data.outputUrl;
  if (!base || !original || original.sourceStamp !== sourceStamp(base))
    throw Error("原海报底图已修改，请重新校样");
  const source = crypto.randomUUID(),
    brief = crypto.randomUUID(),
    id = crypto.randomUUID();
  const instruction = "保留原始底图与标题，仅更新价签";
  const nodes: StudioNode[] = [
    {
      id: source,
      type: "studioNode",
      position: { x: 40, y: 60 },
      data: {
        label: "沿用底图",
        nodeType: "upload",
        status: "done",
        outputMediaType: "image",
        outputUrl: base,
      },
    },
    {
      id: brief,
      type: "studioNode",
      position: { x: 40, y: 520 },
      data: { label: "改价简报", nodeType: "text", status: "done", content: request },
    },
    {
      id,
      type: "studioNode",
      position: { x: 465, y: 140 },
      data: { label: "改价海报", nodeType: "image-editor", status: "idle" },
    },
  ];
  const inputs = [source, brief],
    edges = inputs.map((source) => ({ id: source + "-" + id, source, target: id }));
  const director: DirectorPlan = {
    request,
    mode: old.mode,
    strategy: "auto",
    title: old.title,
    price,
    priceFirst:
      old.priceFirst ||
      original.layout.layers.some((l) => l.kind === "text" && l.text.startsWith("¥") && l.x < 0.5),
    brief,
    budget: 0,
    spent: 0,
    retries: {},
    steps: [{ id, skill: "editable-type-layout", action: "layout", instruction, deliver: true, inputs }],
  };
  return { nodes, edges, director };
}

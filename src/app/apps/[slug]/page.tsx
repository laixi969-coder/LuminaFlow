"use client";

import { operationHeaders } from "@/lib/operations/activity";
import { KitPlan } from "@/components/apps/KitPlan";
import { sourceStamp } from "@/lib/artwork/layout";
import { referenceLimit } from "@/lib/skills/references";
import { kitPlan, productFacts, slotDirections } from "@/lib/kit";
import { refreshTask, submissionNotice } from "@/lib/api/taskProgress";
import { taskRetentionNote } from "@/store/generationTasks";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clapperboard,
  Download,
  FolderOpen,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Sun,
  Upload,
  UserCheck,
  Wand2,
  Workflow,
} from "lucide-react";
import { TEMPLATES, type CatalogTemplate } from "@/data/templates";
import { TemplateRemakeModal } from "@/components/modals/TemplateRemakeModal";
import { StudioImage } from "@/components/StudioImage";
import { studioImageUrl } from "@/data/studioImages";
import { AppShell } from "@/components/shell/AppShell";
import { MediaPickerModal } from "@/components/modals/MediaPickerModal";
import { LightingSphereStage } from "@/components/apps/LightingSphereStage";
import { DirectorViewportStage } from "@/components/apps/DirectorViewportStage";
import { RegionMaskStage, type RegionEditMode } from "@/components/apps/RegionMaskStage";
import { VideoTimelineStage } from "@/components/apps/VideoTimelineStage";
import { ColorGradeStage, type ColorGradeConfig } from "@/components/apps/ColorGradeStage";
import { VideoExpandStage, type ExpandAlignment } from "@/components/apps/VideoExpandStage";
import { getAppBySlug } from "@/data/apps";
import { LATEST_IMAGE_MODELS, LATEST_VIDEO_MODELS } from "@/data/models";
import { useStudioStore } from "@/store/useStudioStore";
import type { LightSourceConfig } from "@/types/studio";

const DEFAULT_LIGHTS: LightSourceConfig[] = [
  { id: "key", label: "主光 Key", x: -0.45, y: -0.35, intensity: 85, kelvin: 5200, color: "#ffd9a8" },
  { id: "fill", label: "辅光 Fill", x: 0.55, y: 0.15, intensity: 45, kelvin: 6200, color: "#93c5fd" },
  { id: "rim", label: "轮廓光 Rim", x: 0.1, y: -0.7, intensity: 70, kelvin: 7500, color: "#38bdf8" },
];

const CINEMA_CAMERAS = [
  "Sony Venice",
  "Arri Alexa 35",
  "Arri Alexa 65",
  "Red V-Raptor",
  "Panavision DXL2",
  "IMAX 70mm",
  "Leica SL3",
  "Hasselblad X2D",
  "Kodak 35mm Film",
];

const CINEMA_LENSES = [
  "不指定",
  "Cooke Anamorphic 40mm",
  "Zeiss Master Prime 35mm",
  "Panavision C-Series 50mm",
  "Arri Signature 85mm",
  "Laowa 24mm Probe",
];

const APERTURE_LIST = ["不指定", "f/1.4", "f/2.0", "f/2.8", "f/4.0", "f/5.6", "f/8.0", "f/11"];

const VOICE_PERSONAS = [
  "专业广告解说 · 沉稳男声",
  "清爽种草博主 · 亲和女声",
  "高端品牌旁白 · 磁性低音",
  "跨境英文带货 · Natural Female",
  "活力直播口播 · 明亮快节奏",
  "温柔护肤测评 · 治愈轻声",
];

const ECOMMERCE_PLATFORMS = [
  "淘宝 / 天猫",
  "抖音电商",
  "小红书",
  "京东",
  "拼多多",
  "Amazon",
  "TikTok Shop",
  "Shopee",
];

const COPY_LANGUAGES = ["简体中文", "繁體中文", "English", "日本語", "한국어", "Español"];

function expandBatchPrompts(template: string, maxVariants = 4): string[] {
  const match = template.match(/\{([^{}]*\|[^{}]*)\}/);
  if (!match) return [template];
  const options = match[1]
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  if (options.length <= 1) return [template];
  const expanded: string[] = [];
  for (const opt of options) {
    const next = template.replace(match[0], opt);
    for (const sub of expandBatchPrompts(next, maxVariants)) {
      if (expanded.length < maxVariants) expanded.push(sub);
    }
  }
  return expanded;
}

export default function SingleAppWorkbenchPage() {
  return <React.Suspense fallback={null}><Workbench/></React.Suspense>;
}
function Workbench() {
  const query=useSearchParams();
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const app = getAppBySlug(params?.slug || "image-generate");
  const fileRef = useRef<HTMLInputElement>(null);
  const secondaryFileRef = useRef<HTMLInputElement>(null);

  const {
    tasks,
    products,
    projects,
    assets,
    brandKits,
    activeBrandKitId,
    apiConfig,
    addTask,
    addAsset,
    addBrandKit,
    deductCredits,
    createProject,
    setApiModalOpen,
    pushToast,
  } = useStudioStore();

  const isVideoApp = app?.category === "影片制作";
  const modelCatalog = isVideoApp ? LATEST_VIDEO_MODELS : LATEST_IMAGE_MODELS;
  const activeProtocol = isVideoApp ? apiConfig.videoProtocol : apiConfig.imageProtocol;

  // Common Form States
  const [prompt, setPrompt] = useState("");
  const [rewriting, setRewriting] = useState(false);
  const [refImage, setRefImage] = useState<string | null>(null);
  const [skuId, setSkuId] = useState<string | null>(null);
  const product = products.find((p) => !p.deleted && p.id === skuId);
  const [trialSlot, setTrialSlot] = useState("");
  const [secondaryImage, setSecondaryImage] = useState<string | null>(null);
  const [chosenTemplate, setChosenTemplate] = useState<CatalogTemplate | null>(null);
  const [remakeOpen, setRemakeOpen] = useState(false);
  const remakeApp = app?.slug === "poster-remake" || app?.slug === "video-remake";
  const exampleRecipe = remakeApp ? TEMPLATES.find(t => t.cover === app.cover) : undefined;
  const selectedRecipe = !refImage ? exampleRecipe ?? null : chosenTemplate && refImage === studioImageUrl(chosenTemplate.cover) && chosenTemplate.mediaType === (app?.slug === "video-remake" ? "video" : "image") ? chosenTemplate : null;
  const [pickerTarget, setPickerTarget] = useState<null | "primary" | "secondary">(null);
  const [model, setModel] = useState(
    (isVideoApp ? apiConfig.videoModel : apiConfig.imageModel) || modelCatalog[0].id
  );
  useEffect(() => {
    const configured = isVideoApp ? apiConfig.videoModel : apiConfig.imageModel;
    if (configured) setModel(configured);
  }, [isVideoApp, apiConfig.imageModel, apiConfig.videoModel]);

  const [aspectRatio, setAspectRatio] = useState(isVideoApp ? "16:9" : "3:4");
  const [clarity, setClarity] = useState("2K");
  const [duration, setDuration] = useState("5s");
  const [count, setCount] = useState(1);
  const [batchEnabled, setBatchEnabled] = useState(false);

  // Specialized App States
  // 1. Lighting
  const [lights, setLights] = useState<LightSourceConfig[]>(DEFAULT_LIGHTS);
  const [selectedLightId, setSelectedLightId] = useState("key");
  const [ambientIntensity, setAmbientIntensity] = useState(45);

  // 2. Director
  const [cameraAzimuth, setCameraAzimuth] = useState(25);
  const [cameraElevation, setCameraElevation] = useState(12);
  const [focalLength, setFocalLength] = useState("50mm");
  const [subjectType, setSubjectType] = useState("产品静物");
  const [cameraMove, setCameraMove] = useState("固定三脚架（无位移）");

  // 3. Character
  const [charInputMode, setCharInputMode] = useState<"photo" | "video" | "text">("photo");
  const [charOutputs, setCharOutputs] = useState<string[]>(["立绘", "面部特写", "三视图"]);

  // 4. Camera (9 Cinema Cameras)
  const [cameraBody, setCameraBody] = useState("Arri Alexa 35");
  const [showAllCameras, setShowAllCameras] = useState(false);
  const [cinemaLens, setCinemaLens] = useState("不指定");
  const [aperture, setAperture] = useState("f/2.8");

  // 5. Ecommerce Kit (White BG 1 + Scene 4 + Selling Points 4)
  const [kitWhiteBg, setKitWhiteBg] = useState(true);
  const [kitScenes, setKitScenes] = useState(true);
  const [kitSelling, setKitSelling] = useState(true);
  const [platform, setPlatform] = useState("淘宝 / 天猫");
  const [copyLanguage, setCopyLanguage] = useState("简体中文");

  // 6. Video Generate
  const [videoGenMode, setVideoGenMode] = useState<"t2v" | "i2v" | "ref">("i2v");
  const [videoMotion, setVideoMotion] = useState("固定三脚架");

  // 7. Region Mask
  const [regionMode, setRegionMode] = useState<RegionEditMode>("局部替换");
  const [hasMask, setHasMask] = useState(false);

  // 8. Video Edit / Timeline
  const [editRange, setEditRange] = useState<[number, number]>([0, 5]);
  const [bgmPreset, setBgmPreset] = useState("轻快 Lo-fi 电商节拍");
  const [subtitleText, setSubtitleText] = useState("");

  // 9. Lipsync / Face Swap / Subject Swap / Poster Remake / Video Remake
  const [voicePersona, setVoicePersona] = useState(VOICE_PERSONAS[0]);
  const [voiceSpeed, setVoiceSpeed] = useState("1.0x");
  const [portraitAuthorized, setPortraitAuthorized] = useState(true);
  const [faceSwapMedia, setFaceSwapMedia] = useState<"image" | "video">("image");
  const [fidelityLevel, setFidelityLevel] = useState<0 | 1 | 2>(1);
  const [fusionStrength, setFusionStrength] = useState(75);
  const [posterTitle, setPosterTitle] = useState("");
  const [posterSelling, setPosterSelling] = useState("");

  // 10. Color Grade & Video Expand & Upscale
  const [colorGrade, setColorGrade] = useState<ColorGradeConfig>({
    lut: "电影青橙 Teal & Orange",
    exposure: 102,
    contrast: 112,
    saturation: 118,
    warmth: 8,
  });
  const [expandAlignment, setExpandAlignment] = useState<ExpandAlignment>("center");
  const [upscaleScale, setUpscaleScale] = useState<"2x" | "4x">("2x");
  const [upscaleFps, setUpscaleFps] = useState<"30fps" | "60fps">("60fps");
  const [faceRestore, setFaceRestore] = useState(true);

  // Result & Polling
  const [running, setRunning] = useState(false);
  const genAbortRef = useRef<AbortController | null>(null);
  const [results, setResults] = useState<
    Array<{ url: string; mediaType: "image" | "video"; label?: string }>
  >([]);
  const [resultNote, setResultNote] = useState<string | null>(null);
  const [activePoll, setActivePoll] = useState<string | null>(null);

  const initialProduct = app?.slug === "ecommerce-kit" ? query.get("product") : null;
  const initialAsset = app?.slug === "ecommerce-kit" ? query.get("asset") : null;
  const sourceAsset = assets.find((a) => a.id === initialAsset && !a.deleted);
  useEffect(
    () => () => {
      genAbortRef.current?.abort();
    },
    [params.slug],
  );
  const sourceNode = projects
    .find((p) => !p.deleted && p.id === query.get("project"))
    ?.nodes.find((n) => n.id === query.get("node"));
  const loaded = useRef("");
  useEffect(() => {
    const sku = products.find((p) => !p.deleted && p.id === initialProduct);
    const key = JSON.stringify([
      params.slug,
      initialProduct,
      initialAsset,
      sourceAsset?.id,
      sku?.sellingPoints,
      sku?.name,
      sku?.imageUrl && sourceStamp(sku.imageUrl),
      sourceNode?.id,
    ]);
    if (loaded.current === key) return;
    loaded.current = key;
    setSkuId(initialProduct);
    setRefImage(
      initialProduct ? sku?.imageUrl || null : sourceAsset?.url || sourceNode?.data.outputUrl || null,
    );
    setResults([]);
    setResultNote(null);
    setActivePoll(null);
  }, [initialProduct, initialAsset, sourceAsset, params.slug, products, sourceNode]);
  const imageStamp = React.useMemo(() => (refImage ? sourceStamp(refImage) : ""), [refImage]);

  if (!app) {
    return (
      <AppShell hideSidebar>
        <div className="flex h-full flex-col items-center justify-center">
          <p className="text-sm text-[var(--ink-3)]">未找到该应用</p>
          <Link href="/apps" className="mt-3 text-xs text-[var(--accent)] hover:underline">
            返回应用市场
          </Link>
        </div>
      </AppShell>
    );
  }

  const appTasks = tasks.filter((t) => t.appSlug === app.slug);
  const activeBrand = brandKits.find((b) => b.id === activeBrandKitId) || null;
  const activeLight = lights.find((l) => l.id === selectedLightId) || lights[0];

  const ecommerceSlotLabels: string[] = [];
  if (app.slug === "ecommerce-kit") {
    if (kitWhiteBg) ecommerceSlotLabels.push("白底主图");
    if (kitScenes) ecommerceSlotLabels.push("场景图 #1", "场景图 #2", "场景图 #3", "场景图 #4");
    if (kitSelling) ecommerceSlotLabels.push("卖点图 #1", "卖点图 #2", "卖点图 #3", "卖点图 #4");
  }

  const kit = app.slug === "ecommerce-kit";
  const facts = productFacts(product);
  const kitBrief = [
    facts,
    prompt,
    activeBrand &&
      [
        activeBrand.name,
        activeBrand.toneOfVoice,
        activeBrand.primaryColor,
        activeBrand.forbiddenRules,
        ...(activeBrand.rules || []).map((r) => r.text),
      ].join(" · "),
  ]
    .filter(Boolean)
    .join("\n");
  const signature = sourceStamp(
    JSON.stringify([
      skuId,
      imageStamp,
      kitBrief,
      platform,
      copyLanguage,
      aspectRatio,
      clarity,
      model,
      activeProtocol,
      Boolean(apiConfig.imageApiKey),
      apiConfig.imageBaseUrl,
      activeBrand?.id,
    ]),
  );
  const plan = kitPlan(ecommerceSlotLabels, appTasks, signature, trialSlot);
  const guide = plan.saved.find((t) => t.kit?.trial && t.providerMode === "live")?.outputUrl;
  const useGuide = !!guide && referenceLimit(apiConfig.imageProtocol, model) > 1;
  const expandedPreviewCount = batchEnabled ? expandBatchPrompts(prompt.trim(), 4).length : 1;
  const effectiveBatchMultiplier =
    app.slug === "ecommerce-kit"
      ? Math.max(1, ecommerceSlotLabels.length)
      : app.slug === "character"
        ? Math.max(1, charOutputs.length)
        : batchEnabled && expandedPreviewCount > 1
          ? expandedPreviewCount
          : count;

  const estimatedTotalCredits =
    app.slug === "ecommerce-kit"
      ? plan.remaining.length * 4
      : app.estimatedCredits * (app.slug === "character" ? 1 : effectiveBatchMultiplier);

  const needsPortraitConsent = app.slug === "lipsync" || app.slug === "face-swap";
  const hasDualUpload =
    app.slug === "face-swap" ||
    app.slug === "subject-swap" ||
    app.slug === "poster-remake" ||
    app.slug === "video-remake" ||
    app.slug === "lipsync" ||
    (app.slug === "video-generate" && videoGenMode === "i2v");

  const primaryUploadLabel =
    app.slug === "character"
      ? "人物正脸照 / 参考素材"
      : app.slug === "face-swap"
        ? `目标${faceSwapMedia === "video" ? "视频" : "图"}`
        : app.slug === "subject-swap"
          ? "参考场景底图"
          : app.slug === "poster-remake"
            ? "参考爆款海报"
            : app.slug === "video-remake"
              ? "参考爆款视频"
              : app.slug === "lipsync"
                ? "形象图（可选）"
                : app.slug === "video-generate"
                  ? "首帧参考图"
                  : app.slug === "ecommerce-kit"
                    ? "商品原图"
                    : "参考素材";

  const secondaryUploadLabel =
    app.slug === "face-swap"
      ? "人脸参考图"
      : app.slug === "subject-swap"
        ? "新主体 / 我的商品图"
        : app.slug === "poster-remake" || app.slug === "video-remake"
          ? "我的商品图"
          : app.slug === "lipsync"
            ? "动作视频（可选）"
            : "尾帧参考图（可选）";

  const handleUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "primary" | "secondary"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (target === "primary") setRefImage(String(reader.result));
      else setSecondaryImage(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleAiRewrite = async () => {
    if (rewriting) return;
    setRewriting(true);
    try {
      const res = await fetch("/api/rewrite-prompt", {
        method: "POST",
        headers: operationHeaders(useStudioStore.getState().activeTeamId),
        body: JSON.stringify({
          prompt,
          appSlug: app.slug,
          appName: app.name,
          context:
            app.slug === "camera"
              ? `画幅 ${aspectRatio} / ${cameraBody} / ${cinemaLens} / ${aperture}`
              : app.slug === "director"
                ? `画幅 ${aspectRatio} / 主体 ${subjectType} / 方位角 ${cameraAzimuth}° / 俯仰角 ${cameraElevation}° / 焦段 ${focalLength} / 运镜 ${cameraMove}`
                : app.slug === "video-generate"
                  ? `画幅 ${aspectRatio} / 时长 ${duration} / 运镜 ${videoMotion}`
                  : `画幅 ${aspectRatio}`,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.rewritten) {
        if (app.slug === "poster-remake") {
          const [t, s] = data.rewritten.split("｜");
          setPosterTitle(t || data.rewritten.slice(0, 18));
          if (s) setPosterSelling(s);
        } else {
          setPrompt(data.rewritten);
        }
      }
    } finally {
      setRewriting(false);
    }
  };

  const handleResetTask = () => {
    setResults([]);
    setResultNote(null);
    setActivePoll(null);
  };

  const pollAsyncJob = async (taskId: string) => {
    const task = await refreshTask(taskId);
    if (!task) return;
    setResultNote(task.error || task.outputText || "任务状态已更新");
    if (task.status === "succeeded" && task.outputUrl)
      setResults((task.outputs?.length ? task.outputs : [task.outputUrl]).map(url => ({ url, mediaType: task.outputMediaType || "image" })));
    if (task.status !== "running") setActivePoll(null);
  };

  async function generateKit(trial: boolean) {
    if (!trial && !plan.approvedTrial) { setResultNote("请先试拍并采纳一张，锁定商品与光色");return; }
    const slots = trial ? [plan.trial] : plan.remaining;
    if (!app || running || !slots.length || !slots[0] || !refImage || (skuId && !product)) return;
    const controller = new AbortController();
    genAbortRef.current = controller;
    setRunning(true);
    setResults([]);
    setResultNote("正在提交 " + slots.length + " 张");
    const failures: string[] = [];
    // A provider can accept and charge the current request after a browser abort.
    // Stop the queue between slots so the last receipt remains queryable.
    let completed = 0;
    // Keep receipts as each slot is accepted, including when another request fails.
    for (const slot of slots) {
      if (controller.signal.aborted) break;
      const instruction = [
        slot,
        slotDirections[slot],
        plan.rejected.find(t=>t.kit?.slot===slot)?.kit?.reason && "此位返修："+plan.rejected.find(t=>t.kit?.slot===slot)?.kit?.reason,
        "保留第一张图中的商品身份、包装和标志。",
        useGuide && "第二张仅参考光色，不复制构图或文字。",
        kitBrief,
      ]
        .filter(Boolean)
        .join("\n");
      try {
        const response = await fetch("/api/generate", {
          method: "POST",
          headers: operationHeaders(useStudioStore.getState().activeTeamId),
          body: JSON.stringify({
            appSlug: app.slug,
            appName: app.name,
            prompt: instruction,
            aspectRatio,
            quality: clarity,
            model,
            count: 1,
            referenceImageUrl: refImage,
            additionalImages: useGuide ? [guide] : [],
            requireReference: true,
            extraMeta: { platform, copyLanguage, slotLabels: [slot] },
            apiConfig,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw Error(data.error || "生成失败");
        const notice = submissionNotice(data, false);
        const id = crypto.randomUUID();
        addTask({
          id,
          appSlug: app.slug,
          appName: app.name + " · " + slot,
          prompt: instruction,
          status: data.status,
          creditsUsed: 4,
          providerMode: data.providerMode,
          providerLabel: data.providerLabel,
          outputUrl: data.outputUrl,
          outputMediaType: "image",
          outputText: notice,
          externalPoll: data.externalPoll,
          createdAt: new Date().toISOString(),
          kit: { signature, slot, productId: product?.id, trial, accepted:false,decision:"review" },
        });
        deductCredits(4, "电商套图 · " + slot);
        completed++;
        if (data.status === "succeeded") {
          addAsset({
            name: (product?.name || app.name) + " · " + slot,
            type: "image",
            url: data.outputUrl,
            productId: product?.id,
            source: "电商套图",
          });
          setResults((prev) => [...prev, { url: data.outputUrl, mediaType: "image", label: slot }]);
        }
        setResultNote(notice + " · " + completed + "/" + slots.length);
      } catch (e) {
        failures.push(slot + " · " + (e instanceof Error ? e.message : "请求失败"));
        break;
      }
    }
    if (genAbortRef.current === controller) {
      if (controller.signal.aborted) setResultNote("已停止后续提交，本次已受理 " + completed + " 张");
      if (failures.length) setResultNote("已受理 " + completed + " 张，" + failures[0]);
      setRunning(false);
      genAbortRef.current = null;
    }
  }

  const handleGenerate = async () => {
    if(kit)return generateKit(false);
    if (selectedRecipe && (app.slug === "poster-remake" || app.slug === "video-remake")) {
      setRemakeOpen(true);
      return;
    }
    if (running) return;
    if (needsPortraitConsent && !portraitAuthorized) {
      setResultNote("请先勾选「肖像与声音使用授权」确认框");
      return;
    }
    setRunning(true);
    setResultNote(null);
    setActivePoll(null);

    const extraMeta: Record<string, unknown> = {};
    if (app.slug === "lighting") {
      extraMeta.lights = lights;
      extraMeta.ambientIntensity = ambientIntensity;
    } else if (app.slug === "director") {
      extraMeta.cameraAzimuth = cameraAzimuth;
      extraMeta.cameraElevation = cameraElevation;
      extraMeta.focalLength = focalLength;
      extraMeta.subjectType = subjectType;
      extraMeta.cameraMotion = cameraMove;
    } else if (app.slug === "character") {
      extraMeta.charInputMode = charInputMode;
      extraMeta.slotLabels = charOutputs.length > 0 ? charOutputs : ["立绘"];
    } else if (app.slug === "camera") {
      extraMeta.cameraBody = cameraBody;
      extraMeta.lens = cinemaLens;
      extraMeta.aperture = aperture;
    } else if (app.slug === "region") {
      extraMeta.regionMode = regionMode;
      extraMeta.hasMask = hasMask;
    } else if (app.slug === "video-edit") {
      extraMeta.editRange = editRange;
      extraMeta.bgmPreset = bgmPreset;
      extraMeta.subtitleText = subtitleText;
    } else if (app.slug === "video-generate") {
      extraMeta.videoGenMode = videoGenMode;
      extraMeta.cameraMotion = videoMotion;
    } else if (app.slug === "lipsync") {
      extraMeta.voicePersona = voicePersona;
      extraMeta.voiceSpeed = voiceSpeed;
    } else if (app.slug === "face-swap") {
      extraMeta.faceSwapMedia = faceSwapMedia;
      extraMeta.fidelity = fidelityLevel === 0 ? "更像目标图" : fidelityLevel === 2 ? "更像参考图" : "均衡";
    } else if (app.slug === "subject-swap") {
      extraMeta.fusionStrength = fusionStrength;
    } else if (app.slug === "color-grade") {
      extraMeta.lutPreset = colorGrade.lut;
      extraMeta.colorGrade = colorGrade;
    } else if (app.slug === "video-expand") {
      extraMeta.expandAlignment = expandAlignment;
    } else if (app.slug === "upscale" || app.slug === "video-upscale") {
      extraMeta.upscaleScale = upscaleScale;
      extraMeta.upscaleFps = upscaleFps;
      extraMeta.faceRestore = faceRestore;
    }

    const fallbackDesc =
      app.slug === "lighting"
        ? `三光源重布光（主光 ${lights[0].kelvin}K / 亮度 ${lights[0].intensity}% / 环境光 ${ambientIntensity}%）`
        : app.slug === "director"
          ? `3D 导演台构图（${subjectType} · 水平 ${cameraAzimuth}° · 俯仰 ${cameraElevation}° · ${focalLength}）`
          : app.slug === "character"
            ? `专属数字模特资产生成（${charOutputs.join("、")}）`
            : app.slug === "camera"
              ? `电影摄影机商业静帧（${cameraBody} · ${cinemaLens} · ${aperture}）`
              : app.slug === "poster-remake"
                  ? `海报做同款：主标题「${posterTitle || "焕新登场"}」· 卖点「${posterSelling || "旗舰质感升级"}」`
                  : app.slug === "color-grade"
                    ? `视频调色：${colorGrade.lut}（曝光 ${colorGrade.exposure}% · 对比 ${colorGrade.contrast}%）`
                    : app.slug === "video-expand"
                      ? `视频扩区域至 ${aspectRatio}（原画面对齐：${expandAlignment}）`
                      : app.slug === "region"
                        ? `${regionMode}局部精修`
                        : `${app.name} 商业视觉生成`;

    const finalPrompt = prompt.trim() || fallbackDesc;
    const promptVariants = batchEnabled ? expandBatchPrompts(finalPrompt, 4) : [finalPrompt];
    const batchItemCount =
      app.slug === "character"
          ? Math.max(1, charOutputs.length)
          : batchEnabled && promptVariants.length > 1
            ? 1
            : count;

    const controller = new AbortController();
    genAbortRef.current = controller;

    try {
      const settled = await Promise.allSettled(
        promptVariants.map(async (variantPrompt) => {
          const res = await fetch("/api/generate", {
            method: "POST",
            headers: operationHeaders(useStudioStore.getState().activeTeamId),
            signal: controller.signal,
            body: JSON.stringify({
              appSlug: app.slug,
              appName: app.name,
              prompt: variantPrompt,
              aspectRatio,
              quality: clarity,
              duration,
              model,
              count: batchItemCount,
              referenceImageUrl: refImage || secondaryImage || undefined,
              accentHex: activeBrand?.secondaryColor || "#e5a03b",
              extraMeta,
              apiConfig,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "生成失败");
          return { variantPrompt, data };
        })
      );

      if (controller.signal.aborted) return;

      const aggregatedOutputs: Array<{ url: string; mediaType: "image" | "video"; label?: string }> = [];
      let lastNote = "";
      let totalCost = 0;
      let succeededCount = 0;
      const errors: string[] = [];

      for (const outcome of settled) {
        if (outcome.status === "rejected") {
          if (outcome.reason instanceof Error && outcome.reason.name === "AbortError") continue;
          errors.push(outcome.reason instanceof Error ? outcome.reason.message : "变体生成失败");
          continue;
        }
        const { variantPrompt, data } = outcome.value;
        succeededCount += 1;
        const cost = app.estimatedCredits * (app.slug === "character" ? 1 : batchItemCount);
        totalCost += cost;
        const taskId = `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

        const mediaType: "image" | "video" = data.outputMediaType || "image";
        const outs: string[] = data.outputs || (data.outputUrl ? [data.outputUrl] : []);
        const labels: string[] = Array.isArray(data.outputLabels) ? data.outputLabels : [];
        lastNote = data.note || lastNote;

        addTask({
          id: taskId,
          appSlug: app.slug,
          appName: app.name,
          prompt: variantPrompt,
          status: data.status === "running" ? "running" : "succeeded",
          creditsUsed: cost,
          providerMode: data.providerMode,
          providerLabel: data.providerLabel,
          outputUrl: outs[0],
          outputMediaType: mediaType,
          outputText: data.note,
          externalPoll: data.externalPoll,
          createdAt: new Date().toISOString(),
        });

        if (data.status === "running" && data.externalPoll) {
          setActivePoll(taskId);
        } else {
          outs.forEach((url, idx) =>
            aggregatedOutputs.push({ url, mediaType, label: labels[idx] })
          );
          if (outs[0]) {
            addAsset({
              name: `${app.name} · ${new Date().toLocaleTimeString()}`,
              type:
                app.slug === "character"
                  ? "character"
                  : mediaType === "video"
                    ? "video"
                    : "image",
              url: outs[0],
              source: `应用：${app.name}`,
            });
          }
        }
      }

      if (totalCost > 0) deductCredits(totalCost, `${app.name} 生成`);
      if (succeededCount === 0 && errors.length > 0) {
        throw new Error(errors[0]);
      }

      const batchPrefix =
        promptVariants.length > 1
          ? `批量变量并发完成（成功 ${succeededCount}/${promptVariants.length} 组）· `
          : "";
      setResultNote(
        `${batchPrefix}${lastNote}${errors.length > 0 ? `（部分失败：${errors[0]}）` : ""}`
      );
      if (aggregatedOutputs.length > 0) {
        setResults(aggregatedOutputs);
        pushToast(`${app.name} 已产出 ${aggregatedOutputs.length} 份素材`, "success");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setResultNote("已手动停止本次渲染提交");
      } else {
        setResultNote(err instanceof Error ? err.message : "请求失败");
      }
    } finally {
      if (genAbortRef.current === controller) {
        genAbortRef.current = null;
      }
      setRunning(false);
    }
  };

  const handleSendToCanvas = (url: string) => {
    const proj = createProject(`${app.name} · 画布精修`, [
      {
        id: `n-from-app-${Date.now()}`,
        type: "studioNode",
        position: { x: 140, y: 140 },
        data: {
          label: `${app.name} 产出`,
          nodeType: "upload",
          outputUrl: url,
          outputMediaType: "image",
          status: "done",
        },
      },
      {
        id: `n-next-${Date.now() + 1}`,
        type: "studioNode",
        position: { x: 520, y: 140 },
        data: {
          label: "下游动态视频节点",
          nodeType: "video",
          prompt: "基于左侧首帧生成 5 秒商业镜头运镜视频",
          model: apiConfig.videoModel || "kling-v2-6",
          duration: "5s",
          status: "idle",
        },
      },
    ]);
    router.push(`/canvas/${proj.id}`);
  };

  const visibleCameras = showAllCameras ? CINEMA_CAMERAS : CINEMA_CAMERAS.slice(0, 4);

  return (
    <AppShell hideSidebar>
      <div className="flex min-h-full flex-col lg:h-full lg:flex-row">
        {/* Left Inspector */}
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border)] bg-[var(--bg)] lg:w-[23rem] xl:w-[24rem] lg:border-b-0 lg:border-r">
          <div inert={kit&&running} className="min-h-0 flex-1 space-y-5 p-4 sm:p-5 lg:overflow-y-auto">
            <div>
              <Link
                href="/apps"
                className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-3)] transition-colors hover:text-[var(--ink-1)]"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
                <span>返回应用市场</span>
              </Link>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold text-[var(--ink-1)]">{app.name}</h1>
                  {app.badge && (
                    <span className="rounded bg-[var(--accent)]/15 px-1.5 py-0.5 font-mono text-meta font-medium text-[var(--accent)]">
                      {app.badge}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => setApiModalOpen(true)}
                  className="rounded border border-[var(--border)] bg-[var(--panel-2)] px-2 py-0.5 font-mono text-xs text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                >
                  {activeProtocol}
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">{app.tagline}</p>
            </div>

            {/* Video Generate Mode Tabs */}
            {app.slug === "video-generate" && (
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--page)] p-1">
                {(
                  [
                    { id: "t2v", label: "文生视频" },
                    { id: "i2v", label: "图生视频" },
                    { id: "ref", label: "视频参考" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setVideoGenMode(t.id)}
                    className={`h-7 rounded-md text-xs font-medium transition-colors ${
                      videoGenMode === t.id ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {/* Face Swap Media Tabs */}
            {app.slug === "face-swap" && (
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--page)] p-1">
                {(
                  [
                    { id: "image", label: "图片换脸" },
                    { id: "video", label: "视频换脸" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setFaceSwapMedia(t.id)}
                    className={`h-7 rounded-md text-xs font-medium ${
                      faceSwapMedia === t.id ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {/* Character Input Tabs */}
            {app.slug === "character" && (
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--page)] p-1">
                {(
                  [
                    { id: "photo", label: "照片建档" },
                    { id: "video", label: "视频提取" },
                    { id: "text", label: "文字捏脸" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setCharInputMode(t.id)}
                    className={`h-7 rounded-md text-xs font-medium ${
                      charInputMode === t.id ? "bg-[var(--panel-3)] text-[var(--ink-1)]" : "text-[var(--ink-3)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {kit && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <strong>{product?.name || "自选商品"}</strong>
                  <span>{product?.sku}</span>
                </div>
                {skuId && !product ? (
                  <p role="alert" className="text-[var(--warn)]">
                    商品不存在或已移除，请重新选择。
                  </p>
                ) : (
                  <p className="text-[var(--ink-2)]">{product?.sellingPoints}</p>
                )}
                {activeBrand && <p>品牌 · {activeBrand.name}</p>}
                {!refImage && <p>请补充商品原图</p>}
              </div>
            )}
            {/* Primary Upload Slot */}
            {!(app.slug === "video-generate" && videoGenMode === "t2v") &&
              !(app.slug === "character" && charInputMode === "text") && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--ink-2)]">{primaryUploadLabel}</span>
                    <button
                      onClick={() => setPickerTarget("primary")}
                      className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>
                        {app.slug === "poster-remake" || app.slug === "video-remake"
                          ? "从爆款模板选"
                          : "从商品 / 素材选择"}
                      </span>
                    </button>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept={app.supportsVideoInput ? "image/*,video/*" : "image/*"}
                    onChange={(e) => handleUpload(e, "primary")}
                    className="hidden"
                  />
                  {refImage ? (
                    <div className="relative overflow-hidden rounded-lg border border-[var(--border)]">
                      <img src={refImage} alt="ref" className="h-32 w-full object-cover" />
                      <button
                        onClick={() => setRefImage(null)}
                        className="absolute right-2 top-2 rounded bg-black/75 px-2 py-1 text-meta text-[var(--ink-1)]"
                      >
                        移除
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => fileRef.current?.click()}
                      className="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--panel-2)] text-xs text-[var(--ink-3)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                    >
                      <Upload className="h-4 w-4" strokeWidth={1.5} />
                      <span>上传{primaryUploadLabel}</span>
                    </button>
                  )}
                </div>
              )}

            {/* Secondary Upload Slot (Dual-Upload Apps) */}
            {hasDualUpload && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-2)]">{secondaryUploadLabel}</span>
                  <button
                    onClick={() => setPickerTarget("secondary")}
                    className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>从商品 / 素材选择</span>
                  </button>
                </div>
                <input
                  ref={secondaryFileRef}
                  type="file"
                  accept={app.slug === "lipsync" ? "video/*,image/*" : "image/*"}
                  onChange={(e) => handleUpload(e, "secondary")}
                  className="hidden"
                />
                {secondaryImage ? (
                  <div className="relative overflow-hidden rounded-lg border border-[var(--border)]">
                    <img src={secondaryImage} alt="ref2" className="h-28 w-full object-cover" />
                    <button
                      onClick={() => setSecondaryImage(null)}
                      className="absolute right-2 top-2 rounded bg-black/75 px-2 py-1 text-meta text-[var(--ink-1)]"
                    >
                      移除
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => secondaryFileRef.current?.click()}
                    className="flex h-16 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--panel-2)] text-xs text-[var(--ink-3)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-1)]"
                  >
                    <Upload className="h-4 w-4" strokeWidth={1.5} />
                    <span>上传{secondaryUploadLabel}</span>
                  </button>
                )}
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 1: CINEMA CAMERA */}
            {app.slug === "camera" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-medium text-[var(--ink-1)]">
                    <Camera className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                    电影机机身
                  </span>
                  <button
                    onClick={() => setShowAllCameras(!showAllCameras)}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    {showAllCameras ? "收起" : `全部 ${CINEMA_CAMERAS.length} 款`}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {visibleCameras.map((cam) => (
                    <button
                      key={cam}
                      onClick={() => setCameraBody(cam)}
                      className={`h-8 rounded-lg border px-2 text-xs font-medium transition-colors ${
                        cameraBody === cam
                          ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                      }`}
                    >
                      {cam}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">镜头</span>
                    <select
                      value={cinemaLens}
                      onChange={(e) => setCinemaLens(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
                    >
                      {CINEMA_LENSES.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">光圈</span>
                    <select
                      value={aperture}
                      onChange={(e) => setAperture(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs text-[var(--ink-1)] outline-none"
                    >
                      {APERTURE_LIST.map((ap) => (
                        <option key={ap} value={ap}>
                          {ap}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 2: ECOMMERCE KIT */}
            {app.slug === "ecommerce-kit" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <KitPlan original={refImage||undefined} plan={plan} onSelect={setTrialSlot} busy={running} canReference={useGuide} />
                {plan.saved.length > 0 && plan.saved.length===ecommerceSlotLabels.length && (
                  <button
                    className="studio-secondary w-full justify-center"
                    onClick={() => {
                      const project = createProject(
                        (product?.name || "商品") + " · 电商套图",
                        plan.saved.map((task, i) => ({
                          id: crypto.randomUUID(),
                          type: "studioNode",
                          position: { x: 100 + 400 * (i % 3), y: 100 + 500 * Math.floor(i / 3) },
                          data: {
                            nodeType: "upload",
                            status: "done",
                            label: task.kit!.slot,
                            outputUrl: task.outputUrl,
                            outputMediaType: "image",
                            generationTaskId: task.id,
                            approved: true,
                          },
                        })),
                      );
                      router.push("/canvas/" + project.id + "#works");
                    }}
                  >
                    将已采纳的 {plan.saved.length} 张送入新画布
                  </button>
                )}
                <div className="font-medium text-[var(--ink-1)]">
                  输出套图内容（共 {ecommerceSlotLabels.length} 张）
                </div>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <input
                    type="checkbox"
                    checked={kitWhiteBg}
                    onChange={(e) => setKitWhiteBg(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div>
                    <div className="font-medium text-[var(--ink-1)]">白底主图 · 1 张</div>
                    <div className="text-meta text-[var(--ink-3)]">去背并重新打光，符合平台主图规范</div>
                  </div>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <input
                    type="checkbox"
                    checked={kitScenes}
                    onChange={(e) => setKitScenes(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div>
                    <div className="font-medium text-[var(--ink-1)]">场景图 · 4 张</div>
                    <div className="text-meta text-[var(--ink-3)]">按商品类目自动匹配高转化使用场景</div>
                  </div>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <input
                    type="checkbox"
                    checked={kitSelling}
                    onChange={(e) => setKitSelling(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div>
                    <div className="font-medium text-[var(--ink-1)]">卖点图 · 4 张</div>
                    <div className="text-meta text-[var(--ink-3)]">自动提取核心卖点生成详情图文卡</div>
                  </div>
                </label>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">发布平台</span>
                    <select
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
                    >
                      {ECOMMERCE_PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">文案语言</span>
                    <select
                      value={copyLanguage}
                      onChange={(e) => setCopyLanguage(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
                    >
                      {COPY_LANGUAGES.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 3: LIGHTING */}
            {app.slug === "lighting" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-1)]">
                  <Sun className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>三光源布光参数</span>
                </div>
                <div className="flex gap-1.5">
                  {lights.map((l) => (
                    <button
                      key={l.id}
                      onClick={() => setSelectedLightId(l.id)}
                      className={`h-7 flex-1 rounded-md text-xs font-medium transition-colors ${
                        selectedLightId === l.id
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>亮度</span>
                    <span className="font-mono tabular-nums">{activeLight.intensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeLight.intensity}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, intensity: Number(e.target.value) } : l
                        )
                      )
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>色温</span>
                    <span className="font-mono tabular-nums">{activeLight.kelvin}K</span>
                  </div>
                  <input
                    type="range"
                    min={2500}
                    max={9000}
                    step={100}
                    value={activeLight.kelvin}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, kelvin: Number(e.target.value) } : l
                        )
                      )
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>环境光强度</span>
                    <span className="font-mono tabular-nums">{ambientIntensity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={ambientIntensity}
                    onChange={(e) => setAmbientIntensity(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[var(--ink-2)]">
                  <span>光源染色</span>
                  <input
                    type="color"
                    value={activeLight.color}
                    onChange={(e) =>
                      setLights((prev) =>
                        prev.map((l) =>
                          l.id === selectedLightId ? { ...l, color: e.target.value } : l
                        )
                      )
                    }
                    className="h-6 w-12 cursor-pointer rounded bg-transparent"
                  />
                </label>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 4: DIRECTOR */}
            {app.slug === "director" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex items-center gap-2 font-medium text-[var(--ink-1)]">
                  <Clapperboard className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>机位与镜头</span>
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>水平环绕</span>
                    <span className="font-mono tabular-nums">{cameraAzimuth}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={cameraAzimuth}
                    onChange={(e) => setCameraAzimuth(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>俯仰角</span>
                    <span className="font-mono tabular-nums">{cameraElevation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={60}
                    value={cameraElevation}
                    onChange={(e) => setCameraElevation(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </label>
                <div className="grid grid-cols-5 gap-1">
                  {["24mm", "35mm", "50mm", "85mm", "135mm"].map((fl) => (
                    <button
                      key={fl}
                      onClick={() => setFocalLength(fl)}
                      className={`h-7 rounded-md font-mono text-xs ${
                        focalLength === fl
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                      }`}
                    >
                      {fl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 5: CHARACTER */}
            {app.slug === "character" && (
              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-1)]">
                  <UserCheck className="h-4 w-4 text-[var(--ink-3)]" strokeWidth={1.5} />
                  <span>输出资产组（共 {charOutputs.length} 组）</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {["立绘", "面部特写", "表情包", "三视图"].map((item) => {
                    const checked = charOutputs.includes(item);
                    return (
                      <button
                        key={item}
                        onClick={() =>
                          setCharOutputs((prev) =>
                            checked
                              ? prev.length > 1
                                ? prev.filter((x) => x !== item)
                                : prev
                              : [...prev, item]
                          )
                        }
                        className={`h-8 rounded-lg border text-xs transition-colors ${
                          checked
                            ? "border-[var(--accent)] bg-[var(--panel-3)] text-[var(--ink-1)]"
                            : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-3)]"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 6: LIPSYNC */}
            {app.slug === "lipsync" && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <label className="block space-y-1">
                  <span className="text-[var(--ink-3)]">口播音色</span>
                  <select
                    value={voicePersona}
                    onChange={(e) => setVoicePersona(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs text-[var(--ink-1)] outline-none"
                  >
                    {VOICE_PERSONAS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-3)]">语速</span>
                  <div className="flex gap-1">
                    {["0.85x", "1.0x", "1.15x", "1.3x"].map((sp) => (
                      <button
                        key={sp}
                        onClick={() => setVoiceSpeed(sp)}
                        className={`h-7 rounded px-2 font-mono text-xs ${
                          voiceSpeed === sp
                            ? "bg-[var(--accent)] text-[var(--on-accent)]"
                            : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                        }`}
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 7: FACE SWAP */}
            {app.slug === "face-swap" && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex justify-between text-[var(--ink-2)]">
                  <span>人像保真度</span>
                  <span className="text-[var(--ink-1)]">
                    {fidelityLevel === 0 ? "更像目标图" : fidelityLevel === 2 ? "更像参考图" : "均衡"}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { v: 0 as const, label: "更像目标图" },
                    { v: 1 as const, label: "均衡" },
                    { v: 2 as const, label: "更像参考图" },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      onClick={() => setFidelityLevel(opt.v)}
                      className={`h-7 rounded-md text-xs font-medium ${
                        fidelityLevel === opt.v
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 8: SUBJECT SWAP */}
            {app.slug === "subject-swap" && (
              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex justify-between text-[var(--ink-2)]">
                  <span>主体光影融合强度</span>
                  <span className="font-mono tabular-nums">{fusionStrength}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={fusionStrength}
                  onChange={(e) => setFusionStrength(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 9: POSTER REMAKE */}
            {app.slug === "poster-remake" && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--ink-1)]">替换海报文案</span>
                  <button
                    onClick={handleAiRewrite}
                    disabled={rewriting}
                    className="flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>{rewriting ? "生成中..." : "AI 帮写"}</span>
                  </button>
                </div>
                <input
                  value={posterTitle}
                  onChange={(e) => setPosterTitle(e.target.value)}
                  placeholder="主标题（例如：焕新 618 旗舰直降）"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
                <input
                  value={posterSelling}
                  onChange={(e) => setPosterSelling(e.target.value)}
                  placeholder="核心卖点副标题"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 10: COLOR GRADE SLIDERS */}
            {app.slug === "color-grade" && (
              <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="font-medium text-[var(--ink-1)]">精细影调微调</div>
                {(
                  [
                    { key: "exposure", label: "曝光", min: 70, max: 135, unit: "%" },
                    { key: "contrast", label: "对比度", min: 70, max: 145, unit: "%" },
                    { key: "saturation", label: "饱和度", min: 0, max: 160, unit: "%" },
                    { key: "warmth", label: "冷暖色温", min: -25, max: 35, unit: "" },
                  ] as const
                ).map((s) => (
                  <label key={s.key} className="block space-y-1">
                    <div className="flex justify-between text-[var(--ink-2)]">
                      <span>{s.label}</span>
                      <span className="font-mono tabular-nums">
                        {colorGrade[s.key]}
                        {s.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      value={colorGrade[s.key]}
                      onChange={(e) =>
                        setColorGrade((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))
                      }
                      className="w-full accent-[var(--accent)]"
                    />
                  </label>
                ))}
              </div>
            )}

            {/* SPECIALIZED INSPECTOR 11: UPSCALE / VIDEO UPSCALE */}
            {(app.slug === "upscale" || app.slug === "video-upscale") && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--ink-2)]">放大倍率</span>
                  <div className="flex gap-1.5">
                    {(["2x", "4x"] as const).map((sc) => (
                      <button
                        key={sc}
                        onClick={() => setUpscaleScale(sc)}
                        className={`h-7 rounded-md px-3 font-mono text-xs ${
                          upscaleScale === sc
                            ? "bg-[var(--accent)] text-[var(--on-accent)]"
                            : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                </div>
                {app.slug === "video-upscale" ? (
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--ink-2)]">目标帧率</span>
                    <div className="flex gap-1.5">
                      {(["30fps", "60fps"] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => setUpscaleFps(f)}
                          className={`h-7 rounded-md px-2.5 font-mono text-xs ${
                            upscaleFps === f
                              ? "bg-[var(--accent)] text-[var(--on-accent)]"
                              : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-between">
                    <span className="text-[var(--ink-2)]">人像五官清晰度修复</span>
                    <input
                      type="checkbox"
                      checked={faceRestore}
                      onChange={(e) => setFaceRestore(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                  </label>
                )}
              </div>
            )}

            {/* Prompt Input */}
            {app.slug !== "poster-remake" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--ink-2)]">
                    {app.slug === "lipsync"
                      ? "口播脚本"
                      : app.slug === "video-edit"
                        ? "一句话编辑指令"
                        : "提示词描述"}
                  </span>
                  <button
                    onClick={handleAiRewrite}
                    disabled={rewriting}
                    className="flex items-center gap-1 text-xs text-[var(--ink-3)] hover:text-[var(--ink-1)] disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>{rewriting ? "AI 帮写中..." : "AI 帮写"}</span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    app.slug === "lipsync"
                      ? "输入 15–30 秒自然口播台词，点击「AI 帮写」可一键扩写"
                      : batchEnabled
                        ? "支持变量语法：耳机在 {灰岩台面|深胡桃木桌} 上"
                        : "描述画面主体、光影、材质或修改要求"
                  }
                  className="w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--panel-2)] p-3 text-base text-[var(--ink-1)] placeholder-[var(--ink-3)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            {/* Video Motion Presets */}
            {app.slug === "video-generate" && (
              <div className="space-y-1.5 text-xs">
                <span className="text-[var(--ink-3)]">运镜控制（单镜头限选 1 种）</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "固定三脚架",
                    "5秒匀速缓推",
                    "5秒缓慢拉出",
                    "90°缓慢环绕",
                    "手持轻微跟拍",
                    "低位缓慢升起",
                    "水平慢摇扫视",
                  ].map(
                    (m) => (
                      <button
                        key={m}
                        onClick={() => setVideoMotion(m)}
                        className={`h-7 rounded-md px-2.5 text-xs ${
                          videoMotion === m
                            ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                            : "bg-[var(--panel-2)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                        }`}
                      >
                        {m}
                      </button>
                    )
                  )}
                </div>
              </div>
            )}

            {/* Models & Core Params */}
            <div className="space-y-3 text-xs">
              <label className="block space-y-1.5">
                <span className="text-[var(--ink-3)]">模型</span>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 font-mono text-xs text-[var(--ink-1)] outline-none"
                >
                  {!modelCatalog.some((m) => m.id === model) && model && (
                    <option value={model}>{model} · 自定义</option>
                  )}
                  {modelCatalog.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} · {m.provider}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[var(--ink-3)]">画幅比例</span>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 font-mono text-xs text-[var(--ink-1)] outline-none"
                  >
                    <option value="1:1">1:1</option>
                    <option value="3:4">3:4</option>
                    <option value="4:5">4:5</option>
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                    <option value="21:9">21:9</option>
                  </select>
                </label>

                {isVideoApp ? (
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">时长</span>
                    <select
                      value={duration}
                      onChange={(e) => setDuration(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 font-mono text-xs text-[var(--ink-1)] outline-none"
                    >
                      <option value="5s">5 秒</option>
                      <option value="10s">10 秒</option>
                    </select>
                  </label>
                ) : (
                  <label className="space-y-1">
                    <span className="text-[var(--ink-3)]">清晰度</span>
                    <select
                      value={clarity}
                      onChange={(e) => setClarity(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 font-mono text-xs text-[var(--ink-1)] outline-none"
                    >
                      <option value="1K">1K 打样</option>
                      <option value="2K">2K 高清</option>
                      <option value="4K">4K 商业</option>
                    </select>
                  </label>
                )}
              </div>

              {!isVideoApp && app.slug !== "ecommerce-kit" && app.slug !== "character" && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[var(--ink-3)]">生成数量</span>
                  <div className="flex gap-1.5">
                    {[1, 2, 4].map((n) => (
                      <button
                        key={n}
                        onClick={() => setCount(n)}
                        className={`h-7 rounded-md px-3 font-mono text-xs tabular-nums ${
                          count === n
                            ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                            : "bg-[var(--panel-3)] text-[var(--ink-2)]"
                        }`}
                      >
                        {n}X
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {app.supportsBatch && app.slug !== "ecommerce-kit" && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-medium text-[var(--ink-1)]">批量模式</div>
                    <div className="text-meta text-[var(--ink-3)]">
                      支持 {"{变体A|变体B}"} 提示词变量并发出图
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={batchEnabled}
                    onChange={(e) => setBatchEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                </label>
              )}

              {needsPortraitConsent && (
                <button
                  type="button"
                  onClick={() => setPortraitAuthorized(!portraitAuthorized)}
                  className={`flex w-full items-start gap-2 rounded-lg border p-2.5 text-left text-meta transition-colors ${
                    portraitAuthorized
                      ? "border-[var(--up)]/30 bg-[var(--up)]/10 text-[var(--up)]"
                      : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)]"
                  }`}
                >
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>我已取得画面中人物的肖像与声音使用授权，并承担相应责任。</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--border)] bg-[var(--rail)] p-3 sm:p-4">
            {kit && plan.remaining.length > 0 && (
              <p className="text-meta text-[var(--ink-2)]">
                整组制作将逐张提交 {plan.remaining.length} 次，遇错停止。已受理的任务无法撤回。
              </p>
            )}
            {kit && (
              <button
                className="studio-secondary w-full justify-center"
                disabled={running || !plan.trial || !refImage || !!(skuId && !product)}
                onClick={() => generateKit(true)}
              >
                先试 1 张 · {plan.trial || "暂无待制作图位"} · 预估 4
              </button>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!running}
                onClick={() => {
                  if (genAbortRef.current) {
                    genAbortRef.current.abort();
                    if (kit) {
                      setResultNote("已停止排队，正在等当前图位的提交结果。");
                      return;
                    }
                    genAbortRef.current = null;
                  }
                  setRunning(false);
                  setResultNote("已手动停止本次渲染提交");
                }}
                title="停止本次生成"
                className={`flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 text-xs font-medium transition-colors ${
                  running
                    ? "border-[var(--down)]/45 bg-[var(--down-soft)] text-[var(--down)] hover:bg-[var(--down)]/20"
                    : "border-[var(--border)] bg-[var(--panel-2)] text-[var(--ink-3)] opacity-40 cursor-not-allowed"
                }`}
              >
                <Square className="h-3 w-3 fill-current" />
                <span>{kit?"停后续":"停止"}</span>
              </button>
              <button
                disabled={running || (kit&&(!refImage||!plan.approvedTrial||!plan.remaining.length||!!(skuId&&!product))) || (needsPortraitConsent && !portraitAuthorized)}
                onClick={handleGenerate}
                className="lf-btn-primary flex min-h-10 flex-1 flex-wrap items-center justify-center gap-x-2 rounded-lg px-2 py-1 text-sm"
              >
                {running && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />}
                <span>
                  {running
                    ? "提交渲染中"
                    : selectedRecipe
                      ? "打开同款流程"
                      : kit
                        ? !plan.approvedTrial?"请先采纳试拍":"制作 " + plan.remaining.length + " 张"
                        : "立即生成"}
                </span>
                {!selectedRecipe && <span className="text-xs tabular-nums">
                  · 预估 {estimatedTotalCredits}
                  {batchEnabled && expandedPreviewCount > 1 ? ` (${expandedPreviewCount} 组)` : ""}
                </span>}
              </button>
            </div>
            {needsPortraitConsent && !portraitAuthorized && (
              <div className="text-center text-meta text-[var(--warn)]">
                请先勾选上方「肖像与声音使用授权」后再发起生成
              </div>
            )}
          </div>
        </aside>

        {/* Center Darkroom Stage */}
        <section className="flex min-w-0 flex-none flex-col items-center bg-[var(--page)] p-4 sm:p-6 lg:flex-1 lg:justify-center-safe lg:overflow-y-auto">
          {kit && resultNote && !results.length && (
            <p role="status" className="mb-4 text-sm">
              {resultNote}
            </p>
          )}
          {activePoll && (
            <div className="mb-4 flex w-full max-w-xl items-center justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--panel-2)] px-4 py-3 text-xs">
              <span className="text-[var(--ink-1)]">{resultNote || "云端视频渲染中"}</span>
              <button
                onClick={() => pollAsyncJob(activePoll)}
                className="flex items-center gap-1.5 rounded-md bg-[var(--panel-3)] px-3 py-1.5 text-xs text-[var(--ink-1)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>刷新进度</span>
              </button>
            </div>
          )}

          {results.length > 0 ? (
            <div className="w-full max-w-4xl space-y-4">
              {resultNote && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--panel-2)] px-4 py-2.5 text-xs text-[var(--ink-2)]">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[var(--up)]" strokeWidth={1.5} />
                    <span>{resultNote}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    {app.slug === "character" && (
                      <button
                        onClick={() => {
                          addBrandKit({
                            name: `专属模特套件 · ${new Date().toLocaleTimeString()}`,
                            scope: "personal",
                            primaryColor: "#12151c",
                            secondaryColor: "#e5a03b",
                            accentColor: "#eef0f6",
                            fontFamily: "HarmonyOS Sans SC",
                            logoText: "MODEL",
                            fixedModelName: "已锁定数字模特",
                            fixedModelImage: results[0].url,
                            forbiddenRules: "保持人物五官、发型与比例严格一致",
                            toneOfVoice: "自然商业质感",
                          });
                          setResultNote("已将此专属模特锁定并存入工作台品牌套件");
                          pushToast("专属模特已存入品牌套件", "success");
                        }}
                        className="flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--on-accent)]"
                      >
                        <Check className="h-3.5 w-3.5" /> 存入品牌套件
                      </button>
                    )}
                    <button
                      onClick={handleResetTask}
                      className="rounded-md border border-[var(--border-strong)] bg-[var(--panel-3)] px-2.5 py-1 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
                    >
                      返回交互舞台
                    </button>
                  </div>
                </div>
              )}

              <div
                className={`grid gap-4 ${
                  results.length === 1
                    ? "grid-cols-1"
                    : results.length >= 4
                      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                      : "grid-cols-1 sm:grid-cols-2"
                }`}
              >
                {results.map((item, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)]"
                  >
                    {item.mediaType === "video" ? (
                      <video src={item.url} controls className="w-full bg-black" />
                    ) : (
                      <img src={item.url} alt={`result-${idx}`} className="w-full object-contain" />
                    )}
                    <div className="flex items-center justify-between border-t border-[var(--border)] px-3.5 py-2.5">
                      <span className="truncate font-mono text-xs text-[var(--ink-3)] tabular-nums">
                        {item.label || `#${idx + 1}`} · {aspectRatio}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={item.url}
                          download={`${app.slug}-${idx + 1}.${item.mediaType === "video" ? "mp4" : "png"}`}
                          title="下载到本地"
                          className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--panel-3)] text-[var(--ink-2)] hover:text-[var(--ink-1)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <button
                          onClick={() => handleSendToCanvas(item.url)}
                          className="flex h-7 items-center gap-1 rounded-md bg-[var(--panel-3)] px-2.5 text-xs text-[var(--ink-1)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--on-accent)]"
                        >
                          <Workflow className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>送入画布</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : app.slug === "lighting" ? (
            <LightingSphereStage
              refImage={refImage}
              lights={lights}
              selectedLightId={selectedLightId}
              ambientIntensity={ambientIntensity}
              onSelectLight={setSelectedLightId}
              onUpdateLights={setLights}
              onChangeAmbient={setAmbientIntensity}
            />
          ) : app.slug === "director" ? (
            <DirectorViewportStage
              refImage={refImage}
              azimuth={cameraAzimuth}
              elevation={cameraElevation}
              focalLength={focalLength}
              subjectType={subjectType}
              cameraMove={cameraMove}
              onChangeAzimuth={setCameraAzimuth}
              onChangeElevation={setCameraElevation}
              onChangeFocalLength={setFocalLength}
              onChangeSubjectType={setSubjectType}
              onChangeCameraMove={setCameraMove}
              onConfirmComposition={handleGenerate}
            />
          ) : app.slug === "region" ? (
            <RegionMaskStage
              imageUrl={refImage}
              sample={app.cover}
              regionMode={regionMode}
              onChangeRegionMode={setRegionMode}
              onLoadSample={() => setRefImage(studioImageUrl(app.cover))}
              onMaskChange={setHasMask}
            />
          ) : app.slug === "video-edit" ? (
            <VideoTimelineStage
              editRange={editRange}
              onChangeEditRange={setEditRange}
              onApplyQuickPreset={(p) => setPrompt(p)}
              bgmPreset={bgmPreset}
              onChangeBgmPreset={setBgmPreset}
              subtitleText={subtitleText}
              onChangeSubtitleText={setSubtitleText}
            />
          ) : app.slug === "color-grade" ? (
            <ColorGradeStage
              refImage={refImage}
              config={colorGrade}
              onChange={(patch) => setColorGrade((prev) => ({ ...prev, ...patch }))}
            />
          ) : app.slug === "video-expand" ? (
            <VideoExpandStage
              refImage={refImage}
              targetRatio={aspectRatio}
              alignment={expandAlignment}
              onChangeAlignment={setExpandAlignment}
            />
          ) : kit && refImage ? (
            <div className="w-full max-w-lg space-y-4 text-center">
              <img
                src={refImage}
                alt={product?.name || "本次商品"}
                className="mx-auto max-h-[42vh] rounded-xl object-contain"
              />
              <h2 className="text-lg font-medium">{product?.name || "本次商品"}</h2>
              <p className="text-xs text-[var(--ink-2)]">
                {[product?.sku, platform, copyLanguage, aspectRatio].filter(Boolean).join(" · ")}
              </p>
              {plan.trial && (
                <div className="space-y-2 text-sm">
                  <strong>试拍 · {plan.trial}</strong>
                  <p className="text-[var(--ink-2)]">{slotDirections[plan.trial]}</p>
                </div>
              )}
              <p className="text-xs text-[var(--ink-2)]">
                已采纳 {plan.saved.length} 张 · 待核对 {plan.review.length} 张 · 处理中 {plan.pending.length} 张 · 待制作{" "}
                {plan.remaining.length} 张
              </p>
            </div>
          ) : (
            <div className="w-full max-w-lg text-center">
              <figure className="relative mb-5 overflow-hidden rounded-xl border border-[var(--border)]">
                <StudioImage image={app.cover} sizes="(min-width: 768px) 510px, 92vw" eager className="aspect-[2/1] w-full object-cover" />
                <figcaption className="absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-meta text-white">应用示例</figcaption>
                {exampleRecipe && <button className="absolute bottom-2 right-2 rounded-md bg-black/75 px-3 py-1.5 text-xs text-white" onClick={() => { setRefImage(studioImageUrl(exampleRecipe.cover)); setChosenTemplate(exampleRecipe); setRemakeOpen(true); }}>用此示例做同款</button>}
              </figure>
              <h2 className="text-lg font-medium text-[var(--ink-1)]">{app.name}</h2>
              <p className="mt-1.5 text-xs text-[var(--ink-3)]">{app.tagline}</p>
              <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                {app.guideSteps.map((step, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs"
                  >
                    <div className="font-mono text-[var(--ink-3)]">0{i + 1}</div>
                    <div className="mt-1.5 leading-relaxed text-[var(--ink-2)]">{step}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right History Rail */}
        <aside className="flex w-full shrink-0 flex-col border-t border-[var(--border)] bg-[var(--bg)] lg:w-[15rem] xl:w-[17rem] lg:border-l lg:border-t-0">
          <div className="border-b border-[var(--border)] px-4 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--ink-1)]">任务记录</span>
              <button
                onClick={handleResetTask}
                className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
              >
                <Plus className="h-3 w-3" />
                <span>新建任务</span>
              </button>
            </div>
            <p className="mt-1 flex items-center gap-1 text-meta text-[var(--ink-3)]">
              <Info className="h-3 w-3 shrink-0" /> {taskRetentionNote}
            </p>
          </div>
          <div className="flex-1 space-y-2.5 p-3.5 lg:overflow-y-auto">
            {appTasks.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--ink-3)]">生成后，这里会出现任务</div>
            ) : (
              appTasks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    if (t.outputUrl) {
                      setResults([{ url: t.outputUrl, mediaType: t.outputMediaType || "image" }]);
                      setResultNote(t.outputText || null);
                    }
                  }}
                  className="w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--panel-2)] text-left transition-colors hover:border-[var(--border-strong)]"
                >
                  {t.outputUrl && t.outputMediaType !== "video" && (
                    <img src={t.outputUrl} alt={t.appName} className="h-24 w-full object-cover" />
                  )}
                  <div className="p-2.5">
                    <div className="line-clamp-1 text-xs text-[var(--ink-1)]">{t.prompt}</div>
                    <div className="mt-1 font-mono text-meta text-[var(--ink-3)] tabular-nums">
                      {new Date(t.createdAt).toLocaleTimeString()} · {t.providerLabel || t.providerMode}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>
      </div>

      <MediaPickerModal
        imagesOnly={kit}
        key={pickerTarget}
        open={pickerTarget !== null}
        initialTab={
          pickerTarget === "primary" &&
          (app.slug === "poster-remake" || app.slug === "video-remake")
            ? "templates"
            : "products"
        }
        allowTemplates={pickerTarget === "primary" && (app.slug === "poster-remake" || app.slug === "video-remake")}
        templateMediaType={app.slug === "video-remake" ? "video" : "image"}
        onClose={() => setPickerTarget(null)}
        onSelect={(picked) => {
          if (pickerTarget === "primary") {
            if (kit) {
              setSkuId(picked.productId ?? null);
              const route =
                "/apps/ecommerce-kit" +
                (picked.productId
                  ? "?product=" + encodeURIComponent(picked.productId)
                  : picked.assetId
                    ? "?asset=" + encodeURIComponent(picked.assetId)
                    : "");
              router.replace(route, { scroll: false });
              if (prompt.trim()) pushToast("已保留手写文案，请核对是否适用新商品", "info");
              setResults([]);
              setResultNote(null);
            }
            setRefImage(picked.url || null);
            const recipe = TEMPLATES.find(t => t.id === picked.templateId) || null;
            setChosenTemplate(recipe);
            if (recipe) setRemakeOpen(true);
          } else {
            setSecondaryImage(picked.url || null);
          }
          if (!kit && picked.description && !prompt.trim()) {
            setPrompt(picked.description);
          }
        }}
      />
      <TemplateRemakeModal template={remakeOpen ? selectedRecipe : null} initialProduct={secondaryImage} initialHeadline={posterTitle} initialSelling={posterSelling} onClose={() => setRemakeOpen(false)} />
    </AppShell>
  );
}

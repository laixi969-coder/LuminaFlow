"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";
import { startDirector } from "@/store/directorSessions";
import { makePlan } from "@/lib/director/plan";
import { productionName } from "@/lib/director/delivery";
import { routeSkills } from "@/lib/director/routing";
import { activity } from "@/lib/operations/activity";
import { studioImageUrl } from "@/data/studioImages";

const examples = [
  {
    key: "poster",
    name: "给春山乌龙改价",
    label: "保留底图，试着把 ¥28 改成 ¥25",
    image: "tea-gift",
    request: "给春山乌龙做一张小红书新品海报，售价28元，交付 PNG 和可编辑 SVG",
  },
  {
    key: "film",
    name: "返修一镜香水广告",
    label: "3 镜 15 秒，点选分镜看返修范围",
    image: "lighting-set",
    request: "拍一条 15 秒香水广告，3 个镜头，每个 5 秒，配旁白、字幕和音乐",
  },
  {
    key: "campaign",
    name: "制作洁面乳上新套图",
    label: "同一张商品图，试排电商主图与竖版封面",
    image: "green-cleanser",
    request: "给晨露洁面乳做 1 张 1:1 电商主图和 1 张 9:16 抖音封面，不要视频",
  },
] as const;

export function ProductionExamples() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const off = useStudioStore.persist.onFinishHydration(() => setReady(true));
    setReady(useStudioStore.persist.hasHydrated());
    return off;
  }, []);
  function open(item: (typeof examples)[number]) {
    setReady(false);
    try {
      const { request } = item;
      const { createProject, activeTeamId } = useStudioStore.getState();
      activity("example", item.key, undefined, activeTeamId);
      const { nodes, edges, director } = makePlan({
        request,
        mode: "preview",
        strategy: "auto",
        selection: routeSkills(request),
        references: [{ name: "内置样品", url: studioImageUrl(item.image), role: "商品外观" }],
      });
      const p = createProject(productionName(director), nodes, edges, director, null);
      void startDirector(p.id);
      router.push("/canvas/" + p.id);
    } catch (e) {
      setReady(true);
      setError(e instanceof Error ? e.message : "未能打开案例");
    }
  }
  return (
    <div className="lf-examples">
      {examples.map((x) => (
        <button key={x.key} disabled={!ready} onClick={() => open(x)}>
          <img src={studioImageUrl(x.image)} alt="" />
          <span>
            <strong>{x.name}</strong>
            <ArrowUpRight size={18} />
          </span>
          <small>{x.label}</small>
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

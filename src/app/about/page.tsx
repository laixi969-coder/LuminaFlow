import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Scan } from "lucide-react";
import { ProductionExamples } from "@/components/ProductionExamples";
import { PosterProof } from "./PosterProof";
import "./about.css";

export const metadata: Metadata = {
  title: "LuminaFlow · 商品海报与商业短片创作",
  description:
    "上传商品图，制作可编辑海报、电商套图和多镜头广告。先在浏览器免费预演，再选择是否接入模型制作。",
};

export default function About() {
  return (
    <main id="main-content" className="lf-about">
      <div className="lf-public-width">
        <header>
          <Link className="lf-word" href="/about">
            <span>
              <Scan strokeWidth={1.7} size={28} />
            </span>
            LuminaFlow
          </Link>
          <nav aria-label="产品导航">
            <a href="#examples">试做案例</a>
            <a href="#delivery">交付与费用</a>
            <Link href="/enterprise">企业服务</Link>
          </nav>
          <Link href="/" className="lf-public-btn">
            进入创作台 <ArrowUpRight size={16} />
          </Link>
        </header>
        <section className="lf-public-lead">
          <div>
            <p className="lf-kicker">电商视觉与商业短片工作室</p>
            <h1>
              用一张商品图，
              <br />
              做好一套<span>上新素材</span>。
            </h1>
            <p>
              告诉 LuminaFlow 你要在哪儿上新。先看海报、套图和广告分镜，再改价签、换镜头，交付可编辑的作品。
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <a href="#examples" className="lf-public-btn">
                免费试做一份 <span>↓</span>
              </a>
              <Link href="/">用自己的商品图 →</Link>
            </div>
            <small>无需密钥即可本地预演，视频用静帧示意。</small>
          </div>
          <PosterProof />
        </section>
        <section id="examples" className="lf-public-section">
          <h2>先改一处，看看效果。</h2>
          <p>选一份内置样稿，在当前浏览器创建项目，试试改稿和打包。</p>
          <ProductionExamples />
        </section>
        <section id="delivery" className="lf-public-section lf-info">
          <h2>
            交付前，
            <br />
            把细节说清楚。
          </h2>
          <div>
            <details open>
              <summary>交付包里有什么？</summary>
              <p>
                客户包只放计划约定的成品。可编辑海报提供 PNG 和带文字层的
                SVG。团队档案另附原始需求、制作计划与验收记录。正式短片按计划交付视频、脚本和字幕。
              </p>
            </details>
            <details>
              <summary>单独改一镜，费用怎么算？</summary>
              <p>
                三镜短片每镜一张关键帧和一段视频，首次制作预计 117
                媒体积分。保留关键帧，只重做一段视频预计增加 28
                分。模型由你配置，文字和视觉评审费用另计，实际费用以供应商账单为准。
              </p>
            </details>
            <details>
              <summary>项目保存在什么地方？</summary>
              <p>
                项目保存在当前设备与浏览器。换设备或清理浏览器前，请从仪表盘备份。选择真实制作时，会把任务需要的内容发送给配置的模型服务。
              </p>
            </details>
            <details>
              <summary>已经会用节点画布？</summary>
              <p>
                打开「工作流」检查每一步的输入与输出，也可以从空白画布开始，自由连线，保存常用的制作方法。
              </p>
            </details>
          </div>
        </section>
        <footer>
          <strong>LuminaFlow</strong>
          <Link href="/learn">学习中心</Link>
          <Link href="/">开始创作 →</Link>
        </footer>
      </div>
    </main>
  );
}

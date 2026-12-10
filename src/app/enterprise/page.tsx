"use client";

import { activity } from "@/lib/operations/activity";
import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Cpu,
  GraduationCap,
  Layers,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { useStudioStore } from "@/store/useStudioStore";

const TRAINING_TRACKS = [
  "平台工作流实战培训",
  "提示词系统性工程培训",
  "商业棚拍与灯光控制培训",
  "电商 AI 套图设计规范培训",
  "AIGC 商业视觉资产沉淀",
  "导演视听语言与分镜运镜",
  "跨境与短视频爆款投流实战",
];

const CUSTOM_SCENARIOS = [
  {
    title: "AI 模特街拍换装与动态走秀",
    audience: "服装与跨境女装出海品牌上新",
    desc: "结合专属数字模特与角色替换工作流，实现多季节穿搭图与 9:16 走秀短视频批量日更。",
  },
  {
    title: "美妆 UGC 口播与质地测评生成",
    audience: "个护美妆品牌的社媒投放与短视频营销",
    desc: "将品牌禁忌词、肤质光影规范与对口型口播封装为企业 Skill，快速赛马测试投流素材。",
  },
  {
    title: "高端空间光影重构与静物运镜",
    audience: "香氛、轻奢日用、3C 数码与车载配件",
    desc: "通过 3D 导演台与三光源球面重打光，无需反复搭建实体棚景即可稳定输出旗舰主视觉。",
  },
  {
    title: "大促动态 KV 与波普定格动画",
    audience: "潮牌、节日礼盒与电商节点大促视觉",
    desc: "基于定制企业模板库与品牌套件，一键替换商品与多语言大促文案，确保全渠道调性统一。",
  },
];

const FAQS = [
  {
    q: "本地私有化部署与云端 API 混合接入如何保障企业数据安全？",
    a: "LuminaFlow 默认采用本地优先架构，商品原图、品牌套件、自定义 Skill 与 API 密钥均留在您的本地或内网环境，您的商业素材不会被用于第三方模型训练。",
  },
  {
    q: "定制化企业服务包含哪些具体交付物？",
    a: "包含：1）专属企业垂直 AI 应用定制；2）将企业商品、品牌色板、固定模特与平台规范封装为可一键调用的专属 Skill；3）企业专属爆款模板库与全员实战培训。",
  },
  {
    q: "是否支持接入企业自有的 ComfyUI 算力集群或私有模型？",
    a: "完全支持。在顶部「API 配置」即可直连内网 ComfyUI 节点集群、火山方舟私有推理接入点、可灵企业通道或任意 OpenAI 兼容网关。",
  },
  {
    q: "团队协作与品牌视觉规范如何统一落地？",
    a: "通过「工作台 → 品牌套件」设定色板、字体、固定模特与禁忌项后，所有成员在主页、画布和 18 个应用中调用生成时均会自动注入统一规范。",
  },
];

export default function EnterprisePage() {
  const { addInquiry, addNotification, inquiries } = useStudioStore();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [needs, setNeeds] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [openFaq, setOpenFaq] = useState<number>(0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !contact.trim()) return;
    addInquiry({
      name: name.trim(),
      contact: contact.trim(),
      company: company.trim() || undefined,
      email: email.trim() || undefined,
      needs: needs.trim() || undefined,
    });
    addNotification({
      title: "企业定制需求已登记",
      body: `已收到 ${company || name} 的定制方案咨询，需求记录已保存在本地工作区。`,
      category: "team",
      linkHref: "/enterprise",
    });
    setName("");
    setContact("");
    setCompany("");
    setEmail("");
    setNeeds("");
    activity("inquiry", "enterprise");
    setSubmitted(true);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-[1200px] space-y-14 px-6 py-10 lg:px-8">
        {/* Hero */}
        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-8 sm:p-12">
          <div className="max-w-2xl space-y-4">
            <span className="inline-flex rounded-md border border-[var(--accent)]/35 bg-[var(--accent)]/10 px-2.5 py-1 text-xs font-medium text-[var(--accent)]">
              企业定制与私有化落地
            </span>
            <h1 className="text-2xl font-medium leading-tight tracking-tight text-[var(--ink-1)] sm:text-3xl">
              专为品牌与电商团队打造的 AI 视觉创意与生产体系
            </h1>
            <p className="text-sm leading-relaxed text-[var(--ink-2)]">
              复刻企业成熟视觉 SOP、定制专属 Skill 与垂直应用、对接内网 ComfyUI 与多厂商模型集群，让团队一键产出符合品牌规范的商品图与营销短片。
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#inquiry-form"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-xs font-medium text-[var(--on-accent)] hover:bg-white"
              >
                <span>预约方案演示</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
              </a>
              <Link
                href="/apps"
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-5 text-xs text-[var(--ink-1)] hover:bg-[var(--panel-3)]"
              >
                <span>体验 18 个内置视觉应用</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Three Pillars */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-6">
            <GraduationCap className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
            <h2 className="mt-3 text-base font-medium text-[var(--ink-1)]">专属企业 AI 视觉培训</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
              从第一张商拍主图到第一条节点工作流，系统化带教设计、运营与短视频团队掌握提示词、布光与视听导演语言。
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {TRAINING_TRACKS.map((t) => (
                <span
                  key={t}
                  className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px] text-[var(--ink-2)]"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-6">
            <Layers className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
            <h2 className="mt-3 text-base font-medium text-[var(--ink-1)]">定制专属 Skill 与品牌模板</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
              将企业的商品档案、品牌色板、固定模特与平台规则封装成 Agent 可一键调用的 Skill 与企业专属模板库，杜绝风格漂移。
            </p>
            <ul className="mt-4 space-y-2 text-xs text-[var(--ink-2)]">
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--up)]" /> 您的素材不参与任何第三方训练
              </li>
              <li className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[var(--up)]" /> 统一调度 50+ 图像、视频与文本模型
              </li>
              <li className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--up)]" /> 多团队空间、角色权限与算力明细管理
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-6">
            <Users className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.5} />
            <h2 className="mt-3 text-base font-medium text-[var(--ink-1)]">专属解决方案架构师陪跑</h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
              针对企业具体业务场景定制单点 AI 应用与 ComfyUI 工作流封装，专人全程对接落地，问题无需层层转达。
            </p>
          </div>
        </section>

        {/* Industry Scenarios */}
        <section className="space-y-4">
          <h2 className="text-lg font-medium text-[var(--ink-1)]">企业定制落地场景示例</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {CUSTOM_SCENARIOS.map((sc) => (
              <div
                key={sc.title}
                className="rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-5"
              >
                <div className="text-xs text-[var(--accent)]">{sc.audience}</div>
                <h3 className="mt-1.5 text-sm font-medium text-[var(--ink-1)]">{sc.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">{sc.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Inquiry Form + FAQ */}
        <section id="inquiry-form" className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-6"
          >
            <div>
              <h2 className="text-base font-medium text-[var(--ink-1)]">登记企业定制需求</h2>
              <p className="mt-1 text-xs text-[var(--ink-3)]">
                填写您的场景与联系方式，系统将生成需求工单记录于本地工作区
              </p>
            </div>
            {submitted && (
              <div className="flex items-center gap-2 rounded-lg border border-[var(--up)]/30 bg-[var(--up)]/10 px-3.5 py-2.5 text-xs text-[var(--up)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>定制需求已提交保存（累计 {inquiries.length} 条记录）</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-[var(--ink-2)]">姓名 *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="您的称呼"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[var(--ink-2)]">联系方式 *</span>
                <input
                  required
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="手机号或微信号"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="text-[var(--ink-2)]">公司名称（选填）</span>
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="品牌或团队名称"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-[var(--ink-2)]">邮箱（选填）</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--ink-2)]">需求说明（选填）</span>
              <textarea
                rows={3}
                value={needs}
                onChange={(e) => setNeeds(e.target.value)}
                placeholder="例如：希望定制服饰换装工作流、接入自有 ComfyUI 集群或开展团队培训"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--ink-1)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <button
              type="submit"
              className="h-10 w-full rounded-lg bg-[var(--accent)] text-xs font-medium text-[var(--on-accent)] hover:bg-white"
            >
              提交定制需求
            </button>
          </form>

          <div className="space-y-3">
            <h2 className="text-base font-medium text-[var(--ink-1)]">常见问题</h2>
            {FAQS.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel-2)]"
                >
                  <button
                    onClick={() => setOpenFaq(open ? -1 : idx)}
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left text-xs font-medium text-[var(--ink-1)]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--ink-3)] transition-transform ${
                        open ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {open && (
                    <div className="border-t border-[var(--border)] px-4 py-3 text-xs leading-relaxed text-[var(--ink-2)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}

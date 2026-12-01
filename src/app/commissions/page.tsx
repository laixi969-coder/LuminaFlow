"use client";
import React, { useState } from "react";
import Link from "next/link";
import { CalendarClock, Pause, Play, Save } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { executeCommission } from "@/components/skills/CommissionClock";
import { useStudioStore } from "@/store/useStudioStore";
import type { DesignCommission } from "@/types/studio";

function nextHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const presets = [
  {
    name: "每周商品上新",
    skill: "shop-gallery",
    details: "根据本期 SKU 清单安排首图、使用场景及详情模块。",
  },
  {
    name: "每日视觉选题",
    skill: "creative-brainstorm",
    details: "用我的项目主题整理三个不同的视觉方向和参考筛选标准。",
  },
  {
    name: "营销节点备稿",
    skill: "promo-system",
    details: "按已确定的活动日期、商品与优惠信息准备主稿和不同渠道尺寸。",
  },
];
export default function CommissionPage() {
  const state = useStudioStore();
  const [pref, setPref] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [skill, setSkill] = useState("shop-gallery");
  const [brand, setBrand] = useState("");
  const [cadence, setCadence] = useState<DesignCommission["cadence"]>("weekly");
  const [due, setDue] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const all = state.getAllSkills();
  function edit(j: DesignCommission) {
    setEditing(j.id);
    setTitle(j.name);
    setSubject(j.subject);
    setDetails(j.details);
    setSkill(j.skillId);
    setBrand(j.brandKitId || "");
    setCadence(j.cadence);
    const d = new Date(j.dueAt);
    setDue(
      new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16),
    );
    document
      .getElementById("commission-form")
      ?.scrollIntoView({ block: "start" });
  }
  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
        <header>
          <h1 className="text-2xl font-semibold">设计委托</h1>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            本机打开 LuminaFlow
            时，到期委托会生成工作流画布。离开期间错过的期次在下次打开时合并为一期。媒体生成由你在画布发起。
          </p>
        </header>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section id="commission-form" className="lf-surface rounded-xl p-5">
            <h2 className="mb-3 text-lg font-medium">
              {editing ? "编辑委托" : "创建委托"}
            </h2>
            <div className="mb-4 flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  className="studio-secondary"
                  key={p.skill}
                  onClick={() => {
                    setTitle(p.name);
                    setSkill(p.skill);
                    setDetails(p.details);
                    setCadence(p === presets[1] ? "daily" : "weekly");
                    setDue(nextHour());
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <form
              className="skill-author space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!title.trim() || !subject.trim() || !details.trim() || !due)
                  return;
                const entry = {
                  name: title.trim(),
                  subject: subject.trim(),
                  details: details.trim(),
                  skillId: skill,
                  brandKitId: brand || null,
                  cadence,
                  dueAt: new Date(due).toISOString(),
                };
                if (editing)
                  useStudioStore.setState((s) => ({
                    commissions: s.commissions.map((j) =>
                      j.id === editing ? { ...j, ...entry } : j,
                    ),
                  }));
                else state.addCommission(entry);
                setTitle("");
                setSubject("");
                setDetails("");
                setDue("");
                setEditing(null);
                state.pushToast("委托已保存", "success");
              }}
            >
              <label>
                委托名称
                <input
                  className="studio-field"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                项目主题
                <input
                  className="studio-field"
                  required
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </label>
              <label>
                制作方法
                <select
                  className="studio-field"
                  value={skill}
                  onChange={(e) => setSkill(e.target.value)}
                >
                  {all.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                每期简报
                <textarea
                  className="studio-field"
                  required
                  maxLength={3500}
                  rows={3}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                />
              </label>
              <label>
                品牌套件
                <select
                  className="studio-field"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                >
                  <option value="">通用</option>
                  {state.brandKits.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-[.7fr_1.3fr] gap-2">
                <label>
                  频率
                  <select
                    aria-label="频率"
                    className="studio-field"
                    value={cadence}
                    onChange={(e) =>
                      setCadence(e.target.value as typeof cadence)
                    }
                  >
                    <option value="once">一次</option>
                    <option value="daily">每天</option>
                    <option value="weekly">每周</option>
                  </select>
                </label>
                <label>
                  本地执行时间
                  <input
                    className="studio-field"
                    type="datetime-local"
                    required
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <button className="lf-btn-primary rounded-lg px-4 py-2 text-sm">
                  保存委托
                </button>
                {editing && (
                  <button
                    className="studio-secondary"
                    type="button"
                    onClick={() => {
                      setEditing(null);
                      setTitle("");
                      setSubject("");
                      setDetails("");
                    }}
                  >
                    取消编辑
                  </button>
                )}
              </div>
            </form>
          </section>
          <div className="space-y-4">
            <section className="lf-surface rounded-xl p-5">
              <h2 className="mb-3 text-lg font-medium">创作偏好</h2>
              <label className="text-xs text-[var(--ink-3)]">
                新简报与画布助手会使用已保存的风格和交付要求。
                <textarea
                  aria-label="创作偏好"
                  className="studio-field mt-2"
                  placeholder="例如，保留材质纹理，先看横版样张，交付文件使用中文名称。"
                  rows={3}
                  maxLength={2000}
                  value={pref ?? state.designPreference}
                  onChange={(e) => setPref(e.target.value)}
                />
              </label>
              <button
                className="studio-secondary mt-3"
                onClick={() => {
                  state.setDesignPreference(pref ?? state.designPreference);
                  setPref(null);
                  state.pushToast("创作偏好已保存", "success");
                }}
              >
                <Save size={14} />
                保存偏好
              </button>
            </section>
            <section className="lf-surface space-y-3 rounded-xl p-5">
              <h2 className="text-lg font-medium">我的委托</h2>
              {!state.commissions.length && (
                <p className="text-sm text-[var(--ink-3)]">
                  还没有委托。可从左侧模板开始。
                </p>
              )}
              {state.commissions.map((j) => (
                <article
                  className="rounded-lg border border-[var(--border-strong)] p-3"
                  key={j.id}
                >
                  <div className="flex justify-between">
                    <h3 className="font-medium">{j.name}</h3>
                    <span className="text-xs text-[var(--ink-3)]">
                      {j.paused
                        ? j.cadence === "once" && j.runs.length
                          ? "已完成"
                          : "已暂停"
                        : "已排期"}
                    </span>
                  </div>
                  <p className="my-2 flex items-center gap-2 text-xs text-[var(--ink-2)]">
                    <CalendarClock size={13} />
                    {new Date(j.dueAt).toLocaleString()} ·{" "}
                    {all.find((s) => s.id === j.skillId)?.name ||
                      "原技能已移除"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="studio-secondary"
                      disabled={
                        working === j.id || !all.some((s) => s.id === j.skillId)
                      }
                      onClick={async () => {
                        setWorking(j.id);
                        try {
                          await executeCommission(j.id, false);
                        } catch {
                          state.pushToast("委托运行失败", "error");
                        } finally {
                          setWorking(null);
                        }
                      }}
                    >
                      <Play size={13} />
                      执行本期
                    </button>
                    <button
                      className="studio-secondary"
                      onClick={() => edit(j)}
                    >
                      编辑
                    </button>
                    <button
                      className="studio-secondary"
                      disabled={!all.some((s) => s.id === j.skillId)}
                      onClick={() => state.pauseCommission(j.id)}
                    >
                      <Pause size={13} />
                      {j.paused ? "恢复" : "暂停"}
                    </button>
                  </div>
                  {j.runs.length > 0 && (
                    <details className="mt-3 text-xs">
                      <summary>运行记录 · {j.runs.length}</summary>
                      {j.runs.map((r) => (
                        <p
                          key={r.projectId}
                          className="mt-2 text-[var(--ink-2)]"
                        >
                          {new Date(r.at).toLocaleString()}　
                          {state.projects.some(
                            (p) => p.id === r.projectId && !p.deleted,
                          ) ? (
                            <Link
                              className="text-[var(--accent)]"
                              href={"/canvas/" + r.projectId}
                            >
                              打开交付画布
                            </Link>
                          ) : (
                            "画布已移除"
                          )}
                        </p>
                      ))}
                    </details>
                  )}
                </article>
              ))}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

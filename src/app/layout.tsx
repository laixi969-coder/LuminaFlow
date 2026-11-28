import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LuminaFlow · AI 视觉画布与商业创作工作台",
  description:
    "面向电商视觉与商业短片团队的本地优先 AI 节点画布、18 个垂直视觉应用、品牌套件与渐进式 Skill 创作平台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--ink-1)]">
        {children}
      </body>
    </html>
  );
}

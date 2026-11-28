import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LuminaFlow — AI 视觉画布 · Skill 创作平台",
  description:
    "本地可运行的 AI 节点画布、16 合一视觉应用市场、品牌套件与渐进式 Skill Agent 创作平台",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="antialiased selection:bg-[#2b7fff]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}

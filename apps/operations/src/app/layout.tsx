import type { ReactNode } from "react";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "LuminaFlow · 运营后台", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import Operations from "./Operations";
import "./operations.css";

export const metadata: Metadata = { title: "运营看板 · LuminaFlow", robots: { index: false, follow: false } };
export default function Page() {
  return <Operations />;
}

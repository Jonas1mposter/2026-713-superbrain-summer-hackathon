import type { Metadata, Viewport } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";
import GuidedTour from "@/components/GuidedTour";
import ResetTourButton from "@/components/ResetTourButton";

export const metadata: Metadata = {
  title: "星芽 — 发现孩子的独特光芒",
  description: "不是评估，不是诊断。只是一个帮助家长发现孩子身上独特可能性的温暖工具。",
  keywords: ["自闭症", "孤独症", "特殊儿童", "天赋发现", "才艺", "神经多样性", "家长工具"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-stone-50 overflow-x-hidden">
        <GuidedTour />
        <Navbar />
        <main className="flex-1 w-full overflow-x-hidden">{children}</main>
        <footer className="text-center py-6 text-xs text-stone-400 border-t border-stone-100 px-4">
          <p>星芽 · 每个孩子都有自己的光芒</p>
          <p className="mt-1">本工具不提供医疗诊断，AI 分析仅供参考。如有疑问请咨询专业人士。</p>
          <ResetTourButton />
        </footer>
      </body>
    </html>
  );
}

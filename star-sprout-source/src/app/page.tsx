'use client';

import Link from 'next/link';
import { BookOpen, Lightbulb, Sparkles, ArrowRight } from 'lucide-react';

export default function HomePage() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-12 sm:py-20">
      {/* Hero */}
      <section className="text-center mb-16">
        <h1 className="text-3xl sm:text-5xl font-bold text-stone-900 mb-4">
          发现孩子的<span className="text-amber-600">独特光芒</span>
        </h1>

        <p className="text-lg text-stone-500 max-w-md mx-auto mb-6">
          记录日常中一闪而过的微光，AI 帮你看那些容易被忽略的可能性。
        </p>

        <div className="bg-sky-50 rounded-2xl border border-sky-100 p-4 max-w-md mx-auto mb-8 text-left">
          <p className="text-sm text-sky-700 leading-relaxed">
            <span className="font-bold">💡 如何使用：</span>
            在「观察日记」写孩子的日常瞬间 → AI 自动分析 → 去「可能性地图」看轮廓浮现。
            「守望」社区需要手机号登录（登录后数据云端保存），其余模块无需登录即可使用。
          </p>
        </div>

        <div className="flex items-center justify-center gap-3">
          <Link
            href="/diary"
            className="flex items-center gap-2 px-6 py-3 bg-amber-500 text-white rounded-full font-medium
                       hover:bg-amber-600 active:scale-95 transition-all"
          >
            <BookOpen className="w-5 h-5" />
            开始记录
          </Link>
          <Link
            href="/insights"
            className="flex items-center gap-2 px-6 py-3 bg-white text-stone-600 rounded-full font-medium
                       border border-stone-200 hover:border-amber-200 hover:text-amber-700 transition-all"
          >
            <Lightbulb className="w-5 h-5" />
            查看示例
          </Link>
        </div>
      </section>

      {/* 三步 */}
      <section className="grid sm:grid-cols-3 gap-4 mb-16">
        {[
          { icon: BookOpen, title: '记录', desc: '写下来就好，不需要专业术语。', color: 'bg-blue-50 border-blue-100 text-blue-700' },
          { icon: Sparkles, title: '发现', desc: 'AI 识别可能的能力线索，不是诊断。', color: 'bg-amber-50 border-amber-100 text-amber-700' },
          { icon: Lightbulb, title: '浮现', desc: '轮廓慢慢呈现，没有分数，只有方向。', color: 'bg-green-50 border-green-100 text-green-700' },
        ].map(({ icon: Icon, title, desc, color }, i) => (
          <div key={i} className={`${color} rounded-2xl border p-5`}>
            <Icon className="w-6 h-6 mb-2 opacity-70" />
            <h3 className="font-bold mb-1">{title}</h3>
            <p className="text-sm opacity-75">{desc}</p>
          </div>
        ))}
      </section>

      {/* CTA */}
      <section className="text-center p-8 bg-amber-50 rounded-3xl border border-amber-100">
        <h2 className="text-xl font-bold text-amber-900 mb-2">每个孩子都有自己的光芒</h2>
        <p className="text-amber-700 mb-6">不是"哪里有问题"，而是"有什么在生长"。</p>
        <Link
          href="/diary"
          className="inline-flex items-center gap-2 px-6 py-3 bg-amber-500 text-white rounded-full font-bold
                     hover:bg-amber-600 active:scale-95 transition-all"
        >
          开始记录
          <ArrowRight className="w-5 h-5" />
        </Link>
      </section>
    </div>
  );
}

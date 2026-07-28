'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Lightbulb, Sparkles, ArrowRight } from 'lucide-react';
import type { Observation } from '@/types';
import { formatDate } from '@/lib/storage';

interface ObservationCardProps {
  observation: Observation;
}

export default function ObservationCard({ observation }: ObservationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const analysis = observation.aiAnalysis;

  return (
    <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden
                    hover:border-amber-200 transition-colors shadow-sm">
      {/* 观察内容 */}
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-stone-700 leading-relaxed flex-1">
            {observation.content}
          </p>
          <span className="text-xs text-stone-400 whitespace-nowrap pt-1">
            {formatDate(observation.createdAt)}
          </span>
        </div>

        {/* 分析中状态 */}
        {observation.isAnalyzing && (
          <div className="mt-3 flex items-center gap-2 text-amber-600 text-sm">
            <Sparkles className="w-4 h-4 animate-pulse" />
            <span>AI 正在分析这段观察…</span>
          </div>
        )}
      </div>

      {/* AI 分析结果 */}
      {analysis && !observation.isAnalyzing && (
        <div className="border-t border-stone-100 bg-gradient-to-b from-amber-50/50 to-white">
          <button
            onClick={() => setExpanded(!expanded)}
            className="w-full flex items-center justify-between px-5 py-3 text-sm text-amber-800
                       hover:bg-amber-50/50 transition-colors"
            type="button"
          >
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4" />
              <span className="font-medium">AI 发现了 {analysis.patterns.length} 个值得注意的线索</span>
            </div>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {expanded && (
            <div className="px-5 pb-5 space-y-4">
              {/* Caveat 横幅 — 放在最前面 */}
              {analysis.caveat && (
                <div className="flex items-start gap-2 p-2.5 bg-amber-50/80 rounded-lg border border-amber-100">
                  <span className="text-sm shrink-0">⚠️</span>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    {analysis.caveat}
                  </p>
                </div>
              )}

              {/* 模式线索 */}
              {analysis.patterns.map((pattern, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className={`inline-block w-2 h-2 rounded-full ${
                      pattern.confidence === 'strong' ? 'bg-amber-500' :
                      pattern.confidence === 'noticeable' ? 'bg-amber-300' :
                      'bg-amber-200'
                    }`} />
                    <h4 className="font-medium text-stone-800">{pattern.title}</h4>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-500">
                      {pattern.confidence === 'strong' ? '较明显' :
                       pattern.confidence === 'noticeable' ? '可注意' : '微光'}
                    </span>
                  </div>
                  <p className="text-sm text-stone-600 ml-4">{pattern.description}</p>
                  {pattern.relatedAbilities.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap ml-4 mt-1">
                      {pattern.relatedAbilities.map(a => (
                        <span key={a} className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full">
                          {a}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {/* 可能性方向 */}
              {analysis.possibilities.length > 0 && (
                <div className="pt-3 border-t border-stone-100">
                  <h4 className="text-sm font-medium text-stone-500 mb-2">值得尝试的方向</h4>
                  {analysis.possibilities.map((p, i) => (
                    <div key={i} className="bg-white rounded-xl border border-amber-100 p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xl">{p.domainIcon}</span>
                        <div>
                          <span className="font-medium text-stone-800">{p.title}</span>
                          <span className="text-xs text-stone-400 ml-2">{p.domain}</span>
                        </div>
                      </div>
                      <p className="text-sm text-stone-600">{p.description}</p>
                      <div>
                        <span className="text-xs font-medium text-amber-700">本周可以试试：</span>
                        <ul className="mt-1 space-y-0.5">
                          {p.tryThese.map((t, j) => (
                            <li key={j} className="text-sm text-stone-600 flex items-start gap-1.5">
                              <ArrowRight className="w-3 h-3 text-amber-400 mt-1 shrink-0" />
                              {t}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 相似案例 */}
              {analysis.similarGlimmers.length > 0 && (
                <div className="pt-3 border-t border-stone-100">
                  <h4 className="text-sm font-medium text-stone-500 mb-2">相似的微光</h4>
                  {analysis.similarGlimmers.map((c, i) => (
                    <div key={i} className="bg-stone-50 rounded-lg p-3 text-sm">
                      <p className="text-stone-700">{c.description}</p>
                      {c.source && (
                        <p className="text-xs text-stone-400 mt-1">— {c.source}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 反思问题 */}
              <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
                <p className="text-sm text-amber-800">
                  <span className="font-medium">💭 下次可以留意：</span>
                  {analysis.reflectiveQuestion}
                </p>
              </div>

              {/* 总结 */}
              <p className="text-sm text-stone-600 italic leading-relaxed pt-1 border-t border-stone-100">
                {analysis.summary}
              </p>

              {/* 重要提醒 */}
              <div className="mt-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                <p className="text-xs text-stone-500 leading-relaxed">
                  <span className="font-medium text-stone-600">⚠️ 请记住：</span>
                  以上所有分析都只是<span className="font-medium">可能性线索</span>，不是诊断，不是定论。
                  孩子的兴趣和天赋会随着时间变化。AI 的"发现"可能是对的，也可能是错的。
                  <span className="font-medium">最后的判断，永远在你和孩子的真实互动里。</span>
                  如果某个方向孩子不感兴趣——那也没关系，这只是一次探索，不是一个任务。
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

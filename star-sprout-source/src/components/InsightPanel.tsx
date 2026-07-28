'use client';

import { useState, useEffect } from 'react';
import { Lightbulb, Compass, Target, TrendingUp } from 'lucide-react';
import type { Observation, TalentDimension } from '@/types';
import { computeTalentRadar } from '@/lib/storage';
import TalentRadar from './TalentRadar';

interface InsightPanelProps {
  observations: Observation[];
}

export default function InsightPanel({ observations }: InsightPanelProps) {
  const [dimensions, setDimensions] = useState<TalentDimension[]>([]);
  const [activeTab, setActiveTab] = useState<'radar' | 'themes' | 'steps'>('radar');

  useEffect(() => {
    setDimensions(computeTalentRadar());
  }, [observations]);

  const analyzedObs = observations.filter(o => o.aiAnalysis && !o.isAnalyzing);

  // 提取所有 pattern
  const allPatterns = analyzedObs.flatMap(o => o.aiAnalysis?.patterns ?? []);

  // 按相关能力分组统计
  const abilityCount: Record<string, number> = {};
  allPatterns.forEach(p => {
    p.relatedAbilities.forEach(a => {
      abilityCount[a] = (abilityCount[a] || 0) + 1;
    });
  });

  // 排序
  const topAbilities = Object.entries(abilityCount)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8);

  // 提取所有 possibilities
  const allPossibilities = analyzedObs.flatMap(o =>
    o.aiAnalysis?.possibilities ?? []
  );

  // 提取所有 tryThese
  const allTryThese = allPossibilities.flatMap(p => p.tryThese);

  // 提取反思问题
  const allQuestions = analyzedObs
    .map(o => o.aiAnalysis?.reflectiveQuestion)
    .filter(Boolean) as string[];

  // 总结
  const summaries = analyzedObs
    .map(o => o.aiAnalysis?.summary)
    .filter(Boolean) as string[];

  const tabs = [
    { key: 'radar' as const, label: '才艺轮廓', icon: Compass },
    { key: 'themes' as const, label: '浮现的主题', icon: TrendingUp },
    { key: 'steps' as const, label: '下一步', icon: Target },
  ];

  return (
    <div className="space-y-6">
      {/* Tab 切换 */}
      <div className="flex bg-stone-100 rounded-xl p-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === key
                ? 'bg-white text-amber-800 shadow-sm'
                : 'text-stone-500 hover:text-stone-700'
            }`}
            type="button"
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* 雷达图 */}
      {activeTab === 'radar' && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <TalentRadar dimensions={dimensions} />

          {/* 维度列表 */}
          <div className="mt-6 space-y-2">
            <h4 className="text-sm font-medium text-stone-500 mb-3">维度详情</h4>
            {dimensions
              .filter(d => d.score > 0)
              .sort((a, b) => b.score - a.score)
              .map(d => (
                <div key={d.key} className="flex items-center gap-3">
                  <div className="w-20 text-sm text-stone-700 truncate">{d.name}</div>
                  <div className="flex-1 h-2 bg-stone-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-300 to-amber-500 rounded-full transition-all duration-500"
                      style={{ width: `${d.score}%` }}
                    />
                  </div>
                  <span className="text-xs text-stone-400 w-8 text-right">{d.score}</span>
                </div>
              ))}
          </div>

          {/* 雷达图提醒 */}
          <div className="mt-4 p-3 bg-stone-50 rounded-xl border border-stone-200">
            <p className="text-xs text-stone-500 leading-relaxed">
              <span className="font-medium text-stone-600">⚠️ 关于这些分数：</span>
              分数高低只反映你在观察日记中<span className="font-medium">记录到的频率</span>，
              不等于孩子的实际能力高低。一个维度分数低，可能只是你还没有从这个角度观察过。
              这个轮廓会随着更多记录而变化——它不是孩子的"测评结果"，只是你的"观察足迹"。
            </p>
          </div>
        </div>
      )}

      {/* 浮现的主题 */}
      {activeTab === 'themes' && (
        <div className="space-y-4">
          {/* 高频能力标签 */}
          {topAbilities.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h4 className="text-sm font-medium text-stone-500 mb-3 flex items-center gap-2">
                <TrendingUp className="w-4 h-4" />
                反复出现的才能线索
              </h4>
              <div className="flex flex-wrap gap-2">
                {topAbilities.map(([name, count]) => (
                  <span
                    key={name}
                    className="px-3 py-1.5 bg-amber-50 text-amber-800 rounded-full text-sm border border-amber-100"
                  >
                    {name}
                    <span className="text-amber-400 text-xs ml-1">×{count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Pattern 汇总 */}
          {allPatterns.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h4 className="text-sm font-medium text-stone-500 mb-3">观察到的模式线索</h4>
              <div className="space-y-3">
                {allPatterns.map((p, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 bg-stone-50 rounded-xl">
                    <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-stone-800 text-sm">{p.title}</p>
                      <p className="text-stone-500 text-xs mt-0.5">{p.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 综合总结 */}
          {summaries.length > 0 && (
            <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl border border-amber-100 p-5">
              <h4 className="text-sm font-medium text-amber-800 mb-2">✨ 孩子的独特轮廓</h4>
              <p className="text-amber-900 text-sm leading-relaxed italic">
                {summaries[summaries.length - 1]}
              </p>
            </div>
          )}

          {analyzedObs.length === 0 && (
            <div className="text-center py-12 text-stone-400">
              <Lightbulb className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>还没有分析数据。去记录第一条观察吧。</p>
            </div>
          )}
        </div>
      )}

      {/* 下一步行动 */}
      {activeTab === 'steps' && (
        <div className="space-y-4">
          {/* 可以尝试的行动 */}
          {allTryThese.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h4 className="text-sm font-medium text-stone-500 mb-3 flex items-center gap-2">
                <Target className="w-4 h-4" />
                本周可以尝试
              </h4>
              <div className="space-y-2">
                {allTryThese.slice(0, 8).map((step, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 p-3 bg-green-50 rounded-xl border border-green-100"
                  >
                    <span className="flex items-center justify-center w-6 h-6 rounded-full bg-green-200 text-green-700 text-xs font-bold shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <p className="text-sm text-green-800">{step}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 反思问题 */}
          {allQuestions.length > 0 && (
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <h4 className="text-sm font-medium text-stone-500 mb-3">💭 带着这些问题继续观察</h4>
              <div className="space-y-2">
                {allQuestions.slice(0, 5).map((q, i) => (
                  <div key={i} className="p-3 bg-stone-50 rounded-xl">
                    <p className="text-sm text-stone-700">{q}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {allTryThese.length === 0 && (
            <div className="text-center py-12 text-stone-400">
              <Compass className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>记录更多观察后，AI 会给出具体的尝试建议。</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

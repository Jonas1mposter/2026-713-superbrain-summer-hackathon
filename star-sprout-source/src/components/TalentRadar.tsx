'use client';

import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type { TalentDimension } from '@/types';

interface TalentRadarProps {
  dimensions: TalentDimension[];
}

// 自定义 Tooltip
function CustomTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: TalentDimension }> }) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-white rounded-xl shadow-lg border border-stone-200 p-3 text-sm max-w-[200px]">
      <p className="font-medium text-stone-800">{d.name}</p>
      <p className="text-stone-500 text-xs mt-0.5">{d.description}</p>
      <p className="text-amber-600 text-xs mt-1">
        基于 {d.observationCount} 次观察
      </p>
    </div>
  );
}

// 自定义角度轴标签
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function renderPolarAngleAxisLabel(props: any) {
  const { payload, x, y, cx } = props;
  if (!payload) return null;
  return (
    <text
      x={x}
      y={y}
      textAnchor={x && cx ? (Number(x) > Number(cx) ? 'start' : 'end') : 'middle'}
      fill="#78716c"
      fontSize={12}
      fontWeight={500}
      dominantBaseline="central"
    >
      {payload.value}
    </text>
  );
}

export default function TalentRadar({ dimensions }: TalentRadarProps) {
  // 如果没有任何数据，显示空状态
  const hasData = dimensions.some(d => d.score > 0);

  if (!hasData) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <span className="text-4xl mb-3">🌌</span>
        <p className="text-stone-500 font-medium">才艺轮廓尚未浮现</p>
        <p className="text-stone-400 text-sm mt-1 max-w-xs">
          记录更多观察后，这里会慢慢呈现属于孩子的独特轮廓。
        </p>
      </div>
    );
  }

  const chartData = dimensions.map(d => ({
    ...d,
    // 确保最小可见值
    score: Math.max(d.score, 5),
  }));

  return (
    <div className="w-full aspect-square max-w-md mx-auto">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={chartData} margin={{ top: 10, right: 20, bottom: 10, left: 20 }}>
          <PolarGrid stroke="#e7e5e4" strokeDasharray="3 3" />
          <PolarAngleAxis
            dataKey="name"
            tick={renderPolarAngleAxisLabel}
            tickLine={false}
          />
          <PolarRadiusAxis
            angle={90}
            domain={[0, 100]}
            tick={false}
            axisLine={false}
          />
          <Tooltip content={<CustomTooltip />} />
          <Radar
            name="能力倾向"
            dataKey="score"
            stroke="#d97706"
            fill="#f59e0b"
            fillOpacity={0.25}
            strokeWidth={2}
          />
        </RadarChart>
      </ResponsiveContainer>
      <p className="text-xs text-stone-400 text-center mt-2">
        ⚡ 这不是评估，是观察的累积。轮廓会随着更多记录而变化。
      </p>
    </div>
  );
}

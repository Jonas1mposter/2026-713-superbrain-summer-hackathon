'use client';
// ===== SparkTip — 模块内交互触发微提示 =====
// 每个 tip 只出现一次，存储到 localStorage 避免重复弹出

import { useState, useEffect } from 'react';
import { X, Sparkles } from 'lucide-react';

const TIPS_KEY = 'star-sprout-spark-tips';

function hasSeen(tipId: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const seen = JSON.parse(localStorage.getItem(TIPS_KEY) || '[]') as string[];
    return seen.includes(tipId);
  } catch { return false; }
}

function markSeen(tipId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const seen = JSON.parse(localStorage.getItem(TIPS_KEY) || '[]') as string[];
    if (!seen.includes(tipId)) {
      seen.push(tipId);
      localStorage.setItem(TIPS_KEY, JSON.stringify(seen));
    }
  } catch { /* ignore */ }
}

export function resetAllTips(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TIPS_KEY);
}

interface SparkTipProps {
  tipId: string;
  title?: string;
  desc: string;
  example?: string;
  trigger: boolean;        // 何时显示（外部控制触发条件）
  position?: 'top' | 'bottom';
  autoDismiss?: number;     // ms，默认 10000
  onDismiss?: () => void;
}

export default function SparkTip({
  tipId, title, desc, example, trigger, position = 'bottom', autoDismiss = 10000, onDismiss,
}: SparkTipProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!trigger || hasSeen(tipId)) return;

    // 延迟一小会儿再显示，让页面布局先稳定
    const showTimer = setTimeout(() => setVisible(true), 400);
    return () => clearTimeout(showTimer);
  }, [trigger, tipId]);

  useEffect(() => {
    if (!visible) return;
    const dismissTimer = setTimeout(() => handleDismiss(), autoDismiss);
    return () => clearTimeout(dismissTimer);
  }, [visible]);

  const handleDismiss = () => {
    setVisible(false);
    markSeen(tipId);
    onDismiss?.();
  };

  if (!visible) return null;

  return (
    <div
      className={`relative w-full bg-gradient-to-r from-amber-50 to-yellow-50 rounded-2xl border-2 border-amber-300 p-4 mb-4 animate-spark-in ${
        position === 'top' ? 'order-first' : ''
      }`}
      role="alert"
    >
      {/* 脉冲小点 */}
      <div className="absolute -top-1.5 -right-1.5">
        <span className="relative flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500" />
        </span>
      </div>

      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span className="text-xs font-bold text-amber-700">
              {title || '✨ 星火提示'}
            </span>
          </div>
          <p className="text-sm text-stone-700 leading-relaxed">{desc}</p>
          {example && (
            <div className="mt-2 bg-white/70 rounded-lg px-3 py-2 border border-amber-100">
              <p className="text-xs text-stone-500 italic">
                📝 例如：<span className="text-stone-600 not-italic">{example}</span>
              </p>
            </div>
          )}
        </div>
        <button
          onClick={handleDismiss}
          className="ml-3 p-1 text-amber-400 hover:text-amber-600 shrink-0 transition-colors"
          type="button" title="知道了"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <style jsx>{`
        @keyframes spark-in {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-spark-in { animation: spark-in 0.4s ease-out; }
      `}</style>
    </div>
  );
}

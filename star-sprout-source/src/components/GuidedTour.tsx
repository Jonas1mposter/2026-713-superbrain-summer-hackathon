'use client';

import { useState, useEffect } from 'react';
import { X, ChevronRight, ChevronLeft, Sparkles, BookOpen, Lightbulb, Heart, Users } from 'lucide-react';

const TOUR_KEY = 'star-sprout-tour-done';

interface TourStep {
  target: string;       // CSS selector for the target element
  title: string;
  desc: string;
  icon: React.ElementType;
  position: 'top' | 'bottom' | 'left' | 'right';
  xOffset?: number;
  yOffset?: number;
}

const STEPS: TourStep[] = [
  {
    target: 'nav a[href="/"]',
    title: '🏠 首页',
    desc: '了解星芽的核心理念——不是"哪里有问题"，而是"有什么在生长"。从这里开始了解整个平台。',
    icon: Sparkles,
    position: 'bottom',
  },
  {
    target: 'nav a[href="/diary"]',
    title: '📝 观察日记',
    desc: '像写日记一样记录孩子让你心头一动的瞬间。AI 会帮你发现其中蕴藏的能力线索。无需登录。',
    icon: BookOpen,
    position: 'bottom',
  },
  {
    target: 'nav a[href="/insights"]',
    title: '🗺️ 可能性地图',
    desc: '十条维度的雷达图，随着你的观察记录慢慢浮现出孩子独特的轮廓。轮廓本身比分数重要。',
    icon: Lightbulb,
    position: 'bottom',
  },
  {
    target: 'nav a[href="/xingyu"]',
    title: '💜 星语',
    desc: '专为深度自闭症儿童设计——微光日记、感官地图、连接解码器、好好的一天。一个眼神就是他们的语言。',
    icon: Heart,
    position: 'bottom',
  },
  {
    target: 'nav a[href="/community"]',
    title: '🤝 守望社区',
    desc: '手机号登录后找到身边同行者——附近家庭、分享广场、好友私聊。登录后的数据会云端保存，换设备也能找回。',
    icon: Users,
    position: 'bottom',
  },
];

export default function GuidedTour() {
  const [step, setStep] = useState(-1); // -1 = 未开始, 0..n-1 = tour 中, n = 结束
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    // 检查是否首次访问
    const done = localStorage.getItem(TOUR_KEY);
    if (done) return;

    // 延迟启动，让页面先渲染
    const timer = setTimeout(() => setStep(0), 800);
    return () => clearTimeout(timer);
  }, []);

  // 每次 step 变化时计算目标元素位置
  useEffect(() => {
    if (step < 0 || step >= STEPS.length) { setRect(null); return; }
    const el = document.querySelector(STEPS[step].target);
    if (el) {
      const r = el.getBoundingClientRect();
      // 如果不是导航链接，尝试通过 data-tour 属性找
      setRect(r);
    } else {
      setRect(null);
    }
  }, [step]);

  const finish = () => {
    localStorage.setItem(TOUR_KEY, '1');
    setStep(-1);
    setRect(null);
  };

  const next = () => {
    if (step + 1 >= STEPS.length) finish();
    else setStep(s => s + 1);
  };

  const prev = () => {
    if (step <= 0) setStep(0);
    else setStep(s => s - 1);
  };

  if (step < 0 || step >= STEPS.length) return null;

  const currentStep = STEPS[step];
  const Icon = currentStep.icon;
  const isLast = step === STEPS.length - 1;

  // 移动端和桌面端两种定位策略
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  let posStyle: React.CSSProperties;
  if (rect) {
    if (isMobile) {
      // 移动端：卡片放在屏幕顶部，居中
      posStyle = { top: '2%', left: '50%', transform: 'translateX(-50%)' };
    } else {
      posStyle = {
        top: currentStep.position === 'top' ? rect.top - 16 : rect.bottom + 8,
        left: Math.max(16, Math.min(rect.left + rect.width / 2 - 160, window.innerWidth - 340)),
      };
    }
  } else {
    posStyle = { top: '40%', left: '50%', transform: 'translate(-50%, -50%)' };
  }

  return (
    <>
      {/* 半透明遮罩 */}
      <div
        style={{
          position: 'fixed', inset: 0, zIndex: 9998,
          background: rect && !isMobile
            ? `radial-gradient(circle at ${rect.left + rect.width/2}px ${rect.top + rect.height/2}px, transparent 60px, rgba(0,0,0,0.55) 120px)`
            : 'rgba(0,0,0,0.45)',
        }}
        onClick={(e) => { e.stopPropagation(); }}
      />

      {/* 高亮框（仅桌面端，移动端导航栏太小不适合高亮） */}
      {rect && !isMobile && (
        <div
          style={{
            position: 'fixed',
            left: rect.left - 6, top: rect.top - 6,
            width: rect.width + 12, height: rect.height + 12,
            borderRadius: 12,
            border: '3px solid #f59e0b',
            boxShadow: '0 0 16px rgba(245,158,11,0.5), 0 0 4px rgba(245,158,11,0.8)',
            zIndex: 9998, pointerEvents: 'none',
            animation: 'pulse-border 1.2s ease-in-out infinite',
          }}
        />
      )}

      {/* 提示卡片 */}
      <div
        style={{
          position: 'fixed', zIndex: 9999,
          width: isMobile ? '92vw' : 320,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: isMobile ? '70vh' : '80vh',
          overflowY: 'auto',
          ...posStyle,
        }}
        className="bg-white rounded-2xl shadow-2xl border border-amber-200 p-4 sm:p-5"
      >
        {/* 步骤计数 */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-amber-500" />
            <span className="text-xs font-medium text-amber-600">
              {step + 1} / {STEPS.length}
            </span>
          </div>
          <button onClick={finish} className="text-stone-300 hover:text-stone-500 transition-colors" type="button">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 进度条 */}
        <div className="h-1 bg-stone-100 rounded-full mb-3">
          <div
            className="h-full bg-amber-400 rounded-full transition-all duration-300"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>

        <h3 className="font-bold text-stone-800 mb-1">{currentStep.title}</h3>
        <p className="text-sm text-stone-500 leading-relaxed mb-4">{currentStep.desc}</p>

        <div className="flex items-center justify-between">
          <button
            onClick={prev}
            disabled={step === 0}
            className="flex items-center gap-1 text-xs text-stone-400 hover:text-stone-600 disabled:opacity-30 transition-colors"
            type="button"
          >
            <ChevronLeft className="w-3.5 h-3.5" />上一步
          </button>

          <button
            onClick={next}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 text-white rounded-full text-sm font-medium hover:bg-amber-600 transition-colors"
            type="button"
          >
            {isLast ? '🎉 开始使用' : '下一步'}
            {!isLast && <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <style jsx global>{`
        @keyframes pulse-border {
          0%, 100% { box-shadow: 0 0 16px rgba(245,158,11,0.5), 0 0 4px rgba(245,158,11,0.8); }
          50% { box-shadow: 0 0 28px rgba(245,158,11,0.8), 0 0 8px rgba(245,158,11,1); }
        }
      `}</style>
    </>
  );
}

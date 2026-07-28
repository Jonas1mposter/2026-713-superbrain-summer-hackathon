'use client';

import { useState } from 'react';
import { Sparkles, Brain, MessageCircle, CalendarHeart } from 'lucide-react';
import GlimmerJournal from '@/components/xingyu/GlimmerJournal';
import SensoryMap from '@/components/xingyu/SensoryMap';
import ConnectionDecoder from '@/components/xingyu/ConnectionDecoder';
import GoodDayTracker from '@/components/xingyu/GoodDayTracker';

type Tab = 'glimmers' | 'sensory' | 'decoder' | 'goodday';

const tabs: { key: Tab; label: string; emoji: string; desc: string; icon: React.ElementType; color: string }[] = [
  { key: 'glimmers', label: '微光日记', emoji: '💜', desc: '记录微小的连接瞬间', icon: Sparkles, color: 'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100' },
  { key: 'sensory', label: '感官地图', emoji: '🧠', desc: '理解孩子的感官世界', icon: Brain, color: 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100' },
  { key: 'decoder', label: '连接解码器', emoji: '🔍', desc: '解读孩子的行为语言', icon: MessageCircle, color: 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100' },
  { key: 'goodday', label: '好好的一天', emoji: '📅', desc: '找到好日子的配方', icon: CalendarHeart, color: 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100' },
];

export default function XingyuPage() {
  const [activeTab, setActiveTab] = useState<Tab>('glimmers');

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
      {/* 页头 */}
      <h1 className="text-2xl font-bold text-stone-900 mb-1">星语</h1>
      <p className="text-sm text-stone-400 mb-4">四个小工具，帮你更细致地理解孩子的世界。</p>

      {/* 使用说明 */}
      <div className="bg-purple-50 rounded-2xl border border-purple-100 p-3 mb-6">
        <p className="text-sm text-purple-700">
          💡 使用说明：选择下方任意模块开始记录。登录「守望」账号后，这里的记录会自动保存到云端，换设备登录也能找回；未登录则只保存在本机浏览器中。
        </p>
      </div>

      {/* Tab — 2×2 大按钮 */}
      <div className="grid grid-cols-2 gap-3 mb-8">
        {tabs.map(({ key, label, emoji, desc, color }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center gap-1.5 p-5 rounded-2xl border-2 text-base font-bold
                          transition-all active:scale-95 ${
                            isActive
                              ? `${color} border-current shadow-sm`
                              : 'border-transparent bg-stone-100 text-stone-400 hover:bg-stone-200'
                          }`}
              type="button"
            >
              <span className="text-3xl">{emoji}</span>
              <span>{label}</span>
              <span className="text-xs font-normal opacity-60">{desc}</span>
            </button>
          );
        })}
      </div>

      {/* 内容区 */}
      {activeTab === 'glimmers' && <GlimmerJournal />}
      {activeTab === 'sensory' && <SensoryMap />}
      {activeTab === 'decoder' && <ConnectionDecoder />}
      {activeTab === 'goodday' && <GoodDayTracker />}
    </div>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Sparkles, Plus, X, Star } from 'lucide-react';
import type { GlimmerRecord, GlimmerType } from '@/types/xingyu';
import { GLIMMER_TYPES } from '@/types/xingyu';
import { addGlimmer, getGlimmers, deleteGlimmer, getDemoXingyuData } from '@/lib/xingyu-storage';
import { xingyuApi } from '@/lib/api-client';
import { useAuth } from '@/hooks/useAuth';
import SparkTip from '@/components/SparkTip';

export default function GlimmerJournal() {
  const [glimmers, setGlimmers] = useState<GlimmerRecord[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedType, setSelectedType] = useState<GlimmerType>('other');
  const [content, setContent] = useState('');
  const [intensity, setIntensity] = useState<1 | 2 | 3>(2);
  const { loggedIn, authReady } = useAuth();

  useEffect(() => {
    if (!authReady) return;
    (async () => {
      if (loggedIn) {
        const res = await xingyuApi.list('glimmer');
        setGlimmers((res.data?.records as GlimmerRecord[]) ?? []);
        return;
      }
      const existing = getGlimmers();
      setGlimmers(existing.length > 0 ? existing : getDemoXingyuData().glimmers);
    })();
  }, [authReady, loggedIn]);

  const handleSubmit = async () => {
    if (!content.trim()) return;
    if (loggedIn) {
      const draft: GlimmerRecord = {
        id: '', type: selectedType, content: content.trim(), intensity, createdAt: new Date().toISOString(),
      };
      const res = await xingyuApi.create('glimmer', draft);
      const record = res.data?.record as GlimmerRecord;
      if (record) setGlimmers(prev => [record, ...prev]);
    } else {
      const record = addGlimmer(selectedType, content.trim(), intensity);
      setGlimmers(prev => [record, ...prev]);
    }
    setContent('');
    setShowForm(false);
  };

  const handleDelete = async (id: string) => {
    if (loggedIn) {
      await xingyuApi.remove(id);
    } else {
      deleteGlimmer(id);
    }
    setGlimmers(prev => prev.filter(g => g.id !== id));
  };

  const intensityStars = (level: number) => (
    <div className="flex gap-0.5">
      {[1, 2, 3].map(i => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${i <= level ? 'fill-amber-400 text-amber-400' : 'text-stone-200'}`}
        />
      ))}
    </div>
  );

  const typeInfo = (key: GlimmerType) => GLIMMER_TYPES.find(t => t.key === key);

  return (
    <div className="space-y-4">
      {/* 页头说明 */}
      <div className="bg-purple-50 rounded-2xl border border-purple-100 p-3 mb-4">
        <p className="text-sm text-purple-700">一个眼神、一次伸手、一抹平静——这些就是你孩子的语言。</p>
      </div>

      {/* 记录按钮 */}
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full flex items-center justify-center gap-2 p-4 border-2 border-dashed
                     border-purple-200 rounded-2xl text-purple-500 hover:bg-purple-50
                     transition-all text-sm font-medium"
          type="button"
        >
          <Plus className="w-4 h-4" />
          记录一个微光
        </button>
      )}

      {/* 记录表单 */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-purple-200 p-4 space-y-3">
          <SparkTip
            tipId="glimmer-how-to-record"
            title="记录一个微光"
            desc="选一种类型（眼神、触碰、发声……），写下刚刚发生的小瞬间。哪怕是两秒钟的对视，也值得被记住。"
            example="类型选「眼神接触」，内容写：今天早饭时他看了我大概两秒钟。不是扫过，是看着我。然后低头继续吃。"
            trigger={showForm}
          />
          {/* 类型选择 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-2">这是什么类型的微光？</label>
            <div className="grid grid-cols-3 gap-1.5">
              {GLIMMER_TYPES.map(t => (
                <button
                  key={t.key}
                  onClick={() => setSelectedType(t.key)}
                  className={`flex flex-col items-center gap-0.5 p-2 rounded-xl text-xs transition-all border ${
                    selectedType === t.key
                      ? 'bg-purple-50 border-purple-300 text-purple-700'
                      : 'bg-stone-50 border-transparent text-stone-500 hover:bg-stone-100'
                  }`}
                  type="button"
                >
                  <span className="text-lg">{t.emoji}</span>
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 内容输入 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">描述这个瞬间</label>
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="今天发生了什么？哪怕只是两秒钟的对视…"
              className="w-full min-h-[80px] p-3 rounded-xl border border-stone-200 text-sm
                         placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-purple-200
                         resize-none"
            />
          </div>

          {/* 微光亮度 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">这个微光有多亮？</label>
            <div className="flex gap-2">
              {([1, 2, 3] as const).map(level => (
                <button
                  key={level}
                  onClick={() => setIntensity(level)}
                  className={`flex-1 flex items-center justify-center gap-1.5 p-2 rounded-xl text-xs font-medium
                              transition-all border ${
                                intensity === level
                                  ? 'bg-amber-50 border-amber-300 text-amber-700'
                                  : 'bg-stone-50 border-transparent text-stone-400 hover:bg-stone-100'
                              }`}
                  type="button"
                >
                  <Star className={`w-3.5 h-3.5 ${intensity >= level ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} />
                  {level === 1 ? '微弱' : level === 2 ? '清晰' : '明亮'}
                </button>
              ))}
            </div>
          </div>

          {/* 按钮 */}
          <div className="flex gap-2">
            <button
              onClick={() => setShowForm(false)}
              className="flex-1 py-2.5 rounded-xl text-sm text-stone-500 hover:bg-stone-50 transition-colors"
              type="button"
            >
              取消
            </button>
            <button
              onClick={handleSubmit}
              disabled={!content.trim()}
              className="flex-1 py-2.5 bg-purple-500 text-white rounded-xl text-sm font-medium
                         hover:bg-purple-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              type="button"
            >
              记录这束光
            </button>
          </div>
        </div>
      )}

      {/* 微光列表 */}
      <div className="space-y-3">
        {glimmers.length === 0 && (
          <div className="text-center py-12">
            <Sparkles className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">还没有记录。每一个微光都值得被记住。</p>
          </div>
        )}

        {glimmers.map(g => {
          const info = typeInfo(g.type);
          return (
            <div key={g.id} className="bg-white rounded-xl border border-stone-100 p-4 relative group
                                        hover:border-purple-100 transition-colors">
              <button
                onClick={() => handleDelete(g.id)}
                className="absolute top-3 right-3 p-1 rounded-full opacity-0 group-hover:opacity-100
                           hover:bg-red-50 text-stone-300 hover:text-red-400 transition-all"
                type="button"
                title="删除"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-2 mb-2">
                <span className="text-xl">{info?.emoji}</span>
                <span className="text-xs text-purple-600 font-medium">{info?.label}</span>
                {intensityStars(g.intensity)}
              </div>

              <p className="text-sm text-stone-700 leading-relaxed">{g.content}</p>

              <p className="text-xs text-stone-400 mt-2">
                {new Date(g.createdAt).toLocaleDateString('zh-CN', {
                  month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
                })}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

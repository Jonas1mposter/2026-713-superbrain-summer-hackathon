'use client';

import { useState, useEffect } from 'react';
import { Plus, X, Sun, Moon, Cloud, Sparkles, TrendingUp } from 'lucide-react';
import type { GoodDayRecord } from '@/types/xingyu';
import { addGoodDayRecord, getGoodDayRecords, deleteGoodDayRecord, getDemoXingyuData } from '@/lib/xingyu-storage';
import { authApi, xingyuApi } from '@/lib/api-client';
import { useAuth } from '@/hooks/useAuth';

export default function GoodDayTracker() {
  const [records, setRecords] = useState<GoodDayRecord[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [sleepQuality, setSleepQuality] = useState<'' | 'good' | 'ok' | 'poor'>('');
  const [eatingNotes, setEatingNotes] = useState('');
  const [environmentNotes, setEnvironmentNotes] = useState('');
  const [activityNotes, setActivityNotes] = useState('');
  const [sensoryNotes, setSensoryNotes] = useState('');
  const [highlight, setHighlight] = useState('');
  const [reflection, setReflection] = useState('');
  const { loggedIn, authReady } = useAuth();

  useEffect(() => {
    if (!authReady) return;
    (async () => {
      if (loggedIn) {
        const res = await xingyuApi.list('goodday');
        setRecords((res.data?.records as GoodDayRecord[]) ?? []);
      } else {
        const existing = getGoodDayRecords();
        setRecords(existing.length > 0 ? existing : getDemoXingyuData().goodDayRecords);
      }
    })();
  }, [authReady, loggedIn]);

  const handleSubmit = async () => {
    const draft = {
      date: new Date().toISOString(),
      rating,
      sleepQuality,
      eatingNotes: eatingNotes.trim(),
      environmentNotes: environmentNotes.trim(),
      activityNotes: activityNotes.trim(),
      sensoryNotes: sensoryNotes.trim(),
      highlight: highlight.trim(),
      reflection: reflection.trim(),
    };

    if (loggedIn) {
      const res = await xingyuApi.create('goodday', draft);
      if (res.data?.record) setRecords(prev => [res.data!.record as GoodDayRecord, ...prev]);
    } else {
      const record = addGoodDayRecord(draft);
      setRecords(prev => [record, ...prev]);
    }
    resetForm();
  };

  const resetForm = () => {
    setRating(3);
    setSleepQuality('');
    setEatingNotes('');
    setEnvironmentNotes('');
    setActivityNotes('');
    setSensoryNotes('');
    setHighlight('');
    setReflection('');
    setShowForm(false);
  };

  const handleDelete = async (id: string) => {
    if (loggedIn) {
      await xingyuApi.remove(id);
    } else {
      deleteGoodDayRecord(id);
    }
    setRecords(prev => prev.filter(r => r.id !== id));
  };

  const ratingEmoji = (r: number) => {
    if (r >= 5) return '😄';
    if (r >= 4) return '🙂';
    if (r >= 3) return '😐';
    if (r >= 2) return '😔';
    return '😢';
  };

  // 从记录中分析模式
  const goodDayFactors = records
    .filter(r => r.rating >= 4)
    .slice(0, 10)
    .reduce((acc, r) => {
      const words = [r.environmentNotes, r.activityNotes, r.sensoryNotes].join(' ').toLowerCase();
      return acc + ' ' + words;
    }, '');

  return (
    <div className="space-y-4">
      {/* 页头说明 */}
      <div className="bg-green-50 rounded-2xl border border-green-100 p-3 mb-4">
        <p className="text-sm text-green-700">睡眠、食物、环境、活动——什么组合让这一天更平静？找到规律。</p>
      </div>

      {/* 统计概览 */}
      {records.length >= 3 && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <h4 className="flex items-center gap-2 text-sm font-medium text-stone-600 mb-3">
            <TrendingUp className="w-4 h-4" />
            最近趋势
          </h4>
          <div className="flex items-end gap-1.5">
            {records.slice(0, 7).reverse().map((r, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1">
                <span className="text-lg">{ratingEmoji(r.rating)}</span>
                <div
                  className="w-full rounded-full transition-all"
                  style={{
                    height: `${Math.max(r.rating * 12, 4)}px`,
                    backgroundColor: r.rating >= 4 ? '#86efac' : r.rating >= 3 ? '#fde68a' : '#fca5a5',
                  }}
                />
                <span className="text-[10px] text-stone-400">
                  {new Date(r.date).toLocaleDateString('zh-CN', { weekday: 'short' }).charAt(0)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 添加按钮 */}
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full flex items-center justify-center gap-2 p-4 border-2 border-dashed
                     border-green-200 rounded-2xl text-green-500 hover:bg-green-50
                     transition-all text-sm font-medium"
          type="button"
        >
          <Plus className="w-4 h-4" />
          记录今天
        </button>
      )}

      {/* 记录表单 */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-green-200 p-4 space-y-3">
          {/* 整体评分 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-2">今天整体怎么样？</label>
            <div className="flex gap-1.5">
              {([1, 2, 3, 4, 5] as const).map(r => (
                <button
                  key={r}
                  onClick={() => setRating(r)}
                  className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-xl text-xs transition-all border ${
                    rating === r
                      ? 'bg-green-50 border-green-300'
                      : 'bg-stone-50 border-transparent hover:bg-stone-100'
                  }`}
                  type="button"
                >
                  <span className="text-xl">{ratingEmoji(r)}</span>
                  <span className={rating === r ? 'text-green-700 font-medium' : 'text-stone-400'}>
                    {r === 1 ? '很糟' : r === 2 ? '不好' : r === 3 ? '一般' : r === 4 ? '不错' : '超棒'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 睡眠 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">昨晚睡眠</label>
            <div className="flex gap-2">
              {[
                { key: 'good' as const, label: '😴 睡得好' },
                { key: 'ok' as const, label: '😐 一般' },
                { key: 'poor' as const, label: '😣 睡得差' },
              ].map(opt => (
                <button
                  key={opt.key}
                  onClick={() => setSleepQuality(sleepQuality === opt.key ? '' : opt.key)}
                  className={`flex-1 py-2 rounded-xl text-xs transition-all border ${
                    sleepQuality === opt.key
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                      : 'bg-stone-50 border-transparent text-stone-400 hover:bg-stone-100'
                  }`}
                  type="button"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 快速记录字段 */}
          {[
            { label: '🍽️ 饮食', value: eatingNotes, setter: setEatingNotes, placeholder: '今天吃了什么？胃口如何？' },
            { label: '🏠 环境', value: environmentNotes, setter: setEnvironmentNotes, placeholder: '家里安静吗？有没有什么异常？' },
            { label: '🎯 活动', value: activityNotes, setter: setActivityNotes, placeholder: '今天做了什么？去了哪里？' },
            { label: '🧠 感官', value: sensoryNotes, setter: setSensoryNotes, placeholder: '今天的感官环境怎么样？用了哪些调节工具？' },
          ].map(field => (
            <div key={field.label}>
              <label className="text-xs font-medium text-stone-500 block mb-1">{field.label}</label>
              <input
                value={field.value}
                onChange={e => field.setter(e.target.value)}
                placeholder={field.placeholder}
                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm
                           placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-green-200"
              />
            </div>
          ))}

          {/* 最好的瞬间 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">
              <Sparkles className="w-3 h-3 inline mr-1" />
              今天最好的那个瞬间
            </label>
            <input
              value={highlight}
              onChange={e => setHighlight(e.target.value)}
              placeholder="哪怕只有一秒钟…"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm
                         placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-green-200"
            />
          </div>

          {/* 反思 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">今天学到了什么？</label>
            <textarea
              value={reflection}
              onChange={e => setReflection(e.target.value)}
              placeholder="关于孩子、关于自己、关于什么有效什么无效…"
              className="w-full min-h-[50px] p-3 rounded-xl border border-stone-200 text-sm
                         placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-green-200 resize-none"
            />
          </div>

          <div className="flex gap-2">
            <button onClick={resetForm} className="flex-1 py-2.5 rounded-xl text-sm text-stone-500 hover:bg-stone-50 transition-colors" type="button">
              取消
            </button>
            <button
              onClick={handleSubmit}
              className="flex-1 py-2.5 bg-green-500 text-white rounded-xl text-sm font-medium
                         hover:bg-green-600 transition-all"
              type="button"
            >
              保存这一天
            </button>
          </div>
        </div>
      )}

      {/* 记录列表 */}
      <div className="space-y-3">
        {records.length === 0 && (
          <div className="text-center py-12">
            <Sun className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">开始记录，慢慢找到属于你们的好日子配方。</p>
          </div>
        )}

        {records.map(r => (
          <div key={r.id} className="bg-white rounded-xl border border-stone-100 p-4 relative group
                                      hover:border-green-100 transition-colors">
            <button
              onClick={() => handleDelete(r.id)}
              className="absolute top-3 right-3 p-1 rounded-full opacity-0 group-hover:opacity-100
                         hover:bg-red-50 text-stone-300 hover:text-red-400 transition-all"
              type="button"
              title="删除"
            >
              <X className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <span className="text-2xl">{ratingEmoji(r.rating)}</span>
              <div>
                <p className="text-sm font-medium text-stone-700">
                  {new Date(r.date).toLocaleDateString('zh-CN', {
                    month: 'long', day: 'numeric', weekday: 'short',
                  })}
                </p>
                <div className="flex gap-2 text-xs text-stone-400">
                  {r.sleepQuality && (
                    <span>{r.sleepQuality === 'good' ? '😴 睡得好' : r.sleepQuality === 'ok' ? '😐 睡眠一般' : '😣 睡得差'}</span>
                  )}
                </div>
              </div>
            </div>

            {/* 各维度摘要 */}
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {r.eatingNotes && <span className="text-stone-500">🍽️ {r.eatingNotes}</span>}
              {r.environmentNotes && <span className="text-stone-500">🏠 {r.environmentNotes}</span>}
              {r.activityNotes && <span className="text-stone-500">🎯 {r.activityNotes}</span>}
              {r.sensoryNotes && <span className="text-stone-500">🧠 {r.sensoryNotes}</span>}
            </div>

            {r.highlight && (
              <div className="mt-2 p-2 bg-amber-50 rounded-lg">
                <p className="text-xs text-amber-700">
                  <Sparkles className="w-3 h-3 inline mr-1" />
                  {r.highlight}
                </p>
              </div>
            )}

            {r.reflection && (
              <p className="text-xs text-stone-500 mt-2 italic">{r.reflection}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

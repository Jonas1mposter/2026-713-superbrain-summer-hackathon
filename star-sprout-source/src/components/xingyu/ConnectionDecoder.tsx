'use client';

import { useState, useEffect } from 'react';
import { Plus, X, MessageCircle, HelpCircle, CheckCircle, Lightbulb } from 'lucide-react';
import type { ConnectionSignal } from '@/types/xingyu';
import {
  addConnectionSignal, updateConnectionSignal, deleteConnectionSignal,
  getConnectionSignals, getDemoXingyuData,
} from '@/lib/xingyu-storage';
import { authApi, xingyuApi } from '@/lib/api-client';
import { useAuth } from '@/hooks/useAuth';

export default function ConnectionDecoder() {
  const [signals, setSignals] = useState<ConnectionSignal[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [behavior, setBehavior] = useState('');
  const [meaningInput, setMeaningInput] = useState('');
  const [meanings, setMeanings] = useState<string[]>([]);
  const [responseInput, setResponseInput] = useState('');
  const [responses, setResponses] = useState<string[]>([]);
  const [confidence, setConfidence] = useState<'guessing' | 'pretty_sure' | 'confirmed'>('guessing');

  const { loggedIn, authReady } = useAuth();

  useEffect(() => {
    if (!authReady) return;
    (async () => {
      if (loggedIn) {
        const res = await xingyuApi.list('connection');
        setSignals((res.data?.records as ConnectionSignal[]) ?? []);
      } else {
        const existing = getConnectionSignals();
        setSignals(existing.length > 0 ? existing : getDemoXingyuData().connectionSignals);
      }
    })();
  }, [authReady, loggedIn]);

  const addMeaning = () => {
    if (meaningInput.trim()) {
      setMeanings(prev => [...prev, meaningInput.trim()]);
      setMeaningInput('');
    }
  };

  const addResponse = () => {
    if (responseInput.trim()) {
      setResponses(prev => [...prev, responseInput.trim()]);
      setResponseInput('');
    }
  };

  const handleSubmit = async () => {
    if (!behavior.trim() || meanings.length === 0) return;
    if (loggedIn) {
      const now = new Date().toISOString();
      const record = {
        id: Date.now().toString(36) + Math.random().toString(36).substring(2, 9),
        behavior: behavior.trim(), possibleMeanings: meanings, bestResponses: responses,
        confidence, createdAt: now, updatedAt: now,
      };
      const res = await xingyuApi.create('connection', record);
      if (res.data?.record) setSignals(prev => [res.data!.record as ConnectionSignal, ...prev]);
    } else {
      addConnectionSignal(behavior.trim(), meanings, responses, confidence);
      setSignals(getConnectionSignals());
    }
    setBehavior('');
    setMeanings([]);
    setResponses([]);
    setConfidence('guessing');
    setShowForm(false);
  };

  const handleConfidenceChange = async (id: string, newConf: 'guessing' | 'pretty_sure' | 'confirmed') => {
    if (loggedIn) {
      const res = await xingyuApi.update('connection', id, { confidence: newConf });
      if (res.data?.record) {
        setSignals(prev => prev.map(s => s.id === id ? res.data!.record as ConnectionSignal : s));
      }
    } else {
      updateConnectionSignal(id, { confidence: newConf });
      setSignals(getConnectionSignals());
    }
  };

  const handleDelete = async (id: string) => {
    if (loggedIn) {
      await xingyuApi.remove(id);
    } else {
      deleteConnectionSignal(id);
    }
    setSignals(prev => prev.filter(s => s.id !== id));
  };

  const confidenceBadge = (c: string) => {
    switch (c) {
      case 'confirmed': return { label: '已确认', color: 'bg-green-50 text-green-700 border-green-200', icon: CheckCircle };
      case 'pretty_sure': return { label: '比较确定', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: Lightbulb };
      default: return { label: '在猜', color: 'bg-stone-50 text-stone-500 border-stone-200', icon: HelpCircle };
    }
  };

  return (
    <div className="space-y-4">
      {/* 页头说明 */}
      <div className="bg-blue-50 rounded-2xl border border-blue-100 p-3 mb-4">
        <p className="text-sm text-blue-700">拍头、转圈、反复开关门——这不是"问题行为"，这是他的语言。把翻译写下来。</p>
      </div>

      {/* 添加按钮 */}
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full flex items-center justify-center gap-2 p-4 border-2 border-dashed
                     border-blue-200 rounded-2xl text-blue-500 hover:bg-blue-50
                     transition-all text-sm font-medium"
          type="button"
        >
          <Plus className="w-4 h-4" />
          解读一个新的信号
        </button>
      )}

      {/* 添加表单 */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-blue-200 p-4 space-y-3">
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">孩子做了什么？（客观描述）</label>
            <textarea
              value={behavior}
              onChange={e => setBehavior(e.target.value)}
              placeholder="例如：用手拍自己的头，每次持续约10秒"
              className="w-full min-h-[50px] p-3 rounded-xl border border-stone-200 text-sm
                         placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-200 resize-none"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">可能是在表达什么？</label>
            <div className="flex gap-1.5 mb-1.5 flex-wrap">
              {meanings.map((m, i) => (
                <span key={i} className="flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs">
                  {m}
                  <button onClick={() => setMeanings(prev => prev.filter((_, j) => j !== i))} type="button">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                value={meaningInput}
                onChange={e => setMeaningInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addMeaning()}
                placeholder="添加一种可能的含义…"
                className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200 text-sm
                           focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
              <button onClick={addMeaning} className="px-3 py-1.5 bg-blue-100 text-blue-700 rounded-lg text-sm" type="button">
                加
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">最好的回应方式</label>
            <div className="flex gap-1.5 mb-1.5 flex-wrap">
              {responses.map((r, i) => (
                <span key={i} className="flex items-center gap-1 px-2 py-0.5 bg-green-50 text-green-700 rounded-full text-xs">
                  {r}
                  <button onClick={() => setResponses(prev => prev.filter((_, j) => j !== i))} type="button">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                value={responseInput}
                onChange={e => setResponseInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addResponse()}
                placeholder="添加一个回应方式…"
                className="flex-1 px-3 py-1.5 rounded-lg border border-stone-200 text-sm
                           focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
              <button onClick={addResponse} className="px-3 py-1.5 bg-green-100 text-green-700 rounded-lg text-sm" type="button">
                加
              </button>
            </div>
          </div>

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
              disabled={!behavior.trim() || meanings.length === 0}
              className="flex-1 py-2.5 bg-blue-500 text-white rounded-xl text-sm font-medium
                         hover:bg-blue-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              type="button"
            >
              保存信号
            </button>
          </div>
        </div>
      )}

      {/* 信号列表 */}
      <div className="space-y-3">
        {signals.length === 0 && (
          <div className="text-center py-12">
            <MessageCircle className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">孩子的每个行为都有其意义。开始解读吧。</p>
          </div>
        )}

        {signals.map(s => {
          const badge = confidenceBadge(s.confidence);
          const Icon = badge.icon;
          return (
            <div key={s.id} className="bg-white rounded-xl border border-stone-100 p-4 relative group
                                        hover:border-blue-100 transition-colors">
              <button
                onClick={() => handleDelete(s.id)}
                className="absolute top-3 right-3 p-1 rounded-full opacity-0 group-hover:opacity-100
                           hover:bg-red-50 text-stone-300 hover:text-red-400 transition-all"
                type="button"
                title="删除"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {/* 行为描述 */}
              <div className="mb-3">
                <span className="text-xs text-stone-400">他/她会：</span>
                <p className="text-sm font-medium text-stone-800">{s.behavior}</p>
              </div>

              {/* 可能含义 */}
              <div className="mb-2">
                <span className="text-xs text-stone-400">可能是在表达：</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {s.possibleMeanings.map((m, i) => (
                    <span key={i} className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs">{m}</span>
                  ))}
                </div>
              </div>

              {/* 最佳回应 */}
              {s.bestResponses.length > 0 && (
                <div className="mb-3">
                  <span className="text-xs text-stone-400">可以这样回应：</span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {s.bestResponses.map((r, i) => (
                      <span key={i} className="px-2 py-0.5 bg-green-50 text-green-700 rounded-full text-xs">{r}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* 确定度切换 */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-stone-400">确定程度：</span>
                <div className="flex gap-1">
                  {(['guessing', 'pretty_sure', 'confirmed'] as const).map(level => {
                    const b = confidenceBadge(level);
                    return (
                      <button
                        key={level}
                        onClick={() => handleConfidenceChange(s.id, level)}
                        className={`px-2 py-0.5 rounded-full text-xs border transition-all ${
                          s.confidence === level ? b.color : 'bg-white text-stone-300 border-stone-200'
                        }`}
                        type="button"
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

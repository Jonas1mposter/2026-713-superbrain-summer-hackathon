'use client';

import { useState, useEffect } from 'react';
import { Plus, X, Search, Shield } from 'lucide-react';
import type { SensoryEntry, SenseDomain } from '@/types/xingyu';
import { SENSE_DOMAINS } from '@/types/xingyu';
import { addSensoryEntry, getSensoryEntries, deleteSensoryEntry, getDemoXingyuData } from '@/lib/xingyu-storage';
import { xingyuApi } from '@/lib/api-client';
import { useAuth } from '@/hooks/useAuth';

export default function SensoryMap() {
  const [entries, setEntries] = useState<SensoryEntry[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState<SenseDomain>('auditory');
  const [direction, setDirection] = useState<'seeks' | 'avoids'>('avoids');
  const [description, setDescription] = useState('');

  const { loggedIn, authReady } = useAuth();

  useEffect(() => {
    if (!authReady) return;
    (async () => {
      if (loggedIn) {
        const res = await xingyuApi.list('sensory');
        setEntries((res.data?.records as SensoryEntry[]) ?? []);
      } else {
        const existing = getSensoryEntries();
        setEntries(existing.length > 0 ? existing : getDemoXingyuData().sensoryEntries);
      }
    })();
  }, [authReady, loggedIn]);

  const handleSubmit = async () => {
    if (!description.trim()) return;
    if (loggedIn) {
      const local: SensoryEntry = {
        id: '', domain: selectedDomain, direction, description: description.trim(), createdAt: new Date().toISOString(),
      };
      const res = await xingyuApi.create('sensory', local);
      const entry = (res.data?.record as SensoryEntry) ?? local;
      setEntries(prev => [entry, ...prev]);
    } else {
      const entry = addSensoryEntry(selectedDomain, direction, description.trim());
      setEntries(prev => [entry, ...prev]);
    }
    setDescription('');
    setShowForm(false);
  };

  const handleDelete = async (id: string) => {
    if (loggedIn) {
      await xingyuApi.remove(id);
    } else {
      deleteSensoryEntry(id);
    }
    setEntries(prev => prev.filter(e => e.id !== id));
  };

  // 按感官领域分组
  const grouped: Record<SenseDomain, { seeks: SensoryEntry[]; avoids: SensoryEntry[] }> = {} as never;
  SENSE_DOMAINS.forEach(d => {
    grouped[d.key] = { seeks: [], avoids: [] };
  });
  entries.forEach(e => {
    grouped[e.domain]?.[e.direction]?.push(e);
  });

  return (
    <div className="space-y-4">
      {/* 页头说明 */}
      <div className="bg-teal-50 rounded-2xl border border-teal-100 p-3 mb-4">
        <p className="text-sm text-teal-700">记录孩子在不同感官中寻求什么、回避什么。理解感官世界，就是理解他。</p>
      </div>

      {/* 添加按钮 */}
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full flex items-center justify-center gap-2 p-4 border-2 border-dashed
                     border-teal-200 rounded-2xl text-teal-500 hover:bg-teal-50
                     transition-all text-sm font-medium"
          type="button"
        >
          <Plus className="w-4 h-4" />
          添加感官记录
        </button>
      )}

      {/* 添加表单 */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-teal-200 p-4 space-y-3">
          {/* 感官领域 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-2">哪种感官？</label>
            <div className="flex gap-1.5 flex-wrap">
              {SENSE_DOMAINS.map(d => (
                <button
                  key={d.key}
                  onClick={() => setSelectedDomain(d.key)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
                    selectedDomain === d.key
                      ? 'bg-teal-50 border-teal-300 text-teal-700'
                      : 'bg-stone-50 border-transparent text-stone-500 hover:bg-stone-100'
                  }`}
                  type="button"
                >
                  <span>{d.emoji}</span>
                  <span>{d.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 方向 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">孩子对这个感官刺激是…</label>
            <div className="flex gap-2">
              {([
                { key: 'avoids' as const, label: '🛡️ 回避/不适', desc: '会躲避、害怕或不适' },
                { key: 'seeks' as const, label: '🔍 寻求/喜欢', desc: '主动寻求或享受' },
              ]).map(opt => (
                <button
                  key={opt.key}
                  onClick={() => setDirection(opt.key)}
                  className={`flex-1 flex flex-col items-center gap-0.5 p-3 rounded-xl text-xs transition-all border ${
                    direction === opt.key
                      ? opt.key === 'avoids'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-green-50 border-green-200 text-green-700'
                      : 'bg-stone-50 border-transparent text-stone-400 hover:bg-stone-100'
                  }`}
                  type="button"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 描述 */}
          <div>
            <label className="text-xs font-medium text-stone-500 block mb-1">具体是什么？</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="例如：吸尘器的低频嗡嗡声、荧光灯的闪烁、被紧紧抱住的感觉、荡秋千…"
              className="w-full min-h-[60px] p-3 rounded-xl border border-stone-200 text-sm
                         placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-teal-200
                         resize-none"
            />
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
              disabled={!description.trim()}
              className="flex-1 py-2.5 bg-teal-500 text-white rounded-xl text-sm font-medium
                         hover:bg-teal-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              type="button"
            >
              记录
            </button>
          </div>
        </div>
      )}

      {/* 感官地图展示 */}
      <div className="space-y-3">
        {entries.length === 0 && (
          <div className="text-center py-12">
            <Search className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">记录孩子的感官偏好，慢慢拼出他的感官世界地图。</p>
          </div>
        )}

        {SENSE_DOMAINS.map(domain => {
          const group = grouped[domain.key];
          if (!group || (group.seeks.length === 0 && group.avoids.length === 0)) return null;

          return (
            <div key={domain.key} className="bg-white rounded-xl border border-stone-100 p-4">
              <h4 className="flex items-center gap-2 font-medium text-stone-700 mb-3">
                <span className="text-xl">{domain.emoji}</span>
                {domain.label}
              </h4>

              {/* 回避的 */}
              {group.avoids.length > 0 && (
                <div className="mb-2">
                  <div className="flex items-center gap-1.5 text-xs text-red-600 font-medium mb-1.5">
                    <Shield className="w-3 h-3" />
                    回避 / 不适
                  </div>
                  <div className="space-y-1">
                    {group.avoids.map(e => (
                      <div key={e.id} className="flex items-start justify-between gap-2 p-2 bg-red-50 rounded-lg group">
                        <p className="text-sm text-red-800">{e.description}</p>
                        <button
                          onClick={() => handleDelete(e.id)}
                          className="p-0.5 rounded opacity-0 group-hover:opacity-100 text-red-300 hover:text-red-500 transition-all shrink-0"
                          type="button"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 寻求的 */}
              {group.seeks.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-green-600 font-medium mb-1.5">
                    <Search className="w-3 h-3" />
                    寻求 / 喜欢
                  </div>
                  <div className="space-y-1">
                    {group.seeks.map(e => (
                      <div key={e.id} className="flex items-start justify-between gap-2 p-2 bg-green-50 rounded-lg group">
                        <p className="text-sm text-green-800">{e.description}</p>
                        <button
                          onClick={() => handleDelete(e.id)}
                          className="p-0.5 rounded opacity-0 group-hover:opacity-100 text-green-300 hover:text-green-500 transition-all shrink-0"
                          type="button"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

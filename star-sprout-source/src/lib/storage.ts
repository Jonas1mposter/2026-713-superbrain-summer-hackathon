// ===== 本地存储工具 =====
// MVP 阶段使用 localStorage（浏览器端）和内存（服务端）
// 未来可以迁移到数据库

import type { Observation, ChildProfile, TalentDimension } from '@/types';
import { TALENT_DIMENSIONS } from './prompts';

const STORAGE_KEY = 'star-sprout-data';

// ===== 客户端存储接口 =====

interface AppData {
  profiles: ChildProfile[];
  activeProfileIndex: number;
}

function getDefaultData(): AppData {
  return {
    profiles: [
      {
        name: '我的孩子',
        createdAt: new Date().toISOString(),
        observations: [],
      },
    ],
    activeProfileIndex: 0,
  };
}

// 仅在客户端可用
function isClient(): boolean {
  return typeof window !== 'undefined';
}

export function loadData(): AppData {
  if (!isClient()) return getDefaultData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultData();
    return JSON.parse(raw) as AppData;
  } catch {
    return getDefaultData();
  }
}

export function saveData(data: AppData): void {
  if (!isClient()) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// ===== 观察记录操作 =====

export function addObservation(content: string): Observation {
  const data = loadData();
  const profile = data.profiles[data.activeProfileIndex];

  const observation: Observation = {
    id: generateId(),
    content,
    createdAt: new Date().toISOString(),
    tags: [],
    isAnalyzing: true,
  };

  profile.observations.unshift(observation);
  saveData(data);

  return observation;
}

export function updateObservationWithAnalysis(
  id: string,
  analysis: import('@/types').AIAnalysis
): void {
  const data = loadData();
  const profile = data.profiles[data.activeProfileIndex];
  const obs = profile.observations.find(o => o.id === id);
  if (obs) {
    obs.aiAnalysis = analysis;
    obs.isAnalyzing = false;
  }
  saveData(data);
}

export function markObservationAnalyzing(id: string): void {
  const data = loadData();
  const profile = data.profiles[data.activeProfileIndex];
  const obs = profile.observations.find(o => o.id === id);
  if (obs) {
    obs.isAnalyzing = true;
  }
  saveData(data);
}

export function getObservations(): Observation[] {
  const data = loadData();
  return data.profiles[data.activeProfileIndex]?.observations ?? [];
}

export function getActiveProfile(): ChildProfile {
  const data = loadData();
  return data.profiles[data.activeProfileIndex] ?? data.profiles[0];
}

// ===== 才艺雷达数据计算 =====

export function computeTalentRadar(): TalentDimension[] {
  const observations = getObservations();
  const analyzedObservations = observations.filter(o => o.aiAnalysis);

  // 基于累积的观察模式计算每个维度的分数
  const dimensionScores: Record<string, { total: number; count: number }> = {};
  TALENT_DIMENSIONS.forEach(d => {
    dimensionScores[d.key] = { total: 0, count: 0 };
  });

  // 从 AI 分析中提取相关能力，映射到维度
  const dimensionKeywords: Record<string, string[]> = {
    systematicThinking: ['系统', '分类', '排序', '规则', '模式', '原理', '机械', '逻辑', '组织', '结构'],
    sensoryAcuity: ['声音', '听觉', '颜色', '视觉', '触觉', '味觉', '嗅觉', '感官', '纹理', '光线', '敏感'],
    memoryDepth: ['记忆', '回忆', '记住', '认出', '细节记忆', '长期'],
    sustainedFocus: ['专注', '持续', '沉浸', '投入', '坚持', '耐心', '长时间'],
    creativeAssociation: ['创意', '联想', '独特', '非常规', '想象', '创造', '组合', '新颖'],
    patternRecognition: ['规律', '模式', '发现', '识别', '预测', '序列', '重复'],
    spatialAbility: ['空间', '三维', '方向', '结构', '视觉', '地图', '搭建', '构造'],
    emotionalIntuition: ['情绪', '情感', '共情', '感知', '察觉', '直觉', '理解他人'],
    bodilyKinesthetic: ['身体', '运动', '协调', '平衡', '节奏', '动作', '灵活'],
    symbolicIntuition: ['数字', '符号', '字母', '文字', '音符', '抽象', '编码'],
  };

  analyzedObservations.forEach(obs => {
    const patterns = obs.aiAnalysis?.patterns ?? [];
    patterns.forEach(pattern => {
      const combined = (pattern.title + pattern.description + pattern.relatedAbilities.join(' ')).toLowerCase();
      Object.entries(dimensionKeywords).forEach(([key, keywords]) => {
        const matchCount = keywords.filter(k => combined.includes(k)).length;
        if (matchCount > 0) {
          const weight = pattern.confidence === 'strong' ? 3 : pattern.confidence === 'noticeable' ? 2 : 1;
          dimensionScores[key].total += matchCount * weight;
          dimensionScores[key].count += 1;
        }
      });
    });
  });

  // 归一化到 0-100
  const maxScore = Math.max(1, ...Object.values(dimensionScores).map(v => v.total));

  return TALENT_DIMENSIONS.map(d => ({
    key: d.key,
    name: d.name,
    description: d.description,
    score: Math.round((dimensionScores[d.key].total / maxScore) * 100),
    observationCount: dimensionScores[d.key].count,
  }));
}

// ===== 工具函数 =====

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
}

export function formatDate(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHour = Math.floor(diffMs / 3600000);
  const diffDay = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  if (diffHour < 24) return `${diffHour} 小时前`;
  if (diffDay < 7) return `${diffDay} 天前`;

  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function getDemoObservations(): Observation[] {
  return [
    {
      id: 'demo-1',
      content: '今天带他去超市，他在停车场看了很久的车轮。不是随便看，是一个一个轮子看过去，好像在比较什么。我蹲下来问他看到了什么，他说"那个车的螺丝是五个，那个是四个"。我从来没有注意过这个。',
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
      tags: ['观察力', '模式'],
      aiAnalysis: {
        patterns: [
          {
            title: '对细节的系统性观察',
            description: '他自发地在比较不同车辆的螺丝数量——这不是随意的注视，而是一种系统化的观察方式：逐一轮子看、归纳特征（5颗 vs 4颗）、有自己的分类逻辑。这种行为在传统评估中可能被视为"刻板"，但换个角度看，它展示了一种天然的归纳思维。',
            confidence: 'strong',
            relatedAbilities: ['数学', '工程', '分类学'],
          },
        ],
        possibilities: [
          {
            domain: '工程与机械',
            domainIcon: '🔧',
            title: '机械结构探索',
            description: '对轮子螺丝数量的关注说明他可能对"东西是怎么组装起来的"有天然的好奇。这种好奇心完全可以被滋养。',
            tryThese: [
              '买几辆可以拆装的玩具车，和他一起拆装',
              '去一次汽车修理店或自行车修理摊，让他看师傅工作',
              '给他一个有各种螺丝和螺母的工具箱玩具',
            ],
            whyItMightFit: '他对细节结构的自发关注，是工程思维的早期种子。',
          },
        ],
        similarGlimmers: [
          {
            title: 'Temple Grandin 的早年观察',
            description: 'Temple Grandin 小时候也会长时间观察牲畜和机械设备中的细节模式，后来这些观察能力使她成为全世界最优秀的畜牧系统设计师之一。',
            source: 'Temple Grandin 自传《Thinking in Pictures》',
          },
        ],
        reflectiveQuestion: '除了螺丝数量，他还在日常生活中注意到其他我们成年人完全忽略的结构细节吗？',
        summary: '这是一个很美妙的瞬间。你的孩子不是在"刻板地看轮子"——他在用自己的方式理解这个世界的构造逻辑。这种自发的系统化观察习惯，在很多领域——从机械工程到数据分析——是非常珍贵的能力。你愿意蹲下来问他看到了什么，这个动作本身就很有力量。',
        caveat: '这只是基于一次观察的可能性线索，不是天赋诊断。如果下周他对螺丝完全不再感兴趣——那也很正常。',
      },
      isAnalyzing: false,
    },
    {
      id: 'demo-2',
      content: '昨天晚上吃完饭，孩子在客厅用积木搭了一个东西。我一开始以为是个塔，但仔细看，他是把所有相同颜色的积木放在一起，然后按照颜色深浅排列成一个弧形。问他这是什么，他说"彩虹的楼梯"。',
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      tags: ['创造力', '颜色', '空间'],
      aiAnalysis: {
        patterns: [
          {
            title: '颜色感知与空间组织',
            description: '他不仅注意到了颜色的差别，还能按照深浅排序——这需要精细的颜色辨别能力。同时他把线性排列变成了弧形（彩虹的楼梯），在二维排序中加入了空间维度。',
            confidence: 'noticeable',
            relatedAbilities: ['视觉艺术', '设计', '数学'],
          },
        ],
        possibilities: [
          {
            domain: '视觉艺术',
            domainIcon: '🎨',
            title: '色彩与空间探索',
            description: '他对颜色排列的自发兴趣和创造性表达（"彩虹的楼梯"而非"一排积木"）说明他在色彩感知和空间表达上有自己的审美直觉。',
            tryThese: [
              '给他水彩颜料和画纸，不做任何指导，只是提供材料',
              '一起做彩色光影实验（手电筒 + 彩色透明纸）',
              '带他去美术馆，不是看"名画"，而是让他告诉你他看到了什么颜色',
            ],
            whyItMightFit: '他对颜色关系的自发理解和诗意表达方式。',
          },
        ],
        similarGlimmers: [],
        reflectiveQuestion: '他在玩其他东西时，是否也表现出这种对颜色和排列的独特偏好？比如在穿衣服、选零食、或看绘本时？',
        summary: '"彩虹的楼梯"——这个名字本身就充满诗意。他看到的不仅是颜色，还有颜色之间的关系，以及如何把它们变成一个有节奏的整体。这种感知方式在一些优秀的平面设计师、插画师、摄影师那里很常见。',
        caveat: '这只是一个方向的初步线索。也许他下周的兴趣就变成了恐龙化石——探索的过程本身就值得，不需要执着于一个"结果"。',
      },
      isAnalyzing: false,
    },
  ];
}

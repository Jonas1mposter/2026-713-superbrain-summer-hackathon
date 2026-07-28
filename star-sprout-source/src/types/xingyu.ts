// ===== 星语 (Star Language) — 专为深度自闭症儿童设计 =====
// 核心理念：不是发现"天赋"，而是发现"孩子与这个世界连接的方式"

// ===== 微光记录 =====
export type GlimmerType =
  | 'eye_contact'
  | 'physical_touch'
  | 'vocalization'
  | 'reaching'
  | 'calm_moment'
  | 'joy_moment'
  | 'routine_followed'
  | 'new_behavior'
  | 'other';

export const GLIMMER_TYPES: { key: GlimmerType; label: string; emoji: string; description: string }[] = [
  { key: 'eye_contact', label: '眼神接触', emoji: '👀', description: '孩子看了我/某个人/某个东西' },
  { key: 'physical_touch', label: '身体接触', emoji: '🤝', description: '主动触碰、靠近、或接受被触碰' },
  { key: 'vocalization', label: '发声', emoji: '🗣️', description: '发出了声音、音节、或词语' },
  { key: 'reaching', label: '伸手/指向', emoji: '👉', description: '伸手够东西、指向某物、或拉我的手去某处' },
  { key: 'calm_moment', label: '平静时刻', emoji: '😌', description: '在通常不安的情境中感到平静' },
  { key: 'joy_moment', label: '快乐瞬间', emoji: '😊', description: '笑了、跳了、发出快乐的声音' },
  { key: 'routine_followed', label: '完成日常', emoji: '✅', description: '顺利完成了一个日常步骤' },
  { key: 'new_behavior', label: '新行为', emoji: '✨', description: '做了以前没做过的事' },
  { key: 'other', label: '其他', emoji: '💫', description: '其他让我心头一动的瞬间' },
];

export interface GlimmerRecord {
  id: string;
  type: GlimmerType;
  content: string;
  createdAt: string;
  intensity: 1 | 2 | 3; // 微光亮度：1=微弱的，2=清晰的，3=明亮的
}

// ===== 感官档案 =====

export type SenseDomain = 'visual' | 'auditory' | 'tactile' | 'movement' | 'taste_smell';

export const SENSE_DOMAINS: { key: SenseDomain; label: string; emoji: string; description: string }[] = [
  { key: 'visual', label: '视觉', emoji: '👁️', description: '光线、颜色、运动、图案' },
  { key: 'auditory', label: '听觉', emoji: '👂', description: '音量、音调、节奏、来源' },
  { key: 'tactile', label: '触觉', emoji: '✋', description: '材质、温度、压力、振动' },
  { key: 'movement', label: '运动与平衡', emoji: '🌀', description: '摇摆、旋转、跳跃、压力' },
  { key: 'taste_smell', label: '味觉与嗅觉', emoji: '👃', description: '味道强度、气味、食物质地' },
];

export interface SensoryEntry {
  id: string;
  domain: SenseDomain;
  direction: 'seeks' | 'avoids';
  description: string;
  createdAt: string;
}

// ===== 连接信号解码 =====

export interface ConnectionSignal {
  id: string;
  behavior: string;
  possibleMeanings: string[];
  bestResponses: string[];
  confidence: 'guessing' | 'pretty_sure' | 'confirmed';
  createdAt: string;
  updatedAt: string;
}

// ===== 好好的一天 =====

export interface GoodDayRecord {
  id: string;
  date: string;
  rating: 1 | 2 | 3 | 4 | 5;
  sleepQuality: '' | 'good' | 'ok' | 'poor';
  eatingNotes: string;
  environmentNotes: string;
  activityNotes: string;
  sensoryNotes: string;
  highlight: string; // 今天最好的那个瞬间
  reflection: string; // 今天学到了什么
}

// ===== 星语整体数据 =====

export interface XingyuData {
  glimmers: GlimmerRecord[];
  sensoryEntries: SensoryEntry[];
  connectionSignals: ConnectionSignal[];
  goodDayRecords: GoodDayRecord[];
  createdAt: string;
}

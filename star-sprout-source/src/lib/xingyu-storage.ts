// ===== 星语数据存储 =====

import type {
  GlimmerRecord, GlimmerType,
  SensoryEntry, SenseDomain,
  ConnectionSignal,
  GoodDayRecord,
  XingyuData,
} from '@/types/xingyu';

const STORAGE_KEY = 'star-sprout-xingyu';

function isClient(): boolean {
  return typeof window !== 'undefined';
}

function getDefaultData(): XingyuData {
  return {
    glimmers: [],
    sensoryEntries: [],
    connectionSignals: [],
    goodDayRecords: [],
    createdAt: new Date().toISOString(),
  };
}

export function loadXingyuData(): XingyuData {
  if (!isClient()) return getDefaultData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultData();
    return JSON.parse(raw) as XingyuData;
  } catch {
    return getDefaultData();
  }
}

export function saveXingyuData(data: XingyuData): void {
  if (!isClient()) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
}

// ===== 微光记录 =====

export function addGlimmer(type: GlimmerType, content: string, intensity: 1 | 2 | 3): GlimmerRecord {
  const data = loadXingyuData();
  const record: GlimmerRecord = {
    id: generateId(),
    type,
    content,
    createdAt: new Date().toISOString(),
    intensity,
  };
  data.glimmers.unshift(record);
  saveXingyuData(data);
  return record;
}

export function getGlimmers(): GlimmerRecord[] {
  return loadXingyuData().glimmers;
}

export function deleteGlimmer(id: string): void {
  const data = loadXingyuData();
  data.glimmers = data.glimmers.filter(g => g.id !== id);
  saveXingyuData(data);
}

// ===== 感官记录 =====

export function addSensoryEntry(
  domain: SenseDomain,
  direction: 'seeks' | 'avoids',
  description: string
): SensoryEntry {
  const data = loadXingyuData();
  const entry: SensoryEntry = {
    id: generateId(),
    domain,
    direction,
    description,
    createdAt: new Date().toISOString(),
  };
  data.sensoryEntries.unshift(entry);
  saveXingyuData(data);
  return entry;
}

export function getSensoryEntries(): SensoryEntry[] {
  return loadXingyuData().sensoryEntries;
}

export function deleteSensoryEntry(id: string): void {
  const data = loadXingyuData();
  data.sensoryEntries = data.sensoryEntries.filter(e => e.id !== id);
  saveXingyuData(data);
}

// ===== 连接信号 =====

export function addConnectionSignal(
  behavior: string,
  possibleMeanings: string[],
  bestResponses: string[],
  confidence: 'guessing' | 'pretty_sure' | 'confirmed'
): ConnectionSignal {
  const data = loadXingyuData();
  const signal: ConnectionSignal = {
    id: generateId(),
    behavior,
    possibleMeanings,
    bestResponses,
    confidence,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  data.connectionSignals.unshift(signal);
  saveXingyuData(data);
  return signal;
}

export function getConnectionSignals(): ConnectionSignal[] {
  return loadXingyuData().connectionSignals;
}

export function updateConnectionSignal(id: string, updates: Partial<ConnectionSignal>): void {
  const data = loadXingyuData();
  const signal = data.connectionSignals.find(s => s.id === id);
  if (signal) {
    Object.assign(signal, updates, { updatedAt: new Date().toISOString() });
    saveXingyuData(data);
  }
}

export function deleteConnectionSignal(id: string): void {
  const data = loadXingyuData();
  data.connectionSignals = data.connectionSignals.filter(s => s.id !== id);
  saveXingyuData(data);
}

// ===== 好好的一天 =====

export function addGoodDayRecord(record: Omit<GoodDayRecord, 'id'>): GoodDayRecord {
  const data = loadXingyuData();
  const full: GoodDayRecord = { ...record, id: generateId() };
  data.goodDayRecords.unshift(full);
  saveXingyuData(data);
  return full;
}

export function getGoodDayRecords(): GoodDayRecord[] {
  return loadXingyuData().goodDayRecords;
}

export function deleteGoodDayRecord(id: string): void {
  const data = loadXingyuData();
  data.goodDayRecords = data.goodDayRecords.filter(r => r.id !== id);
  saveXingyuData(data);
}

// ===== 数据导出 =====

export function exportXingyuData(): string {
  return JSON.stringify(loadXingyuData(), null, 2);
}

// ===== 演示数据 =====

export function getDemoXingyuData(): XingyuData {
  const now = new Date();
  const d = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86400000).toISOString();

  return {
    glimmers: [
      {
        id: 'demo-g-1',
        type: 'eye_contact',
        content: '今天吃早饭的时候，他看了我大概两秒钟。不是扫过，是看着我。然后低头继续吃。两秒钟很短，但我感受到了。',
        createdAt: d(1),
        intensity: 3,
      },
      {
        id: 'demo-g-2',
        type: 'calm_moment',
        content: '平时去超市一定会崩溃。今天不知道是不是因为人少，全程都很安静。快结束的时候牵了我的手——平时他从不主动牵。',
        createdAt: d(3),
        intensity: 3,
      },
      {
        id: 'demo-g-3',
        type: 'vocalization',
        content: '洗完澡以后自己哼了一段旋律。不是说话，是哼。以前从没听过这个声音。很轻，但我录下来了。',
        createdAt: d(4),
        intensity: 2,
      },
      {
        id: 'demo-g-4',
        type: 'routine_followed',
        content: '今天自己完成了刷牙的全部步骤。没有提醒。站在洗手间门口等我，好像在等我发现这件事。',
        createdAt: d(5),
        intensity: 2,
      },
      {
        id: 'demo-g-5',
        type: 'other',
        content: '把他的小汽车排成一条直线，然后用其中一辆轻轻推了最后面一辆。不是撞，是推。我蹲下来看，他在观察力的传递——第一辆车动了，第二辆没动。',
        createdAt: d(6),
        intensity: 2,
      },
    ],
    sensoryEntries: [
      { id: 'demo-s-1', domain: 'auditory', direction: 'avoids', description: '吸尘器的声音——会捂住耳朵、尖叫或跑开', createdAt: d(10) },
      { id: 'demo-s-2', domain: 'tactile', direction: 'seeks', description: '喜欢被紧紧抱住，尤其是有压力的拥抱。会用身体挤进沙发垫之间', createdAt: d(9) },
      { id: 'demo-s-3', domain: 'movement', direction: 'seeks', description: '喜欢荡秋千，可以荡很久。也喜欢被抛起来再接住', createdAt: d(8) },
      { id: 'demo-s-4', domain: 'visual', direction: 'seeks', description: '盯着旋转的东西看——风扇、洗衣机滚筒、车轮。看得很专注', createdAt: d(7) },
      { id: 'demo-s-5', domain: 'taste_smell', direction: 'avoids', description: '拒绝所有绿色蔬菜。可能是颜色，也可能是口感。土豆可以，西兰花不行', createdAt: d(6) },
      { id: 'demo-s-6', domain: 'auditory', direction: 'seeks', description: '喜欢重复的、有规律的节拍声。比如水滴声、节拍器', createdAt: d(5) },
    ],
    connectionSignals: [
      {
        id: 'demo-c-1',
        behavior: '用手拍自己的头',
        possibleMeanings: ['可能头痛或不适', '可能感到 overwhelmed', '可能是在寻求有节奏的压力感', '可能是在表达"够了，我需要暂停"'],
        bestResponses: ['先降低环境刺激（关灯/安静）', '轻轻给他一个替代的压力感——比如捏肩膀', '不要直接制止——先观察前因'],
        confidence: 'pretty_sure',
        createdAt: d(14),
        updatedAt: d(7),
      },
      {
        id: 'demo-c-2',
        behavior: '反复开关门',
        possibleMeanings: ['可能在享受门运动的视觉节奏', '可能是在探索因果关系', '可能是在寻求可预测的控制感', '可能是无聊'],
        bestResponses: ['给他一个有类似节奏感的玩具（如节拍器、弹珠轨道）', '在安全范围内不打断——这不是"问题行为"，他在学习'],
        confidence: 'guessing',
        createdAt: d(10),
        updatedAt: d(10),
      },
    ],
    goodDayRecords: [
      {
        id: 'demo-gd-1',
        date: d(2),
        rating: 5,
        sleepQuality: 'good',
        eatingNotes: '早餐吃了两碗他喜欢的粥，午餐也吃了不少',
        environmentNotes: '家里很安静，没有访客，没有装修噪音',
        activityNotes: '上午去了公园荡秋千，下午在家玩积木',
        sensoryNotes: '给了他一整天的降噪耳机自由使用',
        highlight: '在公园的长椅上，他靠在我身上坐了三分钟',
        reflection: '安静、少人、户外、自由选择——这几个条件凑齐的日子，他都放松很多。要尽量创造这样的条件。',
      },
      {
        id: 'demo-gd-2',
        date: d(5),
        rating: 2,
        sleepQuality: 'poor',
        eatingNotes: '几乎没吃什么，拒绝了他平时喜欢的食物',
        environmentNotes: '楼下装修，有电钻声，没办法消除',
        activityNotes: '本来约了感统课，取消了',
        sensoryNotes: '降噪耳机不管用——电钻的低频震动传过来了',
        highlight: '傍晚终于安静下来以后，他让我帮他盖上那条他最爱的毯子。自己裹了很久。',
        reflection: '低频噪音是最大的触发源。下次有这种情况，也许可以带他去地下车库或者别的安静空间待一段时间。',
      },
    ],
    createdAt: d(30),
  };
}

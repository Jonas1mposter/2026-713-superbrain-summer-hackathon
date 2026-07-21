// 匹配用同义词/映射表（移植自 AI_CAMP config/synonyms.json）
// 行业归一化 + 需求→主题关键词 + 需求→所需服务类型

export const INDUSTRY_GROUPS: Record<string, string[]> = {
  '互联网/科技': ['互联网', '科技', '软件', 'IT', '程序员', '技术', '产品', '产品经理', '互联网产品', '编程', '项目', '人工智能', '编程教育', 'Python', '算法'],
  '金融': ['金融', '投资', '银行', '证券', '保险', '财务', '投行', '财商'],
  '医疗': ['医疗', '医学', '医生', '医院', '医药'],
  '教育': ['教育', '教学', '老师', '教师', '升学', '学术', '学习方法', '留学'],
  '心理': ['心理', '心理咨询', '情绪', '减压', '疏导', '陪伴', '自信'],
  '法律': ['法律', '律师', '法务'],
  '艺术': ['艺术', '设计', '音乐', '创意'],
  '职业': ['职业', '规划', '简历', '求职', '面试', '商务', '职场', '沟通'],
}

// 反向索引：关键词→组名（构建一次全局复用）
export function buildIndustryIndex(): Map<string, string> {
  const idx = new Map<string, string>()
  for (const [group, words] of Object.entries(INDUSTRY_GROUPS)) {
    for (const w of words) {
      idx.set(w, group)
    }
  }
  return idx
}

// 需求类型 → 擅长主题关键词
export const NEED_TO_TOPICS: Record<string, string[]> = {
  '职业启蒙': ['职场', '职业', '规划', '发展', '面试', '商务', '行业', '程序员', '技术入门', '金融行业', '医学专业', '法律职业', '编程', '技能', '培训', '实践'],
  '价值观': ['价值观', '人生', '成长', '经历', '启发', '引导'],
  '心理': ['心理', '情绪', '减压', '疏导', '陪伴', '管理'],
  '学业': ['升学', '学业', '学习方法', '专业', '大学', '考试', '减压', '英语', '口语'],
}

// 需求类型 → 所需服务类型
export const NEED_TO_SERVICES: Record<string, string[]> = {
  '心理': ['线上沟通', '电话回访'],
  '职业启蒙': ['线下活动', '公益营授课', '线上沟通', '线上', '培训', '指导'],
  '价值观': ['线下活动', '公益营授课'],
  '学业': ['线上沟通', '电话回访'],
}

// 我们的 needType (单枚举) → 朋友的 needs (数组) 映射
export const NEED_TYPE_MAP: Record<string, string[]> = {
  '学业辅导': ['学业'],
  '职业规划': ['职业启蒙'],
  '心理支持': ['心理'],
  '升学指导': ['学业'],
  '技能培训': ['职业启蒙'],
  '其他': [],
}

// Alpha 1.9.18：负面性格标签——双方都有这些标签也不加分（不负面扣分，只是不给正向激励）
export const NEGATIVE_PERSONALITY_TAGS = [
  '焦虑', '敏感', '孤僻', '冲动', '暴躁', '自卑', '消沉',
  '偏执', '抑郁', '情绪化', '拖延', '逃避', '依赖', '内向',
]

// Alpha 1.9.18：MBTI 兼容矩阵（16×16，基于认知功能匹配）
// 1.0 = 同类型  0.8 = 理想互补  0.6 = 一般  0.4 = 较难匹配
export const MBTI_COMPAT: Record<string, Record<string, number>> = {
  'INFJ': { 'INFJ':1.0,'ENFP':0.8,'ENTP':0.8,'INTJ':0.6,'INFP':0.6,'ENFJ':0.6,'ISFJ':0.6,'ISTP':0.6,'INTP':0.5,'ENTJ':0.5,'ESFP':0.5,'ISFP':0.5,'ESTP':0.4,'ESFJ':0.4,'ISTJ':0.4,'ESTJ':0.4 },
  'ENFP': { 'ENFP':1.0,'INFJ':0.8,'INTJ':0.8,'ENTP':0.6,'INFP':0.6,'ENFJ':0.6,'ESFJ':0.6,'ISFP':0.6,'ENTJ':0.5,'ISTP':0.5,'ESFP':0.5,'ESTP':0.5,'ISFJ':0.4,'ISTJ':0.4,'INTJ':0.4,'ESTJ':0.4 },
  'INTJ': { 'INTJ':1.0,'ENFP':0.8,'ENTP':0.8,'INFJ':0.6,'INTP':0.6,'ENTJ':0.6,'ISTJ':0.6,'ISFP':0.6,'ENFJ':0.5,'ESTJ':0.5,'INFP':0.5,'ISTP':0.5,'ESFP':0.4,'ESFJ':0.4,'ISFJ':0.4,'ESTP':0.4 },
  'ENTP': { 'ENTP':1.0,'INFJ':0.8,'INTJ':0.8,'ENFP':0.6,'ENTJ':0.6,'INTP':0.6,'ESTP':0.6,'ISFJ':0.6,'INFP':0.5,'ENFJ':0.5,'ISTP':0.5,'ESFJ':0.5,'ISTJ':0.4,'ESFP':0.4,'ISFP':0.4,'ESTJ':0.4 },
  'INFP': { 'INFP':1.0,'ENFJ':0.8,'ESTJ':0.8,'INFJ':0.6,'ENFP':0.6,'ISFP':0.6,'INTP':0.6,'ESFJ':0.6,'INTJ':0.5,'ENTP':0.5,'ISTJ':0.5,'ISFJ':0.5,'ENTJ':0.4,'ESTP':0.4,'ISTP':0.4,'ESFP':0.4 },
  'ENFJ': { 'ENFJ':1.0,'INFP':0.8,'ISTP':0.8,'INFJ':0.6,'ENFP':0.6,'ENTJ':0.6,'ESFJ':0.6,'ISFJ':0.6,'INTJ':0.5,'ENTP':0.5,'ESFP':0.5,'ENFJ':0.5,'INTP':0.4,'ESTP':0.4,'ISTJ':0.4,'ESTJ':0.4 },
  'ISTJ': { 'ISTJ':1.0,'ESFP':0.8,'ESTP':0.8,'INTJ':0.6,'ISFJ':0.6,'ESTJ':0.6,'ISTP':0.6,'INTP':0.6,'INFJ':0.5,'ENTJ':0.5,'ENFP':0.5,'ISFP':0.5,'ENFJ':0.4,'ENTP':0.4,'INFP':0.4,'ESFJ':0.4 },
  'ISFJ': { 'ISFJ':1.0,'ENTP':0.8,'ESFP':0.8,'INFJ':0.6,'ISTJ':0.6,'ESFJ':0.6,'ISFP':0.6,'INFP':0.6,'INTJ':0.5,'ENFJ':0.5,'ISTP':0.5,'ESTJ':0.5,'ENFP':0.4,'ENTJ':0.4,'INTP':0.4,'ESTP':0.4 },
  'ESTJ': { 'ESTJ':1.0,'INFP':0.8,'ISTP':0.8,'INTJ':0.6,'ISTJ':0.6,'ENTJ':0.6,'ESFJ':0.6,'ESTP':0.6,'INFJ':0.5,'ENFP':0.5,'ISFJ':0.5,'ESFP':0.5,'ENFJ':0.4,'ENTP':0.4,'INTP':0.4,'ISFP':0.4 },
  'ESFJ': { 'ESFJ':1.0,'INTP':0.8,'ISFP':0.8,'ENFJ':0.6,'ISFJ':0.6,'ESTJ':0.6,'ESFP':0.6,'ENFP':0.6,'INFJ':0.5,'INTJ':0.5,'ENTP':0.5,'ESTP':0.5,'ENTJ':0.4,'ISTJ':0.4,'INFP':0.4,'ISTP':0.4 },
  'ISTP': { 'ISTP':1.0,'ENFJ':0.8,'ESTJ':0.8,'INFJ':0.6,'INTJ':0.6,'ISTJ':0.6,'ESTP':0.6,'INTP':0.6,'ENFP':0.5,'ENTP':0.5,'ISFP':0.5,'ESFP':0.5,'INFP':0.4,'ISFJ':0.4,'ENTJ':0.4,'ESFJ':0.4 },
  'ESTP': { 'ESTP':1.0,'ISTJ':0.8,'ISFJ':0.8,'ENTP':0.6,'ESTJ':0.6,'ISTP':0.6,'ESFP':0.6,'ENTJ':0.6,'ENFP':0.5,'INTJ':0.5,'ESFJ':0.5,'INTP':0.5,'INFJ':0.4,'ENFJ':0.4,'ISFP':0.4,'INFP':0.4 },
  'ISFP': { 'ISFP':1.0,'ESFJ':0.8,'ENFJ':0.8,'INFP':0.6,'ISFJ':0.6,'INTJ':0.6,'ISTP':0.6,'ESFP':0.6,'INFJ':0.5,'ENFP':0.5,'ISTJ':0.5,'ESTP':0.5,'ENTP':0.4,'ENTJ':0.4,'INTP':0.4,'ESTJ':0.4 },
  'ESFP': { 'ESFP':1.0,'ISTJ':0.8,'ISFJ':0.8,'ENFP':0.6,'ESTP':0.6,'ESFJ':0.6,'ISFP':0.6,'ENTJ':0.6,'INFJ':0.5,'INTJ':0.5,'ENFJ':0.5,'ISTP':0.5,'INFP':0.4,'ENTP':0.4,'INTP':0.4,'ESTJ':0.4 },
  'INTP': { 'INTP':1.0,'ESFJ':0.8,'ENTJ':0.8,'INTJ':0.6,'INFP':0.6,'ENTP':0.6,'ISTJ':0.6,'ISTP':0.6,'INFJ':0.5,'ENFP':0.5,'ISFJ':0.5,'ESTP':0.5,'ENFJ':0.4,'ESTJ':0.4,'ISFP':0.4,'ESFP':0.4 },
  'ENTJ': { 'ENTJ':1.0,'INTP':0.8,'ISFP':0.8,'INTJ':0.6,'ENTP':0.6,'ENFJ':0.6,'ESTJ':0.6,'ESFP':0.6,'INFJ':0.5,'ENFP':0.5,'ISTJ':0.5,'ESTP':0.5,'INFP':0.4,'ISFJ':0.4,'ISTP':0.4,'ESFJ':0.4 },
}

// 所有 MBTI 类型列表
export const MBTI_TYPES = Object.keys(MBTI_COMPAT)

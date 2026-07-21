const PHRASE_KEY = 'resonanceDay1Phrases';
const RULE_KEY = 'resonanceDay1CorrectionRules';

const BASE_PHRASES = [
  { id: 'water', text: '我要喝水', category: '生理需求' },
  { id: 'food', text: '我想吃饭', category: '生理需求' },
  { id: 'toilet', text: '我想上厕所', category: '生理需求' },
  { id: 'rest', text: '我想休息', category: '生理需求' },
  { id: 'turn', text: '请帮我翻身', category: '照护协助' },
  { id: 'sit', text: '请帮我坐起来', category: '照护协助' },
  { id: 'phone', text: '请帮我拿手机', category: '照护协助' },
  { id: 'headache', text: '我头疼', category: '疼痛不适' },
  { id: 'dizzy', text: '我头晕', category: '疼痛不适' },
  { id: 'unwell', text: '我不舒服', category: '疼痛不适' },
  { id: 'hello', text: '你好', category: '社交寒暄' },
  { id: 'thanks', text: '谢谢', category: '社交寒暄' },
  { id: 'wait', text: '请等一下', category: '社交寒暄' },
  { id: 'light', text: '请开灯', category: '家居日常' },
  { id: 'tv', text: '请换个台', category: '家居日常' },
  { id: 'happy', text: '我很开心', category: '情绪表达' },
  { id: 'anxious', text: '我很着急', category: '情绪表达' },
  { id: 'help', text: '救命，请帮帮我', category: '紧急求助' },
  { id: 'breath', text: '我喘不上气', category: '紧急求助' },
  { id: 'call120', text: '请帮我打120', category: '紧急求助' },
];

function read(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value || fallback;
  } catch (err) {
    return fallback;
  }
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[，。！？、,.!?；;：:\s]/g, '');
}

function getCustomPhrases() {
  const value = read(PHRASE_KEY, []);
  return Array.isArray(value) ? value : [];
}

function getAllPhrases() {
  return BASE_PHRASES.concat(getCustomPhrases());
}

function addPhrase(text, category) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return { error: '短语不能为空' };
  if (cleanText.length > 40) return { error: '短语不能超过40个字' };
  const existing = getAllPhrases().find((item) => item.text === cleanText);
  if (existing) return { error: '短语已经存在' };
  const item = {
    id: `custom-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    text: cleanText,
    category: category || '自定义',
    custom: true,
  };
  wx.setStorageSync(PHRASE_KEY, getCustomPhrases().concat(item));
  return { item };
}

function removePhrase(id) {
  wx.setStorageSync(PHRASE_KEY, getCustomPhrases().filter((item) => item.id !== id));
}

function getRules() {
  const rules = read(RULE_KEY, []);
  return Array.isArray(rules) ? rules : [];
}

function rememberCorrection(rawText, finalText) {
  const raw = String(rawText || '').trim();
  const finalValue = String(finalText || '').trim();
  if (!raw || !finalValue) return;
  const rules = getRules().filter((item) => item.raw !== raw);
  rules.unshift({ raw, finalText: finalValue, updatedAt: Date.now() });
  wx.setStorageSync(RULE_KEY, rules.slice(0, 100));
}

function score(input, phrase) {
  const left = normalize(input);
  const right = normalize(phrase);
  if (!left || !right) return 0;
  if (left === right) return 100;
  if (left.indexOf(right) >= 0) return 94;
  if (right.indexOf(left) >= 0) return 86;
  let matched = 0;
  for (let index = 0; index < right.length; index += 1) {
    if (left.indexOf(right[index]) >= 0) matched += 1;
  }
  return Math.round((matched / right.length) * 72);
}

function getCandidates(rawText, limit) {
  const raw = String(rawText || '').trim();
  const rules = getRules();
  const rule = rules.find((item) => normalize(item.raw) === normalize(raw));
  const candidates = getAllPhrases()
    .map((item) => ({ ...item, score: score(raw, item.text) }))
    .filter((item) => item.score >= 30)
    .sort((left, right) => right.score - left.score);
  if (rule && !candidates.some((item) => item.text === rule.finalText)) {
    candidates.unshift({ id: `rule-${Date.now()}`, text: rule.finalText, category: '已确认表达', score: 100 });
  }
  return candidates.slice(0, limit || 3);
}

module.exports = {
  BASE_PHRASES,
  getAllPhrases,
  getCustomPhrases,
  addPhrase,
  removePhrase,
  rememberCorrection,
  getCandidates,
};

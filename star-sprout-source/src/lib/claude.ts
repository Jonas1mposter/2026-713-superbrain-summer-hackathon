// ===== AI 分析 — DeepSeek API =====
// 兼容 OpenAI 格式

import { SYSTEM_PROMPT } from './prompts';
import type { AIAnalysis } from '@/types';

const BASE_URL = 'https://api.deepseek.com/v1';
const MODEL = 'deepseek-v4-flash';

function getApiKey(): string {
  const key = process.env.DEEPSEEK_API_KEY || process.env.ANTHROPIC_API_KEY;
  if (!key || key === 'your_api_key_here') {
    throw new Error('未配置 DEEPSEEK_API_KEY 环境变量');
  }
  return key;
}

async function chat(messages: Array<{ role: string; content: string }>, maxTokens = 2048): Promise<string> {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${getApiKey()}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      max_tokens: maxTokens,
      temperature: 0.7,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`DeepSeek API ${res.status}: ${err.substring(0, 200)}`);
  }

  const data = await res.json() as {
    choices: Array<{ message: { content: string } }>;
  };

  return data.choices[0]?.message?.content || '';
}

// ===== 分析单条观察 =====
export async function analyzeObservation(
  content: string,
  previousSummaries: string[]
): Promise<AIAnalysis> {
  const contextBlock = previousSummaries.length > 0
    ? `\n\n## 该孩子此前的观察摘要\n${previousSummaries.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
    : '';

  const userMessage = `请分析以下家长观察记录。${contextBlock}

## 本次观察
"${content}"

请返回你的分析 JSON。记住：提供的是可能性线索，不是确定性判断。`;

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userMessage },
  ];

  const text = await chat(messages, 2048);

  // 提取 JSON
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();

  try {
    return JSON.parse(jsonStr) as AIAnalysis;
  } catch {
    console.error('Parse error:', text.substring(0, 300));
    return {
      patterns: [{
        title: '值得继续观察',
        description: '这次的记录包含了一些有趣的细节。建议继续观察孩子在类似情境下的表现。',
        confidence: 'glimmer', relatedAbilities: [],
      }],
      possibilities: [], similarGlimmers: [],
      reflectiveQuestion: '下次在类似情境中，能否留意孩子花了多少时间、用了什么方式？',
      summary: '感谢你的记录。有时候一次观察不足以看到全貌，但每一次记录都是一束光。请继续记录。',
      caveat: '这只是 AI 看到的一种可能性，不是诊断——你比 AI 更了解你的孩子。',
    };
  }
}

// ===== 综合洞察 =====
export async function generateSynthesisInsights(
  observationContents: string[],
  patternSummaries: string[]
): Promise<{ overallSummary: string; emergingThemes: string[]; suggestedNextSteps: string[] }> {
  const msg = `以下是关于同一个孩子的多条观察记录和初步分析。

## 观察记录
${observationContents.map((c, i) => `${i + 1}. ${c}`).join('\n')}

## 初步分析摘要
${patternSummaries.map((s, i) => `${i + 1}. ${s}`).join('\n')}

请返回以下 JSON：
{
  "overallSummary": "一段温暖的整体性描述（4-6句话）",
  "emergingThemes": ["2-4个反复出现的主题"],
  "suggestedNextSteps": ["3-5个具体的下一步建议"]
}`;

  const text = await chat([{ role: 'user', content: msg }], 1024);
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/);
  const jsonStr = jsonMatch ? jsonMatch[1].trim() : text.trim();

  try {
    return JSON.parse(jsonStr);
  } catch {
    return {
      overallSummary: '每一次观察都是了解孩子的窗口。目前已经积累了一些有趣的线索。',
      emergingThemes: ['继续观察中'],
      suggestedNextSteps: ['保持记录习惯', '关注孩子自发投入的活动', '尝试给孩子更多选择的自由'],
    };
  }
}

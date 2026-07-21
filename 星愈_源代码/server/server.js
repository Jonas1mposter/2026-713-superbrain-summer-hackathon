/**
 * 星愈后端服务
 *
 * 提供接口：
 *   POST /api/recognize         - 食物图片识别（DeepSeek 视觉）
 *   POST /api/voice-recognize   - 语音口述识别（ASR + LLM 提取）
 *   POST /api/analyze           - 食物-延迟反应关联分析（LLM）
 *   POST /api/recommend         - 孤独症食谱推荐（数据库 + LLM 个性化）
 *   GET  /api/recipes           - 全部食谱列表（静态）
 *   GET  /api/health            - 健康检查
 *
 * 启动方式：
 *   cd server && npm install && npm start
 *
 * 环境变量（见 .env.example）：
 *   DEEPSEEK_API_KEY  - DeepSeek API Key（必填）
 *   DEEPSEEK_MODEL    - 模型名（默认 deepseek-v4-flash）
 *   PORT              - 服务端口（默认 3001）
 */

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import crypto from 'node:crypto';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';
const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions';

// 语音识别(ASR)配置 —— OpenAI Whisper 兼容格式
// 默认指向 DeepSeek，如不支持可改为 OpenAI（https://api.openai.com/v1）
const ASR_API_KEY = process.env.ASR_API_KEY || DEEPSEEK_API_KEY;
const ASR_BASE_URL = process.env.ASR_BASE_URL || 'https://api.deepseek.com/v1';
const ASR_MODEL = process.env.ASR_MODEL || 'whisper-large-v2';

// 中间件
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// 静态文件：让后端同时托管前端页面
const frontendDir = join(__dirname, '..', 'deploy');
// 开发便捷：自动把根目录最新 index.html 同步到 deploy，避免手动复制遗漏导致预览旧版
try {
  const _rootIdx = join(__dirname, '..', 'index.html');
  const _deployIdx = join(frontendDir, 'index.html');
  if (existsSync(_rootIdx)) {
    copyFileSync(_rootIdx, _deployIdx);
    console.log('[同步] 已将根目录 index.html 同步到 deploy/（开发防遗漏）');
  }
} catch (e) {
  console.warn('[同步] 自动同步失败（可忽略，手动复制即可）:', e.message);
}
app.use(express.static(frontendDir));

// ============================================
// POST /api/recognize — 食物图片识别
// ============================================
app.post('/api/recognize', async (req, res) => {
    try {
        const { image } = req.body;

        if (!image) {
            return res.status(400).json({ error: '缺少图片数据' });
        }

        if (!DEEPSEEK_API_KEY) {
            return res.status(500).json({
                error: '后端未配置 DEEPSEEK_API_KEY，请在 server/.env 中设置'
            });
        }

        // 确保 base64 带 data URI 前缀
        const imageUrl = image.startsWith('data:')
            ? image
            : `data:image/jpeg;base64,${image}`;

        console.log(`[识别] 调用 DeepSeek API，模型: ${DEEPSEEK_MODEL}，图片大小: ${(image.length / 1024).toFixed(0)}KB`);

        // 调用 DeepSeek 多模态 API
        const apiResponse = await fetch(DEEPSEEK_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
            },
            body: JSON.stringify({
                model: DEEPSEEK_MODEL,
                messages: [
                    {
                        role: 'system',
                        content: '你是一个食物识别助手。用户会发送餐食照片，你需要识别照片中能看到的所有食物。返回严格的 JSON 格式：{"foods": ["食物1", "食物2", ...]}。只返回 JSON，不要包含任何其他文字或解释。食物名称用简短中文，如"米饭""西兰花""鸡胸肉"等。如果无法识别或不是食物照片，返回 {"foods": []}。'
                    },
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: '请识别这张图片中的所有食物，返回 JSON 格式。' },
                            { type: 'image_url', image_url: { url: imageUrl } }
                        ]
                    }
                ],
                max_tokens: 500,
                temperature: 0.1
            })
        });

        if (!apiResponse.ok) {
            const errText = await apiResponse.text();
            console.error('[识别] DeepSeek API 错误:', apiResponse.status, errText);

            // 如果是模型不支持视觉的错误，给出明确提示
            if (apiResponse.status === 400 || apiResponse.status === 404) {
                return res.status(400).json({
                    error: `模型 ${DEEPSEEK_MODEL} 可能不支持图片输入。请在 server/.env 中将 DEEPSEEK_MODEL 改为 deepseek-v4-pro 后重试。`,
                    detail: errText
                });
            }

            return res.status(apiResponse.status).json({
                error: `DeepSeek API 返回错误 (${apiResponse.status})`,
                detail: errText
            });
        }

        const apiData = await apiResponse.json();
        const content = apiData.choices?.[0]?.message?.content || '';

        // 从返回文本中提取 JSON
        let foods = [];
        try {
            // 尝试直接解析
            let parsed = JSON.parse(content);
            foods = parsed.foods || [];
        } catch {
            // 尝试从 markdown 代码块中提取
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                try {
                    let parsed = JSON.parse(jsonMatch[0]);
                    foods = parsed.foods || [];
                } catch {
                    // 最终兜底：用正则提取食物数组
                    const foodsMatch = content.match(/"foods"\s*:\s*\[([\s\S]*?)\]/);
                    if (foodsMatch) {
                        foods = foodsMatch[1]
                            .split(',')
                            .map(f => f.replace(/[\[\]"'\s]/g, ''))
                            .filter(f => f.length > 0);
                    }
                }
            }
        }

        // 确保是数组
        if (!Array.isArray(foods)) foods = [];
        foods = foods.filter(f => typeof f === 'string' && f.trim().length > 0);

        console.log(`[识别] 成功！识别到 ${foods.length} 种食物: ${foods.join('、')}`);

        res.json({
            foods,
            model: DEEPSEEK_MODEL,
            usage: apiData.usage || null
        });

    } catch (err) {
        console.error('[识别] 服务异常:', err);
        res.status(500).json({
            error: '服务器内部错误',
            detail: err.message
        });
    }
});

// ============================================
// POST /api/voice-recognize — 语音识别
// 接收 base64 音频 → ASR 转文字 → LLM 提取食物
// ============================================
app.post('/api/voice-recognize', async (req, res) => {
    try {
        const { audio, mimeType } = req.body;

        if (!audio) {
            return res.status(400).json({ error: '缺少音频数据' });
        }

        if (!ASR_API_KEY) {
            return res.status(500).json({
                error: '后端未配置 ASR_API_KEY，请在 server/.env 中设置'
            });
        }

        // 1. base64 → Buffer → Blob
        const audioBuffer = Buffer.from(audio, 'base64');
        const audioType = mimeType || 'audio/webm';
        const audioBlob = new Blob([audioBuffer], { type: audioType });
        const ext = audioType.includes('mp4') ? 'mp4' : 'webm';

        console.log(`[语音] 调用 ASR API，模型: ${ASR_MODEL}，音频大小: ${(audioBuffer.length / 1024).toFixed(0)}KB`);

        // 2. 调用 ASR API (OpenAI Whisper 兼容格式)
        const formData = new FormData();
        formData.append('file', audioBlob, `recording.${ext}`);
        formData.append('model', ASR_MODEL);
        formData.append('language', 'zh');

        const asrResponse = await fetch(`${ASR_BASE_URL}/audio/transcriptions`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${ASR_API_KEY}`
            },
            body: formData
        });

        if (!asrResponse.ok) {
            const errText = await asrResponse.text();
            console.error('[语音] ASR API 错误:', asrResponse.status, errText);

            if (asrResponse.status === 404) {
                return res.status(400).json({
                    error: `ASR 接口不存在 (${ASR_BASE_URL}/audio/transcriptions)。请在 server/.env 中配置 ASR_BASE_URL 指向支持语音识别的服务，如 OpenAI: https://api.openai.com/v1`,
                    detail: errText
                });
            }

            return res.status(asrResponse.status).json({
                error: `语音识别 API 返回错误 (${asrResponse.status})`,
                detail: errText
            });
        }

        const asrData = await asrResponse.json();
        const text = asrData.text || '';

        console.log(`[语音] ASR 识别结果: "${text}"`);

        if (!text.trim()) {
            return res.json({ text: '', foods: [] });
        }

        // 3. 调用 DeepSeek LLM 从文字中提取食物
        let foods = [];
        if (DEEPSEEK_API_KEY) {
            console.log(`[语音] 调用 LLM 提取食物，模型: ${DEEPSEEK_MODEL}`);

            const llmResponse = await fetch(DEEPSEEK_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                },
                body: JSON.stringify({
                    model: DEEPSEEK_MODEL,
                    messages: [
                        {
                            role: 'system',
                            content: '你是一个食物关键词提取助手。从用户口述的饮食内容中提取食物名称。返回严格的 JSON 格式：{"foods": ["食物1", "食物2", ...]}。只返回 JSON，不要包含任何其他文字。食物名称用简短中文，如"米饭""西兰花""鸡胸肉"等。如果没有提到食物，返回 {"foods": []}。'
                        },
                        { role: 'user', content: text }
                    ],
                    max_tokens: 300,
                    temperature: 0.1
                })
            });

            if (llmResponse.ok) {
                const llmData = await llmResponse.json();
                const content = llmData.choices?.[0]?.message?.content || '';
                try {
                    foods = JSON.parse(content).foods || [];
                } catch {
                    const match = content.match(/\{[\s\S]*\}/);
                    if (match) {
                        try { foods = JSON.parse(match[0]).foods || []; } catch {}
                    }
                }
                if (!Array.isArray(foods)) foods = [];
                foods = foods.filter(f => typeof f === 'string' && f.trim().length > 0);
                console.log(`[语音] LLM 提取食物: ${foods.join('、') || '(无)'}`);
            }
        }

        res.json({ text, foods });

    } catch (err) {
        console.error('[语音] 服务异常:', err);
        res.status(500).json({
            error: '服务器内部错误',
            detail: err.message
        });
    }
});

// ============================================
// POST /api/analyze — 食物-延迟反应关联分析
// 接收 records 数组 → LLM 分析规律/警示/建议
// ============================================
app.post('/api/analyze', async (req, res) => {
    try {
        const { records, childName } = req.body;

        if (!records || !Array.isArray(records)) {
            return res.status(400).json({ error: '缺少 records 数组' });
        }

        if (!DEEPSEEK_API_KEY) {
            return res.status(500).json({ error: '后端未配置 DEEPSEEK_API_KEY' });
        }

        if (records.length === 0) {
            return res.json({
                patterns: ['暂无足够数据，建议先记录几次饮食和反应。'],
                warnings: [],
                advice: ['坚持记录1-2周后，系统会识别出食物与反应的关联规律。'],
                foodRisks: []
            });
        }

        // 构建精简的记录数据（去除图片等大字段）
        const slimRecords = records.map(r => ({
            date: r.date,
            time: r.time,
            mealType: r.mealType,
            mealTime: r.mealTime,
            foods: r.foods || [],
            otherItems: r.otherItems || [],
            observations: (r.observations || []).map(o => ({
                delayMinutes: o.delayMinutes,
                delayLabel: minutesToLabel(o.delayMinutes),
                reactions: o.reactions || [],
                customText: o.customText || '',
                note: o.note || ''
            })),
            // 兼容旧数据
            oldReactions: r.reactions || [],
            oldTimeRange: r.timeRange
        }));

        const systemPrompt = `你是一位专业的儿童营养与行为分析助手，专门帮助自闭症/特殊需求儿童的家长识别食物与孩子身体反应之间的关联。

你的任务是分析用户提供的饮食记录和观察数据，找出：
1. 食物与延迟反应之间的关联规律（注意反应可能延迟数小时甚至数天）
2. 反复出现的可疑食物组合
3. 需要警示的高风险关联
4. 给家长的具体观察建议

请基于证据说话，没有数据支持时不要编造。返回严格的 JSON 格式：

{
  "patterns": ["规律1", "规律2", ...],
  "warnings": ["警示1", ...],
  "advice": ["建议1", "建议2", ...],
  "foodRisks": [
    {"food": "食物名", "risk": "风险描述", "evidence": "证据记录数"},
    ...
  ]
}

只返回 JSON，不要其他文字。`;

        const userPrompt = `孩子：${childName || '宝贝'}
记录周期：${slimRecords.length} 条记录
以下是详细数据：

${JSON.stringify(slimRecords, null, 2)}

请分析这些记录，输出 JSON 格式的关联分析结果。`;

        console.log(`[分析] 调用 LLM 关联分析，记录数: ${records.length}`);

        const llmResponse = await fetch(DEEPSEEK_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
            },
            body: JSON.stringify({
                model: DEEPSEEK_MODEL,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                ],
                max_tokens: 2000,
                temperature: 0.3
            })
        });

        if (!llmResponse.ok) {
            const errText = await llmResponse.text();
            console.error('[分析] LLM 错误:', llmResponse.status, errText);
            return res.status(llmResponse.status).json({
                error: `LLM 分析失败 (${llmResponse.status})`,
                detail: errText
            });
        }

        const llmData = await llmResponse.json();
        const content = llmData.choices?.[0]?.message?.content || '';

        // 解析 JSON
        let analysis = { patterns: [], warnings: [], advice: [], foodRisks: [] };
        try {
            analysis = JSON.parse(content);
        } catch {
            const match = content.match(/\{[\s\S]*\}/);
            if (match) {
                try { analysis = JSON.parse(match[0]); } catch {}
            }
        }

        // 兜底
        analysis.patterns = Array.isArray(analysis.patterns) ? analysis.patterns : [];
        analysis.warnings = Array.isArray(analysis.warnings) ? analysis.warnings : [];
        analysis.advice = Array.isArray(analysis.advice) ? analysis.advice : [];
        analysis.foodRisks = Array.isArray(analysis.foodRisks) ? analysis.foodRisks : [];

        console.log(`[分析] 完成，输出 ${analysis.patterns.length} 条规律，${analysis.warnings.length} 条警示`);

        res.json({
            ...analysis,
            recordCount: records.length,
            model: DEEPSEEK_MODEL
        });

    } catch (err) {
        console.error('[分析] 服务异常:', err);
        res.status(500).json({ error: '服务器内部错误', detail: err.message });
    }
});

function minutesToLabel(min) {
    if (min < 60) return min + '分钟';
    if (min < 1440) return (min / 60) + '小时';
    return (min / 1440) + '天';
}

// ============================================
// POST /api/recommend — 孤独症食谱推荐
// 根据用户的高频食物/反应/维度统计，从食谱数据库匹配
// 可选调用 LLM 生成个性化解释
// ============================================
import { RECIPES, RISK_FOODS, recommendRecipes } from './recipes.js';

app.post('/api/recommend', async (req, res) => {
    try {
        let {
            records = [],
            topFoods = [],
            topReactions = [],
            dimensionStats = {},
            foodRisks = [],
            childName = '宝贝',
            childAge = '',
            scenario = 'general'
        } = req.body || {};

        // 如果传了 records 但没传统计字段，自动计算
        if (Array.isArray(records) && records.length > 0) {
            if (topFoods.length === 0) {
                const fc = {};
                records.forEach(r => (r.foods || []).forEach(f => { fc[f] = (fc[f] || 0) + 1; }));
                topFoods = Object.entries(fc).sort((a, b) => b[1] - a[1]).slice(0, 15).map(x => x[0]);
            }
            if (topReactions.length === 0) {
                const rc = {};
                records.forEach(r => (r.reactions || []).forEach(rx => { rc[rx] = (rc[rx] || 0) + 1; }));
                topReactions = Object.entries(rc).sort((a, b) => b[1] - a[1]).slice(0, 15).map(x => x[0]);
            }
            if (Object.keys(dimensionStats).length === 0) {
                // 从 records 推算各维度数量
                // 注意：维度分类依赖前端 reactionDimensions 字典，
                // 这里用一组常见关键词做粗略分类
                const moodKW = ['烦','哭','闹','怒','情绪','烦躁','易怒','哭闹','发脾气','低落'];
                const behaviorKW = ['多动','注意力','专注','坐不住','重复','刻板','自伤','攻击','撞头','咬'];
                const skinKW = ['疹','痒','皮','荨麻疹','湿疹','红','过敏'];
                const gutKW = ['便','腹','泻','便秘','消化','胀气','呕吐','反胃'];
                const dim = { mood: 0, behavior: 0, skin: 0, gut: 0 };
                records.forEach(r => (r.reactions || []).forEach(rx => {
                    if (moodKW.some(k => rx.includes(k))) dim.mood++;
                    else if (behaviorKW.some(k => rx.includes(k))) dim.behavior++;
                    else if (skinKW.some(k => rx.includes(k))) dim.skin++;
                    else if (gutKW.some(k => rx.includes(k))) dim.gut++;
                }));
                dimensionStats = dim;
            }
        }

        console.log(`[推荐] 收到请求 - topFoods: ${topFoods.length}, topReactions: ${topReactions.length}, dim: ${JSON.stringify(dimensionStats)}, records: ${records.length}`);

        // 1. 从数据库匹配基础推荐
        const matched = recommendRecipes({
            topReactions,
            topFoods,
            dimensionStats,
            limit: 4
        });

        // 2. 收集用户记录中已有的风险
        const matchedRisks = [];
        if (Array.isArray(foodRisks) && foodRisks.length > 0) {
            matchedRisks.push(...foodRisks.map(fr => ({
                source: 'user_data',
                food: fr.food,
                risk: fr.risk,
                evidence: fr.evidence
            })));
        }

        // 3. 检查用户高频食物中是否命中数据库风险食物
        const riskyFoodMatches = [];
        topFoods.forEach(food => {
            RISK_FOODS.forEach(rf => {
                rf.examples.forEach(ex => {
                    if (food.includes(ex) || ex.includes(food)) {
                        if (!riskyFoodMatches.find(r => r.food === food && r.category === rf.name)) {
                            riskyFoodMatches.push({
                                source: 'database',
                                food: food,
                                risk: rf.risk,
                                category: rf.name
                            });
                        }
                    }
                });
            });
        });

        // 4. 调用 LLM 生成个性化推荐理由
        let personalizedAdvice = '';
        let recipeExplanations = {};

        if (DEEPSEEK_API_KEY && matched.length > 0) {
            try {
                const recipesBrief = matched.map(r => `id=${r.id}, name=${r.name}, tags=${r.tags.join('/')}, suitableFor=${r.suitableFor.join('/')}`).join('\n');
                const userDim = `情绪${dimensionStats.mood || 0}, 行为${dimensionStats.behavior || 0}, 皮肤${dimensionStats.skin || 0}, 肠胃${dimensionStats.gut || 0}`;
                const llmResponse = await fetch(DEEPSEEK_API_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
                    },
                    body: JSON.stringify({
                        model: DEEPSEEK_MODEL,
                        messages: [
                            {
                                role: 'system',
                                content: `你是孤独症儿童营养顾问。基于用户数据，从已选食谱中给出个性化推荐理由和补充建议。返回严格 JSON 格式：
{
  "personalizedAdvice": "整体建议（2-3句话）",
  "recipeExplanations": {
    "<recipeId>": "为什么这个食谱适合这个孩子（1-2句话）"
  }
}
只返回 JSON，不要其他文字。`
                            },
                            {
                                role: 'user',
                                content: `孩子：${childName}${childAge ? '，' + childAge : ''}
高频反应标签：${topReactions.slice(0, 8).join('、') || '暂无'}
各维度反应数：${userDim}
高频摄入食物：${topFoods.slice(0, 10).join('、') || '暂无'}

候选食谱（按相关度排序）：
${recipesBrief}

请返回 JSON 格式的个性化推荐。`
                            }
                        ],
                        max_tokens: 800,
                        temperature: 0.5
                    })
                });

                if (llmResponse.ok) {
                    const llmData = await llmResponse.json();
                    const content = llmData.choices?.[0]?.message?.content || '';
                    let parsed = null;
                    try {
                        parsed = JSON.parse(content);
                    } catch {
                        const match = content.match(/\{[\s\S]*\}/);
                        if (match) {
                            try { parsed = JSON.parse(match[0]); } catch {}
                        }
                    }
                    if (parsed) {
                        personalizedAdvice = parsed.personalizedAdvice || '';
                        recipeExplanations = parsed.recipeExplanations || {};
                    }
                    console.log(`[推荐] LLM 生成完成 - advice: ${personalizedAdvice.length}字, explanations: ${Object.keys(recipeExplanations).length}条`);
                } else {
                    console.warn('[推荐] LLM 失败，使用本地说明');
                }
            } catch (llmErr) {
                console.error('[推荐] LLM 调用异常:', llmErr.message);
            }
        }

        // 5. 如果 LLM 没给出某食谱的解释，用食谱自带的 benefits 兜底
        matched.forEach(r => {
            if (!recipeExplanations[r.id]) {
                recipeExplanations[r.id] = r.benefits;
            }
        });

        // 6. 兜底：生成通用建议
        if (!personalizedAdvice) {
            const dim = [];
            if ((dimensionStats.mood || 0) > 0) dim.push('情绪');
            if ((dimensionStats.behavior || 0) > 0) dim.push('行为');
            if ((dimensionStats.skin || 0) > 0) dim.push('皮肤');
            if ((dimensionStats.gut || 0) > 0) dim.push('肠胃');
            personalizedAdvice = dim.length > 0
                ? `建议优先尝试富含Omega-3、无人工添加的食谱，特别关注${dim.join('、')}维度的反应。所有食谱均按孤独症饮食研究筛选（GFCF/无色素/优质蛋白）。`
                : '建议日常以无麸质无酪蛋白、少加工、富Omega-3的饮食为主，逐步建立孩子的食物反应基线。';
        }

        console.log(`[推荐] 完成 - 返回 ${matched.length} 个食谱, ${matchedRisks.length + riskyFoodMatches.length} 个风险提示`);

        res.json({
            recipes: matched,
            recipeExplanations,
            personalizedAdvice,
            riskFoods: {
                fromUserData: matchedRisks,
                fromDatabase: riskyFoodMatches
            },
            model: DEEPSEEK_MODEL,
            totalRecipes: RECIPES.length
        });

    } catch (err) {
        console.error('[推荐] 服务异常:', err);
        res.status(500).json({ error: '服务器内部错误', detail: err.message });
    }
});

// ============================================
// GET /api/recipes — 获取全部食谱（不需要LLM）
// ============================================
app.get('/api/recipes', (req, res) => {
    res.json({
        recipes: RECIPES,
        riskFoods: RISK_FOODS,
        total: RECIPES.length
    });
});

// ============================================
// 公开记录存储（JSON 文件）
// ============================================
import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from 'fs';
import { DatabaseSync } from 'node:sqlite';

const PUBLIC_RECORDS_FILE = join(__dirname, 'public_records.json');

function loadPublicRecords() {
    try {
        if (existsSync(PUBLIC_RECORDS_FILE)) {
            return JSON.parse(readFileSync(PUBLIC_RECORDS_FILE, 'utf8'));
        }
    } catch (e) {
        console.error('[公开记录] 读取失败:', e.message);
    }
    return { records: [], stats: { totalRecords: 0, totalFoods: 0 } };
}

function savePublicRecords(data) {
    try {
        writeFileSync(PUBLIC_RECORDS_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error('[公开记录] 保存失败:', e.message);
    }
}

function rebuildStats(records) {
    const foodSet = new Set();
    let totalReactions = 0;
    records.forEach(r => {
        (r.foods || []).forEach(f => foodSet.add(typeof f === 'string' ? f : f.name || f));
        (r.observations || []).forEach(o => totalReactions += (o.reactions || []).length);
    });
    return {
        totalRecords: records.length,
        totalFoods: foodSet.size,
        avgReactions: records.length > 0 ? (totalReactions / records.length).toFixed(1) : '-'
    };
}

function anonymizeRecord(record) {
    // 移除所有用户身份信息，只保留观察数据
    return {
        id: record.id || Date.now(),
        foods: record.foods || [],
        foodDetails: (record.foodDetails || []).map(d => ({ name: d.name, category: d.category })),
        mealType: record.mealType,
        observations: record.observations || [],
        note: (record.note || '').substring(0, 100),
        imageBase64: record.imageBase64 ? record.imageBase64.substring(0, 200) : null,
        submittedAt: new Date().toISOString()
    };
}

// ============================================
// POST /api/public-records — 提交公开记录
// ============================================
app.post('/api/public-records', async (req, res) => {
    try {
        const { foods, foodDetails, mealType, observations, note, imageBase64 } = req.body || {};

        if (!foods || foods.length === 0) {
            return res.status(400).json({ error: '至少需要一种食材' });
        }

        // 匿名化处理
        const anonymized = anonymizeRecord({ foods, foodDetails, mealType, observations, note, imageBase64 });

        // 去重：相同食材+反应组合不重复添加
        const db = loadPublicRecords();
        const isDuplicate = db.records.some(r => {
            const rFoods = (r.foods || []).sort().join(',');
            const aFoods = (anonymized.foods || []).sort().join(',');
            const rReactions = (r.observations || []).flatMap(o => o.reactions || []).sort().join(',');
            const aReactions = (anonymized.observations || []).flatMap(o => o.reactions || []).sort().join(',');
            return rFoods === aFoods && rReactions === aReactions;
        });

        if (!isDuplicate) {
            db.records.unshift(anonymized);
            // 最多保留1000条
            if (db.records.length > 1000) db.records = db.records.slice(0, 1000);
            db.stats = rebuildStats(db.records);
            savePublicRecords(db);
        }

        console.log(`[公开记录] 新增${isDuplicate ? '(重复跳过)' : ''} - 食材: ${foods.join(',')} 总计: ${db.stats.totalRecords}条`);

        res.json({
            success: true,
            duplicate: isDuplicate,
            stats: db.stats
        });
    } catch (err) {
        console.error('[公开记录] 错误:', err.message);
        res.status(500).json({ error: '服务器内部错误' });
    }
});

// ============================================
// GET /api/public-records — 查询公开记录
// 支持筛选：?search=牛奶&dimension=emotion&delay=short
// ============================================
app.get('/api/public-records', (req, res) => {
    try {
        const { search = '', dimension = '', delay = '' } = req.query;
        const db = loadPublicRecords();
        let records = db.records;

        // 搜索筛选
        if (search) {
            const s = search.toLowerCase();
            records = records.filter(r =>
                (r.foods || []).some(f => (typeof f === 'string' ? f : f.name).toLowerCase().includes(s))
            );
        }

        // 维度筛选
        if (dimension && dimension !== 'all') {
            records = records.filter(r => {
                const dimTags = [];
                (r.observations || []).forEach(o => {
                    (o.reactions || []).forEach(tag => dimTags.push(tag));
                });
                // 简单匹配：检查是否有该维度的标签
                const dimKeyMap = {
                    emotion: ['情绪', '烦躁', '平静', '哭闹', '亢奋', '低落', '焦虑', '兴奋', '平稳'],
                    behavior: ['行为', '多动', '刻板', '攻击', '重复', '回避', '专注', '不安', '正常'],
                    skin: ['皮肤', '疹', '红', '痒', '干燥', '脱屑', '泛', '异常'],
                    gut: ['肠胃', '腹泻', '便秘', '腹', '胀', '拉', '稀', '吐', '屁', '便', '异常'],
                    sleep: ['睡眠', '入睡', '夜醒', '安稳', '梦', '早醒']
                };
                const keywords = dimKeyMap[dimension] || [];
                return dimTags.some(t => keywords.some(k => t.includes(k)));
            });
        }

        // 延迟时间筛选
        if (delay && delay !== 'all') {
            records = records.filter(r => {
                return (r.observations || []).some(o => {
                    const d = o.delayMinutes || 0;
                    if (delay === 'short') return d <= 120;
                    if (delay === 'medium') return d > 120 && d <= 1440;
                    if (delay === 'long') return d > 1440;
                    return false;
                });
            });
        }

        // 返回最新50条
        res.json({
            records: records.slice(0, 50),
            stats: db.stats
        });
    } catch (err) {
        console.error('[公开记录查询] 错误:', err.message);
        res.status(500).json({ error: '查询失败' });
    }
});

// ============================================
// GET /api/food-stats/:foodName — 食材详细统计
// ============================================
app.get('/api/food-stats/:foodName', (req, res) => {
    try {
        const foodName = decodeURIComponent(req.params.foodName);
        const db = loadPublicRecords();

        const related = db.records.filter(r =>
            (r.foods || []).some(f => {
                const fn = typeof f === 'string' ? f : f.name;
                return fn.includes(foodName) || foodName.includes(fn);
            })
        );

        // 统计各维度反应频率
        const reactionCounts = {};
        const delayDistribution = { short: 0, medium: 0, long: 0 };

        related.forEach(r => {
            (r.observations || []).forEach(o => {
                const d = o.delayMinutes || 0;
                if (d <= 120) delayDistribution.short++;
                else if (d <= 1440) delayDistribution.medium++;
                else delayDistribution.long++;

                (o.reactions || []).forEach(tag => {
                    reactionCounts[tag] = (reactionCounts[tag] || 0) + 1;
                });
            });
        });

        // 按频率排序
        const topReactions = Object.entries(reactionCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([name, count]) => ({ name, count }));

        res.json({
            foodName,
            totalCases: related.length,
            topReactions,
            delayDistribution,
            recentCases: related.slice(0, 5).map(r => ({
                mealType: r.mealType,
                reactions: (r.observations || []).flatMap(o => o.reactions || []),
                note: r.note,
                submittedAt: r.submittedAt
            }))
        });
    } catch (err) {
        console.error('[食材统计] 错误:', err.message);
        res.status(500).json({ error: '统计失败' });
    }
});
// ============================================
// 用户账户系统（注册 / 登录 / 微信登录）
// 数据持久化于 server/data/users.db（SQLite, node:sqlite）
// 密码使用 scrypt 加盐哈希；session token 存于 sessions 表
// ============================================
const USERS_FILE = join(__dirname, 'users.json'); // 旧文件，仅用于一次性迁移
const DB_PATH = join(__dirname, 'data', 'users.db');

// 确保 data 目录存在
try { mkdirSync(join(__dirname, 'data'), { recursive: true }); } catch (e) {}

const db = new DatabaseSync(DB_PATH);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    phone           TEXT UNIQUE,
    salt            TEXT,
    password_hash   TEXT,
    nickname        TEXT,
    wechat_unionid  TEXT UNIQUE,
    wechat_openid   TEXT,
    wechat_nickname TEXT,
    avatar          TEXT,
    created_at      TEXT,
    updated_at      TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER,
    created_at TEXT,
    expires_at TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

function hashPassword(pwd, salt) {
    return crypto.scryptSync(String(pwd), salt, 32).toString('hex');
}

function isValidPhone(p) {
    return typeof p === 'string' && /^1[3-9]\d{9}$/.test(p);
}

function genToken() {
    return crypto.randomBytes(24).toString('hex');
}

function nowISO() { return new Date().toISOString(); }

// 从旧 users.json 一次性迁移到 SQLite
function migrateFromUsersJson() {
    try {
        if (existsSync(USERS_FILE)) {
            const old = JSON.parse(readFileSync(USERS_FILE, 'utf8'));
            if (Array.isArray(old) && old.length) {
                const ins = db.prepare(
                    'INSERT OR IGNORE INTO users (phone, salt, password_hash, nickname, created_at) VALUES (?, ?, ?, ?, ?)'
                );
                const tx = db.transaction((rows) => {
                    for (const u of rows) {
                        ins.run(u.phone, u.salt || '', u.passwordHash || '', u.nickname || '', u.createdAt || nowISO());
                    }
                });
                tx(old);
                console.log(`[用户] 已从 users.json 迁移 ${old.length} 个账号到 SQLite`);
            }
        }
    } catch (e) {
        console.warn('[用户] 迁移 users.json 失败（可忽略）:', e.message);
    }
}
migrateFromUsersJson();

// 注册：校验手机号/密码强度/是否重复，写入 SQLite
app.post('/api/register', (req, res) => {
    try {
        const { phone, password, nickname } = req.body || {};
        if (!phone || !password) {
            return res.status(400).json({ error: '手机号和密码不能为空' });
        }
        if (!isValidPhone(phone)) {
            return res.status(400).json({ error: '请输入正确的 11 位手机号' });
        }
        const pwd = String(password);
        if (pwd.length < 6 || pwd.length > 20) {
            return res.status(400).json({ error: '密码需为 6-20 位字母或数字' });
        }
        const exists = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone);
        if (exists) {
            return res.status(409).json({ error: '该手机号已注册，请直接登录' });
        }
        const salt = crypto.randomBytes(16).toString('hex');
        const passwordHash = hashPassword(pwd, salt);
        const createdAt = nowISO();
        db.prepare('INSERT INTO users (phone, salt, password_hash, nickname, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(phone, salt, passwordHash, (nickname || '').toString().slice(0, 20), createdAt, createdAt);
        console.log(`[用户] 新注册: ${phone}`);
        res.json({ success: true, phone, nickname: (nickname || '').toString().slice(0, 20) });
    } catch (err) {
        console.error('[注册] 错误:', err.message);
        res.status(500).json({ error: '服务器内部错误' });
    }
});

// 登录：校验手机号存在 + 密码正确，返回 token 并写入 session
app.post('/api/login', (req, res) => {
    try {
        const { phone, password } = req.body || {};
        if (!phone || !password) {
            return res.status(400).json({ error: '手机号和密码不能为空' });
        }
        const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
        if (!user) {
            return res.status(401).json({ error: '该账号未注册，请先注册' });
        }
        if (hashPassword(password, user.salt) !== user.password_hash) {
            return res.status(401).json({ error: '密码错误，请重试' });
        }
        const token = genToken();
        const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180).toISOString(); // 6 个月
        db.prepare('INSERT OR REPLACE INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
            .run(token, user.id, nowISO(), expiresAt);
        console.log(`[用户] 登录成功: ${phone}`);
        res.json({ success: true, token, phone: user.phone, nickname: user.nickname || '', userId: user.id });
    } catch (err) {
        console.error('[登录] 错误:', err.message);
        res.status(500).json({ error: '服务器内部错误' });
    }
});

// 校验 token：返回当前用户信息（前端恢复会话用）
app.get('/api/me', (req, res) => {
    try {
        const auth = req.headers.authorization || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : (req.query.token || '');
        if (!token) return res.status(401).json({ error: '未登录' });
        const sess = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
        if (!sess) return res.status(401).json({ error: '登录已过期' });
        if (new Date(sess.expires_at).getTime() < Date.now()) return res.status(401).json({ error: '登录已过期' });
        const user = db.prepare('SELECT id, phone, nickname, wechat_nickname, avatar FROM users WHERE id = ?').get(sess.user_id);
        if (!user) return res.status(401).json({ error: '用户不存在' });
        res.json({ success: true, user: { id: user.id, phone: user.phone, nickname: user.nickname || user.wechat_nickname || '', avatar: user.avatar || '' } });
    } catch (err) {
        console.error('[me] 错误:', err.message);
        res.status(500).json({ error: '服务器内部错误' });
    }
});

// ---- 微信登录（公众号网页授权 OAuth2）----
const WECHAT_APPID = process.env.WECHAT_APPID || '';
const WECHAT_SECRET = process.env.WECHAT_SECRET || '';
const WECHAT_REDIRECT_URI = process.env.WECHAT_REDIRECT_URI || `http://localhost:${PORT}/api/wechat/callback`;

// 前端调用：获取微信授权跳转地址
app.get('/api/wechat/authorize', (req, res) => {
    if (!WECHAT_APPID) {
        return res.status(501).json({ error: '微信登录未配置（缺少 WECHAT_APPID 环境变量）' });
    }
    const state = crypto.randomBytes(8).toString('hex');
    const redirectUri = encodeURIComponent(WECHAT_REDIRECT_URI);
    const url = `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${WECHAT_APPID}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_userinfo&state=${state}#wechat_redirect`;
    res.json({ url });
});

// 微信回调：code 换 token → 用户信息 → 入库 → 重定向回前端并附带登录态
app.get('/api/wechat/callback', async (req, res) => {
    try {
        const { code } = req.query;
        if (!code) return res.status(400).send('缺少 code 参数');
        if (!WECHAT_APPID || !WECHAT_SECRET) {
            return res.status(501).send('微信登录未正确配置（请在服务端配置 WECHAT_APPID / WECHAT_SECRET）');
        }
        // 1) code → access_token + openid
        const tokenResp = await fetch(`https://api.weixin.qq.com/sns/oauth2/access_token?appid=${WECHAT_APPID}&secret=${WECHAT_SECRET}&code=${code}&grant_type=authorization_code`);
        const tokenData = await tokenResp.json();
        if (tokenData.errcode) {
            return res.status(400).send('微信授权失败: ' + (tokenData.errmsg || tokenData.errcode));
        }
        const { access_token, openid, unionid } = tokenData;
        // 2) 获取用户信息
        let wxNick = '微信用户', wxAvatar = '', wxUnion = unionid || '';
        try {
            const userResp = await fetch(`https://api.weixin.qq.com/sns/userinfo?access_token=${access_token}&openid=${openid}&lang=zh_CN`);
            const u = await userResp.json();
            if (!u.errcode) {
                wxNick = u.nickname || wxNick;
                wxAvatar = u.headimgurl || '';
                wxUnion = u.unionid || wxUnion;
            }
        } catch (e) { /* 获取用户信息失败则用默认值 */ }
        // 3) 入库 / 更新
        const createdAt = nowISO();
        let user = wxUnion ? db.prepare('SELECT * FROM users WHERE wechat_unionid = ?').get(wxUnion) : null;
        if (!user && openid) user = db.prepare('SELECT * FROM users WHERE wechat_openid = ?').get(openid);
        if (!user) {
            db.prepare('INSERT INTO users (phone, salt, password_hash, nickname, wechat_unionid, wechat_openid, wechat_nickname, avatar, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
                .run('', '', '', wxNick, wxUnion, openid, wxNick, wxAvatar, createdAt, createdAt);
            user = db.prepare('SELECT * FROM users WHERE wechat_openid = ?').get(openid);
        } else {
            db.prepare('UPDATE users SET wechat_openid=?, wechat_nickname=?, avatar=?, updated_at=? WHERE id=?')
                .run(openid, wxNick, wxAvatar, nowISO(), user.id);
        }
        // 4) 生成会话 token 并重定向回前端
        const token = genToken();
        const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180).toISOString();
        db.prepare('INSERT OR REPLACE INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(token, user.id, nowISO(), expiresAt);

        const target = `/?wechat_login=1&token=${encodeURIComponent(token)}&nickname=${encodeURIComponent(user.nickname || wxNick)}&phone=${encodeURIComponent(user.phone || '')}`;
        res.redirect(target);
    } catch (err) {
        console.error('[微信回调] 错误:', err.message);
        res.status(500).send('微信登录处理异常');
    }
});

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        model: DEEPSEEK_MODEL,
        apiKeyConfigured: !!DEEPSEEK_API_KEY,
        asrModel: ASR_MODEL,
        asrBaseUrl: ASR_BASE_URL,
        asrKeyConfigured: !!ASR_API_KEY,
        timestamp: new Date().toISOString()
    });
});

// ============================================
// 启动服务
// ============================================
app.listen(PORT, () => {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`  星愈后端服务已启动`);
    console.log(`  前端页面: http://localhost:${PORT}`);
    console.log(`  图片识别: http://localhost:${PORT}/api/recognize`);
    console.log(`  语音识别: http://localhost:${PORT}/api/voice-recognize`);
    console.log(`  关联分析: http://localhost:${PORT}/api/analyze`);
    console.log(`  食谱推荐: http://localhost:${PORT}/api/recommend`);
    console.log(`  食谱列表: http://localhost:${PORT}/api/recipes`);
    console.log(`  公开记录: http://localhost:${PORT}/api/public-records`);
    console.log(`  食材统计: http://localhost:${PORT}/api/food-stats/:name`);
    console.log(`  用户注册: http://localhost:${PORT}/api/register`);
    console.log(`  用户登录: http://localhost:${PORT}/api/login`);
    console.log(`  会话校验: http://localhost:${PORT}/api/me`);
    console.log(`  微信授权: http://localhost:${PORT}/api/wechat/authorize`);
    console.log(`  微信回调: http://localhost:${PORT}/api/wechat/callback`);
    console.log(`  健康检查: http://localhost:${PORT}/api/health`);
    console.log(`  ────────────────────────────────────`);
    const pubDb = loadPublicRecords();
    console.log(`  公开案例: ${pubDb.stats.totalRecords}条 · ${pubDb.stats.totalFoods}种食材`);

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
});

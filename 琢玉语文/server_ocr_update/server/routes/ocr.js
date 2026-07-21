const express = require('express');
const config = require('../config');
const router = express.Router();

/**
 * 豆包视觉模型 OCR 接口
 * POST /api/ocr/recognize
 * body: { image: "data:image/jpeg;base64,..." }
 * 返回: { success: true, text: "识别到的文字" }
 */
router.post('/recognize', async (req, res) => {
    try {
        const { image } = req.body;
        if (!image) {
            return res.status(400).json({ success: false, message: '缺少图片数据' });
        }

        const { apiKey, apiUrl, model } = config.doubao;

        // 调用豆包视觉模型，要求识别图片中的全部文字
        const resp = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: model,
                input: [
                    {
                        role: 'user',
                        content: [
                            {
                                type: 'input_image',
                                image_url: image
                            },
                            {
                                type: 'input_text',
                                text: '请识别这张试卷图片中的所有文字内容，按照原文格式逐行输出，不要添加任何解释或标注。如果是题目，保留题号和选项格式。'
                            }
                        ]
                    }
                ]
            })
        });

        if (!resp.ok) {
            const errText = await resp.text();
            console.error('豆包API错误:', resp.status, errText);
            return res.status(502).json({
                success: false,
                message: `OCR服务返回错误(${resp.status})`
            });
        }

        const data = await resp.json();

        // 解析豆包 responses API 返回结构
        // data.output 是数组，包含 type:"reasoning"（思考过程，跳过）和 type:"message"（实际输出）
        // message 的 content 是数组，包含 type:"output_text" 的 text 字段
        let text = '';
        if (Array.isArray(data.output)) {
            for (const item of data.output) {
                if (item.type === 'message' && Array.isArray(item.content)) {
                    text = item.content
                        .filter(c => c.type === 'output_text' && c.text)
                        .map(c => c.text)
                        .join('\n');
                    if (text) break;
                }
            }
        }
        // 兼容其他可能格式
        if (!text && data.output_text) text = data.output_text;
        if (!text && data.choices && data.choices[0]) {
            text = data.choices[0].message?.content || '';
        }

        if (!text) {
            console.error('豆包API返回结构:', JSON.stringify(data).slice(0, 800));
            return res.status(500).json({
                success: false,
                message: 'OCR服务返回数据格式异常'
            });
        }

        res.json({ success: true, text: text });

    } catch (error) {
        console.error('OCR路由错误:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'OCR识别失败'
        });
    }
});

module.exports = router;

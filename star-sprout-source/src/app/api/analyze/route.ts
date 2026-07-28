import { NextRequest, NextResponse } from 'next/server';
import { analyzeObservation } from '@/lib/claude';
import type { AnalyzeRequest, AnalyzeResponse } from '@/types';

export async function POST(request: NextRequest) {
  try {
    const body: AnalyzeRequest = await request.json();

    if (!body.content || body.content.trim().length === 0) {
      const errorResponse: AnalyzeResponse = {
        analysis: {
          patterns: [],
          possibilities: [],
          similarGlimmers: [],
          reflectiveQuestion: '',
          summary: '',
          caveat: '',
        },
        error: '请提供观察内容。',
      };
      return NextResponse.json(errorResponse, { status: 400 });
    }

    if (body.content.length > 2000) {
      const errorResponse: AnalyzeResponse = {
        analysis: {
          patterns: [],
          possibilities: [],
          similarGlimmers: [],
          reflectiveQuestion: '',
          summary: '',
          caveat: '',
        },
        error: '观察内容过长，请控制在 2000 字以内。',
      };
      return NextResponse.json(errorResponse, { status: 400 });
    }

    const analysis = await analyzeObservation(
      body.content,
      body.previousObservations ?? []
    );

    const response: AnalyzeResponse = { analysis };
    return NextResponse.json(response);

  } catch (error: unknown) {
    console.error('Analysis error:', error);

    // 检查是否是 API key 问题
    const message = error instanceof Error ? error.message : '未知错误';
    const isKeyError = message.includes('ANTHROPIC_API_KEY');

    const errorResponse: AnalyzeResponse = {
      analysis: {
        patterns: [{
          title: '分析暂时不可用',
          description: isKeyError
            ? '请配置 ANTHROPIC_API_KEY 环境变量以启用 AI 分析。在项目根目录创建 .env.local 文件，添加：ANTHROPIC_API_KEY=你的API密钥'
            : '分析服务暂时遇到问题，请稍后再试。你的观察记录已安全保存。',
          confidence: 'glimmer',
          relatedAbilities: [],
        }],
        possibilities: [],
        similarGlimmers: [],
        reflectiveQuestion: '在等待分析的时候，你可以回想一下：孩子今天的表现中，有什么是你以前没有注意到的？',
        summary: isKeyError
          ? '需要配置 API 密钥才能使用 AI 分析功能。'
          : '服务暂时不可用，请稍后重试。',
        caveat: '',
      },
      error: message,
    };
    return NextResponse.json(errorResponse, { status: isKeyError ? 401 : 500 });
  }
}

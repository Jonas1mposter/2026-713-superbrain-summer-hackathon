// ===== 核心数据模型 =====

export interface AIAnalysis {
  patterns: Pattern[];
  possibilities: Possibility[];
  similarGlimmers: SimilarGlimmer[];
  reflectiveQuestion: string;
  summary: string;
  caveat: string;
}

export interface Pattern {
  title: string;
  description: string;
  confidence: 'glimmer' | 'noticeable' | 'strong';
  relatedAbilities: string[];
}

export interface Possibility {
  domain: string;
  domainIcon: string;
  title: string;
  description: string;
  tryThese: string[];
  whyItMightFit: string;
}

export interface SimilarGlimmer {
  title: string;
  description: string;
  source?: string;
}

export interface Observation {
  id: string;
  content: string;
  createdAt: string;
  tags: string[];
  aiAnalysis?: AIAnalysis;
  isAnalyzing?: boolean;
}

export interface TalentDimension {
  key: string;
  name: string;
  description: string;
  score: number; // 0-100, cumulative from observation patterns
  observationCount: number;
}

export interface ChildProfile {
  name: string;
  createdAt: string;
  observations: Observation[];
}

// ===== API 类型 =====

export interface AnalyzeRequest {
  content: string;
  previousObservations: string[];
}

export interface AnalyzeResponse {
  analysis: AIAnalysis;
  error?: string;
}

"""
语义评分器 — 移植自 GMS-AI-Matching (semantic_scorer.py)
支持两种模式：
1. sentence-transformers 语义嵌入（需安装依赖）
2. 关键词匹配降级模式（无需额外依赖，基于 jieba 分词）
"""
import os
import re
from typing import Optional

# 尝试导入 sentence-transformers
try:
    from sentence_transformers import SentenceTransformer
    from sklearn.metrics.pairwise import cosine_similarity
    HAS_SEMANTIC = True
except ImportError:
    HAS_SEMANTIC = False

# 尝试导入 jieba（中文分词）
try:
    import jieba
    HAS_JIEBA = True
except ImportError:
    HAS_JIEBA = False


class SemanticScorer:
    """语义相似度评分器"""

    def __init__(self, mode: str = "keyword", model_name: str = "shibing624/text2vec-base-chinese"):
        """
        mode: 'embed' 使用 sentence-transformers, 'keyword' 使用关键词匹配降级
        """
        self.mode = mode
        self.model_name = model_name
        self._embedder = None

        if mode == "embed" and HAS_SEMANTIC:
            try:
                self._embedder = SentenceTransformer(model_name)
                self._cosine_similarity = cosine_similarity
            except Exception as e:
                print(f"[SemanticScorer] 模型加载失败，降级为关键词模式: {e}")
                self.mode = "keyword"
        elif mode == "embed":
            print("[SemanticScorer] sentence-transformers 未安装，降级为关键词模式")
            self.mode = "keyword"

    @staticmethod
    def _norm(s: Optional[str]) -> str:
        return "" if s is None else str(s).strip()

    def _embed_cosine01(self, a: str, b: str) -> float:
        """语义嵌入余弦相似度，返回 0~1"""
        a, b = self._norm(a), self._norm(b)
        if not a or not b:
            return 0.0
        embs = self._embedder.encode([a, b], show_progress_bar=False, normalize_embeddings=True)
        sim = float(self._cosine_similarity([embs[0]], [embs[1]])[0][0])
        return max(0.0, min(1.0, (sim + 1.0) / 2.0))

    def _keyword_similarity(self, a: str, b: str) -> float:
        """关键词匹配相似度（降级模式），返回 0~1"""
        a, b = self._norm(a), self._norm(b)
        if not a or not b:
            return 0.0

        # 中文分词
        if HAS_JIEBA:
            words_a = set(jieba.lcut(a))
            words_b = set(jieba.lcut(b))
        else:
            # 简单按空格和标点分词
            words_a = set(re.split(r'[\s,，。、；;！!？?]+', a))
            words_b = set(re.split(r'[\s,，。、；;！!？?]+', b))

        # 过滤空和单字符
        words_a = {w for w in words_a if len(w) > 1}
        words_b = {w for w in words_b if len(w) > 1}

        if not words_a or not words_b:
            return 0.0

        # Jaccard 相似度
        intersection = words_a & words_b
        union = words_a | words_b
        jaccard = len(intersection) / len(union) if union else 0.0

        # 覆盖率（b 中有多少词出现在 a 中）
        coverage = len(intersection) / len(words_b) if words_b else 0.0

        # 综合：取 Jaccard 和覆盖率的最大值，稍微加权
        return min(1.0, max(jaccard * 1.5, coverage * 0.8))

    def compute_similarity(self, text_a: str, text_b: str) -> float:
        """计算两个文本的语义相似度，返回 0~1"""
        if self.mode == "embed" and self._embedder:
            return self._embed_cosine01(text_a, text_b)
        else:
            return self._keyword_similarity(text_a, text_b)

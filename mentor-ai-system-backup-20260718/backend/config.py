"""配置文件"""
import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    # 数据库
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        'DATABASE_URL',
        f'sqlite:///{os.path.join(os.path.dirname(os.path.abspath(__file__)), "mentor_ai.db")}'
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SECRET_KEY = os.environ.get('SECRET_KEY', 'mentor-ai-dev-secret-key')

    # LLM 配置（OpenAI 兼容接口，支持国内大模型）
    LLM_API_KEY = os.environ.get('LLM_API_KEY', '')
    LLM_BASE_URL = os.environ.get('LLM_BASE_URL', 'https://api.openai.com/v1')
    LLM_MODEL = os.environ.get('LLM_MODEL', 'gpt-4o-mini')

    # 语义模型（中文）
    SEMANTIC_MODEL = os.environ.get('SEMANTIC_MODEL', 'shibing624/text2vec-base-chinese')
    # 如果没安装 sentence-transformers，自动降级为关键词匹配
    USE_SEMANTIC = os.environ.get('USE_SEMANTIC', 'false').lower() == 'true'

    # 通知渠道配置
    WECHAT_WEBHOOK = os.environ.get('WECHAT_WEBHOOK', '')
    FEISHU_WEBHOOK = os.environ.get('FEISHU_WEBHOOK', '')
    SMTP_HOST = os.environ.get('SMTP_HOST', '')
    SMTP_PORT = int(os.environ.get('SMTP_PORT', '465'))
    SMTP_USER = os.environ.get('SMTP_USER', '')
    SMTP_PASS = os.environ.get('SMTP_PASS', '')

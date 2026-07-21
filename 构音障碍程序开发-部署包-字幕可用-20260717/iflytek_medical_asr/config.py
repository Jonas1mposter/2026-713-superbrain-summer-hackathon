"""配置加载与医疗专项参数校验。"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from typing import Any, Dict, Tuple


class ConfigError(ValueError):
    """配置缺失、格式错误或误配置为通用模型时抛出。"""


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _load_json_env(name: str) -> Dict[str, Any]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return {}
    try:
        value = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ConfigError(f"{name} 必须是合法 JSON") from exc
    if not isinstance(value, dict):
        raise ConfigError(f"{name} 必须是 JSON 对象")
    return value


@dataclass(frozen=True)
class Settings:
    """讯飞医疗 ASR 配置。

    ``domain=medical`` 是讯飞公开医疗垂直领域参数；讯飞医疗项目若额外
    提供构音障碍模型 ID 或私有字段，把它们写入
    ``IFLYTEK_MEDICAL_MODEL_ID`` / ``IFLYTEK_MEDICAL_EXTRA_PARAMS_JSON``。
    代码不会自动回退到 ``domain=iat`` 通用模型。
    """

    app_id: str
    api_key: str
    api_secret: str
    realtime_url: str = "wss://iat-api.xfyun.cn/v2/iat"
    offline_base_url: str = "https://raasr.xfyun.cn/api"
    medical_domain: str = "medical"
    medical_model_id: str = ""
    medical_model_param_name: str = "model_id"
    medical_extra_params: Dict[str, Any] = field(default_factory=dict)
    realtime_hotword_param: str = ""
    realtime_hotwords: str = ""
    offline_hotwords: str = ""
    language: str = "zh_cn"
    accent: str = "mandarin"
    eos_ms: int = 5000
    enable_dynamic_revision: bool = True
    enable_punctuation: bool = True
    max_realtime_seconds: int = 60
    max_offline_seconds: int = 5 * 60 * 60
    chunk_bytes: int = 1280
    request_timeout_seconds: float = 30.0
    retry_times: int = 3
    poll_interval_seconds: float = 10.0
    poll_timeout_seconds: float = 5 * 60 * 60
    preprocess_audio: bool = True

    @classmethod
    def from_env(cls, *, validate: bool = True) -> "Settings":
        """从环境变量和可选的 python-dotenv 文件加载配置。"""

        try:
            from dotenv import load_dotenv

            load_dotenv()
        except ImportError:
            # 依赖未安装时仍允许 --self-test 运行；真实调用会在 validate 阶段报错。
            pass

        settings = cls(
            app_id=os.getenv("IFLYTEK_APPID", "").strip(),
            api_key=os.getenv("IFLYTEK_APIKEY", "").strip(),
            api_secret=os.getenv("IFLYTEK_APISECRET", "").strip(),
            realtime_url=os.getenv("IFLYTEK_REALTIME_URL", cls.realtime_url).strip(),
            offline_base_url=os.getenv("IFLYTEK_OFFLINE_BASE_URL", cls.offline_base_url).rstrip("/"),
            medical_domain=os.getenv("IFLYTEK_MEDICAL_DOMAIN", cls.medical_domain).strip(),
            medical_model_id=os.getenv("IFLYTEK_MEDICAL_MODEL_ID", "").strip(),
            medical_model_param_name=os.getenv("IFLYTEK_MEDICAL_MODEL_PARAM_NAME", cls.medical_model_param_name).strip(),
            medical_extra_params=_load_json_env("IFLYTEK_MEDICAL_EXTRA_PARAMS_JSON"),
            realtime_hotword_param=os.getenv("IFLYTEK_REALTIME_HOTWORD_PARAM", "").strip(),
            realtime_hotwords=os.getenv("IFLYTEK_REALTIME_HOTWORDS", "").strip(),
            offline_hotwords=os.getenv("IFLYTEK_OFFLINE_HOTWORDS", "").strip(),
            language=os.getenv("IFLYTEK_LANGUAGE", cls.language).strip(),
            accent=os.getenv("IFLYTEK_ACCENT", cls.accent).strip(),
            eos_ms=int(os.getenv("IFLYTEK_EOS_MS", str(cls.eos_ms))),
            enable_dynamic_revision=_env_bool("IFLYTEK_ENABLE_DYNAMIC_REVISION", cls.enable_dynamic_revision),
            enable_punctuation=_env_bool("IFLYTEK_ENABLE_PUNCTUATION", cls.enable_punctuation),
            max_realtime_seconds=int(os.getenv("IFLYTEK_MAX_REALTIME_SECONDS", str(cls.max_realtime_seconds))),
            max_offline_seconds=int(os.getenv("IFLYTEK_MAX_OFFLINE_SECONDS", str(cls.max_offline_seconds))),
            chunk_bytes=int(os.getenv("IFLYTEK_CHUNK_BYTES", str(cls.chunk_bytes))),
            request_timeout_seconds=float(os.getenv("IFLYTEK_REQUEST_TIMEOUT_SECONDS", str(cls.request_timeout_seconds))),
            retry_times=int(os.getenv("IFLYTEK_RETRY_TIMES", str(cls.retry_times))),
            poll_interval_seconds=float(os.getenv("IFLYTEK_POLL_INTERVAL_SECONDS", str(cls.poll_interval_seconds))),
            poll_timeout_seconds=float(os.getenv("IFLYTEK_POLL_TIMEOUT_SECONDS", str(cls.poll_timeout_seconds))),
            preprocess_audio=_env_bool("IFLYTEK_PREPROCESS_AUDIO", cls.preprocess_audio),
        )
        if validate:
            settings.validate(require_credentials=True)
        return settings

    def validate(self, *, require_credentials: bool = True) -> None:
        """Fail fast，防止医疗项目误调用通用领域。"""

        if require_credentials and not all((self.app_id, self.api_key, self.api_secret)):
            raise ConfigError("必须配置 IFLYTEK_APPID、IFLYTEK_APIKEY、IFLYTEK_APISECRET")
        if self.medical_domain != "medical":
            raise ConfigError(
                "本模块只允许医疗垂直领域 domain=medical；禁止静默降级到通用 ASR(domain=iat)"
            )
        if self.medical_model_id and not self.medical_model_param_name:
            raise ConfigError("设置 IFLYTEK_MEDICAL_MODEL_ID 时必须同时设置模型字段名")
        if self.chunk_bytes <= 0 or self.chunk_bytes > 12000:
            raise ConfigError("IFLYTEK_CHUNK_BYTES 必须在 1 到 12000 字节之间")
        if self.max_realtime_seconds <= 0 or self.max_offline_seconds <= 0:
            raise ConfigError("音频时长上限必须为正数")

    def realtime_business(self) -> Dict[str, Any]:
        """构造实时首帧业务参数，并合并医疗平台下发的专属参数。"""

        self.validate(require_credentials=False)
        business: Dict[str, Any] = {
            "language": self.language,
            "domain": self.medical_domain,
            "accent": self.accent,
            "eos": self.eos_ms,
            "ptt": 1 if self.enable_punctuation else 0,
        }
        if self.enable_dynamic_revision:
            business["dwa"] = "wpgs"
        if self.medical_model_id:
            business[self.medical_model_param_name] = self.medical_model_id
        if self.realtime_hotwords:
            if not self.realtime_hotword_param:
                raise ConfigError(
                    "配置了实时热词，但未配置 IFLYTEK_REALTIME_HOTWORD_PARAM；"
                    "请按医疗接口权限填写确切字段名，避免误发未授权参数"
                )
            business[self.realtime_hotword_param] = self.realtime_hotwords
        business.update(self.medical_extra_params)
        if business.get("domain") != "medical":
            raise ConfigError("医疗专项业务参数中的 domain 不得被覆盖为通用 iat")
        return business

    def offline_prepare_params(self, *, file_name: str, file_size: int, slice_num: int) -> Dict[str, Any]:
        """构造 Long Form /prepare 参数，使用 pd=medical 医疗领域。"""

        params: Dict[str, Any] = {
            "app_id": self.app_id,
            "file_len": str(file_size),
            "file_name": file_name,
            "slice_num": str(slice_num),
            "lfasr_type": "0",
            "has_smooth": "true",
            "language": "cn",
            "pd": "medical",
        }
        if self.offline_hotwords:
            params["hotWord"] = self.offline_hotwords
        params.update(self.medical_extra_params)
        params["pd"] = "medical"
        return params


def config_summary(settings: Settings) -> Tuple[str, ...]:
    """返回不包含密钥的可观测配置摘要。"""

    return (
        f"domain={settings.medical_domain}",
        f"medical_model_id_configured={bool(settings.medical_model_id)}",
        f"medical_extra_params_configured={bool(settings.medical_extra_params)}",
        f"realtime_hotwords_configured={bool(settings.realtime_hotwords)}",
        f"offline_hotwords_configured={bool(settings.offline_hotwords)}",
    )

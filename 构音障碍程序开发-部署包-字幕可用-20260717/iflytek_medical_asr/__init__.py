"""科大讯飞医疗语音识别客户端。

公开接口中，实时医疗领域通过 ``domain=medical`` 选择；如果医疗平台
额外下发了构音障碍专项模型字段，则通过配置中的 extra business 参数注入。
"""

from .config import ConfigError, Settings
from .offline import MedicalLongFormASR
from .realtime import MedicalRealtimeASR, RecognitionError

__all__ = [
    "ConfigError",
    "MedicalLongFormASR",
    "MedicalRealtimeASR",
    "RecognitionError",
    "Settings",
]

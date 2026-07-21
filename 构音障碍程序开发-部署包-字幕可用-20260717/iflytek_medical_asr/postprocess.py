"""讯飞结果解析、动态修正合并与保守文本清洗。"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Dict, Optional


NOISE_TOKEN_RE = re.compile(r"(?:^|[，。！？、\s])(?:嗯+|呃+|啊+|唔+|哼+)(?=$|[，。！？、\s])")
INVALID_CHAR_RE = re.compile(r"[^\u3400-\u4dbf\u4e00-\u9fffA-Za-z0-9，。！？、；：、“”‘’（）《》,.!?;:'\"()\- ]+")


def clean_text(text: str) -> str:
    """只清理明显乱码和独立杂音，不按字典擅自改写患者原话。"""

    value = INVALID_CHAR_RE.sub("", str(text or ""))
    value = NOISE_TOKEN_RE.sub(lambda match: "" if match.group(0).strip() else match.group(0), value)
    value = re.sub(r"\s+", " ", value)
    value = re.sub(r"([，。！？、；：,.!?;])\1+", r"\1", value)
    return value.strip(" ，。！？、；：,.!?;")


def _result_object(message: Dict[str, Any]) -> Dict[str, Any]:
    data = message.get("data") or {}
    result = data.get("result") or {}
    if isinstance(result, str):
        try:
            result = json.loads(result)
        except json.JSONDecodeError:
            return {"text": result}
    return result if isinstance(result, dict) else {}


def extract_iat_text(message: Dict[str, Any]) -> str:
    """解析 /v2/iat 的 data.result.ws[].cw[].w 结果。"""

    result = _result_object(message)
    if result.get("text"):
        return clean_text(result["text"])
    words = []
    for sentence in result.get("ws", []) or []:
        for candidate in sentence.get("cw", []) or []:
            word = candidate.get("w") if isinstance(candidate, dict) else None
            if word:
                words.append(str(word))
                break
    return clean_text("".join(words))


@dataclass(frozen=True)
class RecognitionEvent:
    text: str
    final: bool
    code: int
    message: str
    sid: str = ""
    raw: Optional[Dict[str, Any]] = None


class DynamicResultAssembler:
    """合并讯飞 dwa=wpgs 的追加(apd)和替换(rpl)结果。"""

    def __init__(self) -> None:
        self._segments: list[str] = []

    def apply(self, message: Dict[str, Any]) -> str:
        result = _result_object(message)
        text = extract_iat_text(message)
        mode = result.get("pgs")
        if mode == "rpl" and isinstance(result.get("rg"), list) and len(result["rg"]) == 2:
            start, end = int(result["rg"][0]), int(result["rg"][1])
            start = max(1, start)
            self._segments[start - 1 : end] = [text]
        elif mode == "apd" or not self._segments:
            self._segments.append(text)
        else:
            self._segments.append(text)
        return clean_text("".join(self._segments))


def parse_realtime_message(message: Dict[str, Any], assembler: DynamicResultAssembler) -> RecognitionEvent:
    code = int(message.get("code", 0) or 0)
    data = message.get("data") or {}
    final = int(data.get("status", 1) or 1) == 2
    return RecognitionEvent(
        text=assembler.apply(message) if code == 0 else "",
        final=final,
        code=code,
        message=str(message.get("message", "")),
        sid=str(message.get("sid", "")),
        raw=message,
    )

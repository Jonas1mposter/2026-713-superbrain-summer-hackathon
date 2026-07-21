"""科大讯飞 Long Form 医疗离线文件转写客户端。"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any, Dict, Optional

try:
    import requests
except ImportError:  # 本地 --self-test 不需要 HTTP 依赖
    requests = None  # type: ignore[assignment]

from .audio import AudioError, preprocess_pcm16, read_wav_bytes, write_wav_bytes
from .auth import build_long_form_signa
from .config import Settings
from .postprocess import clean_text


class OfflineTranscriptionError(RuntimeError):
    """离线接口调用、任务状态或结果解析失败。"""


class SliceIdGenerator:
    """按讯飞示例生成 aaaaaaaaaa、aaaaaaaaab ... 的分片 ID。"""

    def __init__(self, length: int = 10):
        self._digits = [0] * length

    def next(self) -> str:
        value = "".join(chr(ord("a") + digit) for digit in self._digits)
        index = len(self._digits) - 1
        while index >= 0:
            if self._digits[index] < 25:
                self._digits[index] += 1
                break
            self._digits[index] = 0
            index -= 1
        return value


class MedicalLongFormASR:
    """使用 /prepare、/upload、/merge、/getProgress、/getResult 完成离线转写。"""

    def __init__(self, settings: Settings, session: Optional[object] = None):
        settings.validate(require_credentials=True)
        if requests is None and session is None:
            raise OfflineTranscriptionError("缺少 requests，请先安装 requirements.txt")
        self.settings = settings
        self.session = session or requests.Session()  # type: ignore[union-attr]

    def transcribe_file(self, path: str | Path, *, preprocess: Optional[bool] = None) -> str:
        source = Path(path)
        if not source.is_file():
            raise AudioError(f"音频文件不存在: {source}")
        raw = source.read_bytes()
        if len(raw) > 500 * 1024 * 1024:
            raise AudioError("离线音频不能超过 500MB")
        audio = read_wav_bytes(raw, max_seconds=self.settings.max_offline_seconds)
        should_preprocess = self.settings.preprocess_audio if preprocess is None else preprocess
        upload_bytes = raw
        if should_preprocess:
            upload_bytes = write_wav_bytes(preprocess_pcm16(audio.pcm16))
        return self.transcribe_bytes(upload_bytes, file_name=source.name)

    def transcribe_bytes(self, content: bytes, *, file_name: str = "speech.wav") -> str:
        if not content:
            raise AudioError("音频内容为空")
        slice_size = 10 * 1024 * 1024
        slice_num = max(1, math.ceil(len(content) / slice_size))
        if slice_num > 100:
            raise AudioError("音频分片数量超过服务限制")
        prepare_params = self.settings.offline_prepare_params(
            file_name=file_name, file_size=len(content), slice_num=slice_num
        )
        prepared = self._post("prepare", prepare_params)
        task_id = str(prepared.get("data") or prepared.get("task_id") or "")
        if not task_id:
            raise OfflineTranscriptionError(f"预处理未返回 task_id: {prepared}")

        ids = SliceIdGenerator()
        for index in range(slice_num):
            chunk = content[index * slice_size : (index + 1) * slice_size]
            self._upload(task_id, ids.next(), chunk)
        self._post("merge", {"task_id": task_id})
        self._wait_until_ready(task_id)
        result = self._post("getResult", {"task_id": task_id})
        return self._extract_long_form_text(result)

    def _auth_params(self, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        timestamp, signa = build_long_form_signa(self.settings.app_id, self.settings.api_key)
        params = {"app_id": self.settings.app_id, "ts": timestamp, "signa": signa}
        if extra:
            params.update(extra)
        return params

    def _post(self, action: str, params: Dict[str, Any]) -> Dict[str, Any]:
        url = f"{self.settings.offline_base_url}/{action}"
        last_error: Optional[Exception] = None
        for attempt in range(1, self.settings.retry_times + 1):
            try:
                response = self.session.post(
                    url,
                    data=self._auth_params(params),
                    timeout=self.settings.request_timeout_seconds,
                )
                response.raise_for_status()
                payload = response.json()
                if int(payload.get("ok", -1)) != 0:
                    raise OfflineTranscriptionError(
                        f"讯飞离线接口 {action} 失败: {payload.get('err_no')} {payload.get('failed')}"
                    )
                return payload
            except OfflineTranscriptionError:
                raise
            except (requests.RequestException, ValueError) as exc:
                last_error = exc
                if attempt < self.settings.retry_times:
                    time.sleep(min(2**attempt, 8))
        raise OfflineTranscriptionError(f"离线接口 {action} 重试耗尽: {last_error}") from last_error

    def _upload(self, task_id: str, slice_id: str, content: bytes) -> None:
        params = self._auth_params({"task_id": task_id, "slice_id": slice_id})
        url = f"{self.settings.offline_base_url}/upload"
        last_error: Optional[Exception] = None
        for attempt in range(1, self.settings.retry_times + 1):
            try:
                response = self.session.post(
                    url,
                    data=params,
                    files={"content": (slice_id, content, "application/octet-stream")},
                    timeout=self.settings.request_timeout_seconds,
                )
                response.raise_for_status()
                payload = response.json()
                if int(payload.get("ok", -1)) != 0:
                    raise OfflineTranscriptionError(f"上传分片失败: {payload.get('err_no')} {payload.get('failed')}")
                return
            except OfflineTranscriptionError:
                raise
            except (requests.RequestException, ValueError) as exc:
                last_error = exc
                if attempt < self.settings.retry_times:
                    time.sleep(min(2**attempt, 8))
        raise OfflineTranscriptionError(f"上传分片重试耗尽: {last_error}") from last_error

    def _wait_until_ready(self, task_id: str) -> None:
        deadline = time.time() + self.settings.poll_timeout_seconds
        while time.time() < deadline:
            payload = self._post("getProgress", {"task_id": task_id})
            data = payload.get("data")
            if isinstance(data, str):
                try:
                    data = json.loads(data)
                except json.JSONDecodeError:
                    data = {}
            status = int((data or {}).get("status", -1))
            if status == 9:
                return
            if status in {6, 7, 8}:
                raise OfflineTranscriptionError(f"离线任务失败: {data}")
            time.sleep(self.settings.poll_interval_seconds)
        raise OfflineTranscriptionError("离线转写等待超时")

    @staticmethod
    def _extract_long_form_text(payload: Dict[str, Any]) -> str:
        data = payload.get("data")
        if isinstance(data, str):
            try:
                data = json.loads(data)
            except json.JSONDecodeError as exc:
                raise OfflineTranscriptionError("离线结果 data 不是合法 JSON") from exc
        if not isinstance(data, list):
            raise OfflineTranscriptionError(f"离线结果格式异常: {payload}")
        return clean_text("".join(str(item.get("onebest", "")) for item in data if isinstance(item, dict)))

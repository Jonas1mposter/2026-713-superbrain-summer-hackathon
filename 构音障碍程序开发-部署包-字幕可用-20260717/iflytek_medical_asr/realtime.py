"""科大讯飞医疗实时流式 ASR 客户端。"""

from __future__ import annotations

import base64
import json
import queue
import threading
import time
from pathlib import Path
from typing import Callable, Iterable, Iterator, Optional

from .auth import build_realtime_auth_url
from .audio import AudioError, StreamingPreprocessor, read_wav_bytes
from .config import Settings
from .postprocess import DynamicResultAssembler, RecognitionEvent, parse_realtime_message


class RecognitionError(RuntimeError):
    """讯飞返回错误、鉴权失败或网络重试耗尽。"""

    def __init__(self, message: str, *, code: int = 0, sid: str = ""):
        super().__init__(message)
        self.code = code
        self.sid = sid


def _error_message(code: int, message: str) -> str:
    """把讯飞常见错误转成可执行的排查提示，不吞掉原始错误。"""

    hints = {
        11200: "当前 AppID 未开通 domain=medical 医疗领域或专项服务，请在讯飞控制台申请医疗权限",
        10105: "讯飞 IP 白名单不允许当前服务器地址",
        10110: "讯飞实时语音服务鉴权失败，请检查 AppID、APIKey、APISecret 和服务器时间",
        10163: "讯飞实时请求参数或音频帧格式错误",
    }
    hint = hints.get(code)
    return f"{hint}；原始错误: {message}" if hint else message


def _chunks(data: bytes, chunk_size: int) -> Iterator[bytes]:
    for start in range(0, len(data), chunk_size):
        yield data[start : start + chunk_size]


class MedicalRealtimeASR:
    """以医疗领域连接讯飞实时 WebSocket，禁止自动回退通用领域。"""

    def __init__(self, settings: Settings):
        settings.validate(require_credentials=True)
        self.settings = settings

    def recognize_file(
        self,
        path: str | Path,
        *,
        on_result: Optional[Callable[[RecognitionEvent], None]] = None,
        preprocess: Optional[bool] = None,
    ) -> str:
        """把不超过 60 秒的标准 WAV 以实时节奏送入医疗模型。"""

        audio = read_wav_bytes(Path(path).read_bytes(), max_seconds=self.settings.max_realtime_seconds)
        pcm = audio.pcm16
        should_preprocess = self.settings.preprocess_audio if preprocess is None else preprocess
        if should_preprocess:
            from .audio import preprocess_pcm16

            pcm = preprocess_pcm16(pcm)
        return self.stream_pcm(list(_chunks(pcm, self.settings.chunk_bytes)), on_result=on_result)

    def stream_pcm(
        self,
        chunks: Iterable[bytes],
        *,
        on_result: Optional[Callable[[RecognitionEvent], None]] = None,
        pace: bool = True,
        stop_event: Optional[threading.Event] = None,
    ) -> str:
        """识别实时 PCM 块；每块默认 1280 字节，对应约 40ms 音频。"""

        # 文件块是可重复迭代的，可以在网络中断后重试；麦克风生成器必须
        # 边采集边发送，不能先 materialize，否则会等待整段录音结束。
        if not isinstance(chunks, (list, tuple)):
            return self._run_attempt(iter(chunks), on_result=on_result, pace=pace, stop_event=stop_event)
        if not chunks:
            raise AudioError("实时识别没有收到音频数据")
        last_error: Optional[Exception] = None
        for attempt in range(1, self.settings.retry_times + 1):
            try:
                return self._run_attempt(iter(chunks), on_result=on_result, pace=pace, stop_event=stop_event)
            except RecognitionError:
                raise
            except Exception as exc:  # 网络中断只在尚未成功时重试
                last_error = exc
                if attempt >= self.settings.retry_times:
                    break
                time.sleep(min(2**attempt, 8))
        raise RecognitionError(f"实时识别网络重试耗尽: {last_error}") from last_error

    def _run_attempt(
        self,
        chunks: Iterable[bytes],
        *,
        on_result: Optional[Callable[[RecognitionEvent], None]],
        pace: bool,
        stop_event: Optional[threading.Event],
    ) -> str:
        try:
            import websocket
        except ImportError as exc:
            raise RecognitionError("缺少 websocket-client，请先安装 requirements.txt") from exc

        url = build_realtime_auth_url(
            self.settings.realtime_url, self.settings.app_id, self.settings.api_key, self.settings.api_secret
        )
        ws = websocket.create_connection(url, timeout=self.settings.request_timeout_seconds)
        events: queue.Queue[object] = queue.Queue()
        receiver_done = threading.Event()

        def receive_loop() -> None:
            try:
                while not receiver_done.is_set():
                    raw = ws.recv()
                    if raw is None:
                        break
                    try:
                        events.put(json.loads(raw))
                    except (TypeError, json.JSONDecodeError) as exc:
                        events.put(RecognitionError(f"讯飞返回 JSON 解析失败: {exc}"))
            except Exception as exc:
                events.put(exc)

        receiver = threading.Thread(target=receive_loop, daemon=True)
        receiver.start()
        assembler = DynamicResultAssembler()
        final_text = ""
        final_seen = threading.Event()

        def drain_events() -> None:
            nonlocal final_text
            while True:
                try:
                    item = events.get_nowait()
                except queue.Empty:
                    return
                if isinstance(item, Exception):
                    raise item
                event = parse_realtime_message(item, assembler)
                if event.code != 0:
                    raise RecognitionError(
                        _error_message(event.code, event.message or "讯飞实时识别失败"),
                        code=event.code,
                        sid=event.sid,
                    )
                if event.text:
                    final_text = event.text
                    if on_result:
                        on_result(event)
                if event.final:
                    final_text = event.text or final_text
                    final_seen.set()

        try:
            business = self.settings.realtime_business()
            iterator = iter(chunks)
            try:
                first = next(iterator)
            except StopIteration as exc:
                raise AudioError("实时识别没有收到音频数据") from exc
            ws.send(
                json.dumps(
                    {
                        "common": {"app_id": self.settings.app_id},
                        "business": business,
                        "data": {
                            "status": 0,
                            "format": "audio/L16;rate=16000",
                            "encoding": "raw",
                            "audio": base64.b64encode(first).decode("ascii"),
                        },
                    },
                    ensure_ascii=False,
                )
            )
            if pace:
                time.sleep(len(first) / (16000 * 2))
            drain_events()
            for chunk in iterator:
                if stop_event and stop_event.is_set():
                    break
                ws.send(
                    json.dumps(
                        {
                            "data": {
                                "status": 1,
                                "format": "audio/L16;rate=16000",
                                "encoding": "raw",
                                "audio": base64.b64encode(chunk).decode("ascii"),
                            }
                        }
                    )
                )
                if pace:
                    time.sleep(len(chunk) / (16000 * 2))
                drain_events()
            ws.send(json.dumps({"data": {"status": 2}}))
            deadline = time.time() + min(self.settings.request_timeout_seconds, max(8.0, self.settings.eos_ms / 1000 + 3))
            while not final_seen.is_set() and time.time() < deadline:
                drain_events()
                if not events.empty():
                    continue
                time.sleep(0.05)
            drain_events()
            return final_text
        finally:
            receiver_done.set()
            try:
                ws.close()
            finally:
                receiver.join(timeout=1)

    def microphone(self, *, duration_seconds: Optional[int] = None, on_result: Optional[Callable[[RecognitionEvent], None]] = None) -> str:
        """从麦克风实时采集 16k/16bit/单声道音频并识别。"""

        try:
            import sounddevice as sd
        except ImportError as exc:
            raise RecognitionError("麦克风模式需要 sounddevice，请先安装 requirements.txt") from exc

        duration = duration_seconds or self.settings.max_realtime_seconds
        audio_queue: queue.Queue[bytes] = queue.Queue()

        def callback(indata, frames, callback_time, status):  # noqa: ARG001
            if status:
                print(f"[audio] {status}")
            audio_queue.put(bytes(indata))

        def source() -> Iterator[bytes]:
            preprocessor = StreamingPreprocessor()
            started = time.time()
            with sd.RawInputStream(
                samplerate=16000, blocksize=self.settings.chunk_bytes // 2, channels=1, dtype="int16", callback=callback
            ):
                while time.time() - started < duration:
                    try:
                        yield preprocessor.process(audio_queue.get(timeout=1))
                    except queue.Empty:
                        continue

        return self.stream_pcm(source(), on_result=on_result, pace=False)

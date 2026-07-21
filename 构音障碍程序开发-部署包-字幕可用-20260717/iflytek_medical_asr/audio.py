"""临床标准 WAV 校验与保守型语音预处理。"""

from __future__ import annotations

import io
import struct
import wave
from dataclasses import dataclass

import numpy as np


class AudioError(ValueError):
    """音频损坏、格式不符合临床输入要求或时长超限。"""


@dataclass(frozen=True)
class WavAudio:
    pcm16: bytes
    sample_rate: int
    channels: int
    sample_width: int
    duration_seconds: float


def _read_extensible_pcm_wav(source: bytes) -> tuple[int, int, int, bytes]:
    """Read PCM WAVE_FORMAT_EXTENSIBLE files on Python versions before 3.12."""

    if len(source) < 12 or source[:4] != b"RIFF" or source[8:12] != b"WAVE":
        raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
    offset = 12
    fmt = None
    pcm16 = None
    while offset + 8 <= len(source):
        chunk_id = source[offset : offset + 4]
        chunk_size = struct.unpack_from("<I", source, offset + 4)[0]
        start = offset + 8
        end = start + chunk_size
        if end > len(source):
            raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
        if chunk_id == b"fmt ":
            fmt = source[start:end]
        elif chunk_id == b"data":
            pcm16 = source[start:end]
        offset = end + (chunk_size & 1)
    if fmt is None or pcm16 is None or len(fmt) < 16:
        raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
    audio_format, channels, sample_rate, _, block_align, bits = struct.unpack_from("<HHIIHH", fmt)
    if audio_format == 0xFFFE:
        pcm_subformat = bytes.fromhex("01000000 0000 1000 8000 00aa00389b71")
        if len(fmt) < 40 or fmt[24:40] != pcm_subformat:
            raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
    elif audio_format != 0x0001:
        raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
    if bits % 8 or block_align != channels * bits // 8 or len(pcm16) % block_align:
        raise AudioError("WAV 文件损坏或不是标准 PCM WAV")
    return channels, sample_rate, bits // 8, pcm16


def read_wav_bytes(source: bytes, *, max_seconds: int = 5 * 60 * 60) -> WavAudio:
    """读取并严格校验 16kHz、16bit、单声道 PCM WAV。"""

    try:
        with wave.open(io.BytesIO(source), "rb") as reader:
            channels = reader.getnchannels()
            sample_width = reader.getsampwidth()
            sample_rate = reader.getframerate()
            frame_count = reader.getnframes()
            pcm16 = reader.readframes(frame_count)
    except (wave.Error, EOFError):
        channels, sample_rate, sample_width, pcm16 = _read_extensible_pcm_wav(source)
        frame_count = len(pcm16) // (channels * sample_width)

    duration = frame_count / sample_rate if sample_rate else 0
    if sample_rate != 16000 or channels != 1 or sample_width != 2:
        raise AudioError("音频必须是 16kHz、16bit、单声道 PCM WAV")
    if not pcm16 or duration <= 0:
        raise AudioError("音频为空")
    if duration > max_seconds:
        raise AudioError(f"音频时长 {duration:.1f}s 超过上限 {max_seconds}s")
    return WavAudio(pcm16, sample_rate, channels, sample_width, duration)


def write_wav_bytes(pcm16: bytes, *, sample_rate: int = 16000) -> bytes:
    """把处理后的 PCM 写回标准 WAV，供离线文件接口上传。"""

    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(pcm16)
    return output.getvalue()


def preprocess_pcm16(pcm16: bytes, *, sample_rate: int = 16000) -> bytes:
    """对患者微弱发音做保守预处理。

    处理顺序：去直流偏置、以低分位帧能量估计噪声底、轻度噪声门、
    低音量增益、软限幅。噪声门保留 35% 的低能量信号，避免把构音障碍
    患者的弱辅音或断续音节一并切掉；它不是医疗诊断或模型级降噪替代品。
    """

    if not pcm16 or len(pcm16) % 2:
        raise AudioError("PCM 数据为空或长度不是 16bit 对齐")
    samples = np.frombuffer(pcm16, dtype="<i2").astype(np.float32) / 32768.0
    samples -= float(np.mean(samples))

    frame_size = max(160, int(sample_rate * 0.02))
    frame_count = max(1, int(np.ceil(len(samples) / frame_size)))
    rms_values = np.array(
        [np.sqrt(np.mean(np.square(samples[i : i + frame_size])) + 1e-12) for i in range(frame_count)],
        dtype=np.float32,
    )
    noise_floor = max(float(np.percentile(rms_values, 20)), 0.002)
    threshold = noise_floor * 1.25
    gains = np.clip((rms_values - threshold) / (noise_floor * 2.0), 0.0, 1.0)
    gains = 0.35 + 0.65 * gains
    expanded = np.repeat(gains, frame_size)[: len(samples)]
    samples *= expanded

    rms = float(np.sqrt(np.mean(np.square(samples)) + 1e-12))
    if rms < 0.08:
        samples *= min(4.0, 0.08 / max(rms, 1e-5))
    samples = np.tanh(samples * 1.35) / np.tanh(1.35)
    return np.clip(samples * 32767.0, -32768, 32767).astype("<i2").tobytes()


class StreamingPreprocessor:
    """按实时音频块处理，首 250ms 用于估计噪声底。"""

    def __init__(self, *, sample_rate: int = 16000, calibration_seconds: float = 0.25):
        self.sample_rate = sample_rate
        self._calibration_target = int(sample_rate * calibration_seconds * 2)
        self._calibration = bytearray()
        self._noise_rms = 0.01

    def process(self, pcm16: bytes) -> bytes:
        if not pcm16:
            return pcm16
        if len(self._calibration) < self._calibration_target:
            self._calibration.extend(pcm16[: self._calibration_target - len(self._calibration)])
            if len(self._calibration) >= self._calibration_target:
                data = np.frombuffer(bytes(self._calibration), dtype="<i2").astype(np.float32) / 32768.0
                self._noise_rms = max(float(np.sqrt(np.mean(np.square(data)) + 1e-12)), 0.002)
        samples = np.frombuffer(pcm16, dtype="<i2").astype(np.float32) / 32768.0
        samples -= float(np.mean(samples))
        rms = float(np.sqrt(np.mean(np.square(samples)) + 1e-12))
        gate = 0.35 + 0.65 * float(np.clip((rms - self._noise_rms * 1.2) / (self._noise_rms * 2.0), 0, 1))
        samples *= gate
        if rms < 0.08:
            samples *= min(3.0, 0.08 / max(rms, 1e-5))
        return np.clip(np.tanh(samples * 1.2) / np.tanh(1.2) * 32767.0, -32768, 32767).astype("<i2").tobytes()

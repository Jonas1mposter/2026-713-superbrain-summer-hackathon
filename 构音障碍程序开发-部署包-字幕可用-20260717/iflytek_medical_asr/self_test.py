"""无网络、无密钥的本地自检。"""

from __future__ import annotations

import io
import struct
import wave

from .audio import preprocess_pcm16, read_wav_bytes, write_wav_bytes
from .auth import build_long_form_signa, build_realtime_auth_url
from .config import Settings
from .postprocess import DynamicResultAssembler, clean_text, extract_iat_text


def _extensible_pcm_wav(pcm16: bytes, *, sample_rate: int = 16000) -> bytes:
    """Build the PCM subtype used by macOS afconvert's WAVE output."""

    channels = 1
    bits = 16
    block_align = channels * bits // 8
    byte_rate = sample_rate * block_align
    pcm_guid = bytes.fromhex("01000000 0000 1000 8000 00aa00389b71")
    fmt = struct.pack(
        "<HHIIHHHHI16s",
        0xFFFE,
        channels,
        sample_rate,
        byte_rate,
        block_align,
        bits,
        22,
        bits,
        0,
        pcm_guid,
    )
    data = b"data" + struct.pack("<I", len(pcm16)) + pcm16
    riff_size = 4 + 8 + len(fmt) + len(data)
    return b"RIFF" + struct.pack("<I", riff_size) + b"WAVE" + b"fmt " + struct.pack("<I", len(fmt)) + fmt + data


def run_self_test() -> None:
    settings = Settings(app_id="app", api_key="key", api_secret="secret")
    settings.validate()
    url = build_realtime_auth_url(settings.realtime_url, "app", "key", "secret")
    assert "authorization=" in url and "date=" in url and "host=" in url
    timestamp, signa = build_long_form_signa("app", "key", timestamp=1700000000)
    assert timestamp == "1700000000" and signa

    pcm = (b"\x00\x00" * 16000)
    wav = write_wav_bytes(pcm)
    parsed = read_wav_bytes(wav, max_seconds=60)
    assert parsed.sample_rate == 16000 and len(preprocess_pcm16(parsed.pcm16)) == len(pcm)

    odd_length_pcm = b"\x01\x00" * 321
    assert len(preprocess_pcm16(odd_length_pcm)) == len(odd_length_pcm)
    extensible = _extensible_pcm_wav(odd_length_pcm)
    parsed_extensible = read_wav_bytes(extensible, max_seconds=60)
    assert parsed_extensible.pcm16 == odd_length_pcm

    response = {
        "code": 0,
        "data": {"status": 1, "result": {"pgs": "apd", "ws": [{"cw": [{"w": "构音"}]}]}},
    }
    assert extract_iat_text(response) == "构音"
    assert DynamicResultAssembler().apply(response) == "构音"
    assert clean_text("嗯嗯，构音@@") == "构音"
    print("iflytek medical ASR self-test ok")

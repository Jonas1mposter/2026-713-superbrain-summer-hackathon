"""命令行 Demo：离线文件、文件流式、麦克风流式三种模式。"""

from __future__ import annotations

import argparse
import json
import sys

from .audio import AudioError
from .config import ConfigError, Settings, config_summary
from .offline import MedicalLongFormASR
from .postprocess import RecognitionEvent
from .realtime import MedicalRealtimeASR, RecognitionError


def _print_event(event: RecognitionEvent) -> None:
    state = "FINAL" if event.final else "PARTIAL"
    print(f"[{state}] {event.text}", flush=True)


def run(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="科大讯飞医疗构音障碍 ASR Demo")
    parser.add_argument("--mode", choices=("offline", "stream-file", "mic"), required=False, default="stream-file")
    parser.add_argument("--audio", help="16kHz/16bit/单声道 WAV 文件路径")
    parser.add_argument("--duration", type=int, default=60, help="麦克风模式持续秒数")
    parser.add_argument("--no-preprocess", action="store_true", help="关闭降噪/低音量增益预处理")
    parser.add_argument("--json", action="store_true", help="以 JSON 输出最终结果")
    parser.add_argument("--self-test", action="store_true", help="只运行本地自检，不访问讯飞")
    args = parser.parse_args(argv)

    if args.self_test:
        from .self_test import run_self_test

        run_self_test()
        return 0
    try:
        settings = Settings.from_env(validate=True)
        print("医疗 ASR 配置:", ", ".join(config_summary(settings)))
        if args.mode in {"offline", "stream-file"} and not args.audio:
            parser.error(f"--mode={args.mode} 必须提供 --audio")
        preprocess = not args.no_preprocess
        if args.mode == "offline":
            text = MedicalLongFormASR(settings).transcribe_file(args.audio, preprocess=preprocess)
        elif args.mode == "stream-file":
            text = MedicalRealtimeASR(settings).recognize_file(args.audio, on_result=_print_event, preprocess=preprocess)
        else:
            text = MedicalRealtimeASR(settings).microphone(duration_seconds=args.duration, on_result=_print_event)
        if args.json:
            print(json.dumps({"text": text, "medical_domain": settings.medical_domain}, ensure_ascii=False))
        else:
            print(f"最终文本: {text}")
        return 0
    except (ConfigError, AudioError, RecognitionError, RuntimeError) as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(run())

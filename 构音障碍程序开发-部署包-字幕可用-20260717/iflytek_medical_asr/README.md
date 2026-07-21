# 科大讯飞医疗构音障碍 ASR

这是一个独立的 Python 服务端客户端，包含：

- `/v2/iat` 实时 WebSocket 语音识别；
- Long Form `/prepare -> /upload -> /merge -> /getProgress -> /getResult` 离线文件转写；
- 16kHz、16bit、单声道 WAV 校验；
- 保守型噪声门、低音量增益、软限幅；
- 动态修正结果合并、乱码和独立杂音清洗；
- 鉴权失败、音频错误、网络中断重试和超时处理。

## 重要模型说明

实时接口的公开医疗参数是 `business.domain=medical`，离线接口的公开医疗参数是 `pd=medical`。这两个参数可以启用讯飞已授权的医疗垂直能力，但公开文档没有列出统一的“构音障碍专项模型 ID”。如果讯飞医疗项目给你单独下发模型字段或资源 ID，必须配置 `IFLYTEK_MEDICAL_MODEL_ID` 或 `IFLYTEK_MEDICAL_EXTRA_PARAMS_JSON`；不要把示例中的 `model_id` 当成官方固定字段。

代码会强制检查 `domain=medical`，不会因专项参数缺失而静默调用通用 `domain=iat`。最终是否命中构音障碍专项模型，以讯飞控制台的服务授权和项目方下发参数为准。

## 安装

```bash
cd /Users/eason/Documents/构音障碍程序开发/iflytek_medical_asr
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

在 `.env` 中填写 `IFLYTEK_APPID`、`IFLYTEK_APIKEY`、`IFLYTEK_APISECRET`，并确认控制台已开通“语音听写（流式版）”的医疗领域权限。构音障碍专项若是医疗平台单独授权，按讯飞项目方提供的字段写入 `IFLYTEK_MEDICAL_EXTRA_PARAMS_JSON`。

## 运行

```bash
# 本地自检，不访问讯飞
python -m iflytek_medical_asr.demo --self-test

# 不超过 60 秒的实时文件识别
python -m iflytek_medical_asr.demo --mode stream-file --audio ./speech.wav

# 离线长音频转写，官方 Long Form 任务可能需要等待
python -m iflytek_medical_asr.demo --mode offline --audio ./speech.wav

# 麦克风实时识别，默认采集 60 秒
python -m iflytek_medical_asr.demo --mode mic --duration 60
```

输入音频按临床标准使用 16kHz、16bit、单声道 PCM WAV。实时 `/v2/iat` 单次会话最长 60 秒；更长的录音使用离线 Long Form 接口。当前客户端只把 APISecret 留在 Python 服务端，不允许前端直连讯飞。

## 控制台开通

1. 在讯飞开放平台创建应用，获取 AppID、APIKey、APISecret。
2. 在应用服务中开通“语音听写（流式版）”，并在高级功能/医疗领域处确认 `medical` 权限。
3. 在个性化热词中发布康复词表；实时接口如果项目方提供会话级热词字段，再填写 `IFLYTEK_REALTIME_HOTWORD_PARAM`。
4. 如果使用讯飞医疗平台的构音障碍专项模型，向平台申请该专项服务和请求参数，填入 `.env`，不要自行猜测模型字段。
5. 生产环境配置 IP 白名单、HTTPS/WSS、日志脱敏、访问令牌和医疗数据保存期限；不要记录原始音频或 APISecret。

## 官方文档

- 实时语音听写 WebSocket：https://www.xfyun.cn/doc/asr/voicedictation/API.html
- 语音转写 Long Form：https://www.xfyun.cn/doc/asr/lfasr/API.html
- 医疗 AI 平台：https://health.xfyun.cn/
- 医疗行业能力说明：https://www.xfyun.cn/industry/health

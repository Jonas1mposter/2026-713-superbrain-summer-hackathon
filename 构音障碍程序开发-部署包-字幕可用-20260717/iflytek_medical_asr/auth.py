"""科大讯飞 WebSocket 与 Long Form 鉴权算法。"""

from __future__ import annotations

import base64
import hashlib
import hmac
import time
from email.utils import formatdate
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse


def build_realtime_auth_url(base_url: str, app_id: str, api_key: str, api_secret: str) -> str:
    """按讯飞新版 /v2/iat 文档生成 HMAC-SHA256 鉴权 URL。

    签名原文固定为：
    ``host: ...\ndate: ...\nGET /v2/iat HTTP/1.1``。
    APISecret 只在服务端使用，绝不下发浏览器。
    """

    parsed = urlparse(base_url)
    if parsed.scheme not in {"ws", "wss"} or not parsed.netloc:
        raise ValueError("实时接口地址必须是 ws:// 或 wss:// URL")
    host = parsed.netloc
    date = formatdate(time.time(), usegmt=True)
    request_line = f"GET {parsed.path or '/'} HTTP/1.1"
    signature_origin = f"host: {host}\ndate: {date}\n{request_line}"
    signature = base64.b64encode(
        hmac.new(api_secret.encode("utf-8"), signature_origin.encode("utf-8"), hashlib.sha256).digest()
    ).decode("ascii")
    authorization_origin = (
        f'api_key="{api_key}",algorithm="hmac-sha256",'
        f'headers="host date request-line",signature="{signature}"'
    )
    query = dict(parse_qsl(parsed.query, keep_blank_values=True))
    query.update(
        {
            "authorization": base64.b64encode(authorization_origin.encode("utf-8")).decode("ascii"),
            "date": date,
            "host": host,
        }
    )
    return urlunparse(parsed._replace(query=urlencode(query)))


def build_long_form_signa(app_id: str, api_key: str, timestamp: int | None = None) -> tuple[str, str]:
    """生成 Long Form /prepare 等接口使用的旧版 signa。

    讯飞 Long Form 文档使用 ``HMAC-SHA1(MD5(app_id + ts), secret_key)``。
    该接口的 secret_key 在当前公开文档/示例中对应应用接口密钥 APIKey，
    不是新版 WebSocket 的 APISecret；因此两套鉴权刻意分开实现。
    """

    ts = str(int(time.time() if timestamp is None else timestamp))
    digest = hashlib.md5(f"{app_id}{ts}".encode("utf-8")).hexdigest()
    signa = base64.b64encode(hmac.new(api_key.encode("utf-8"), digest.encode("utf-8"), hashlib.sha1).digest()).decode(
        "ascii"
    )
    return ts, signa

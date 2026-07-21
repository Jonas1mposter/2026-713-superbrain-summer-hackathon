#!/usr/bin/env python3
# 生成二维码：优先通过 HTTPS 接口下载标准 PNG；若网络受限则退回本地 segno 库
import urllib.request
import urllib.parse
import sys
import os

APP_URL = "https://140dd2015f2945d2a6e61d6356cc6be6.app.codebuddy.work"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "星愈App二维码.png")

def download():
    params = {
        "size": "600x600",
        "margin": "20",
        "color": "1A2A3A",   # 深蓝近 App 主色文字
        "bgcolor": "FFFFFF",
        "format": "png",
        "ecc": "M",
        "data": APP_URL,
    }
    q = "&".join(f"{k}={urllib.parse.quote(str(v))}" for k, v in params.items())
    url = "https://api.qrserver.com/v1/create-qr-code/?" + q
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=25) as r:
        data = r.read()
    if not data or len(data) < 200:
        raise RuntimeError("empty body")
    # 基本校验为 PNG
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise RuntimeError("not a png: " + data[:16].hex())
    with open(OUT, "wb") as f:
        f.write(data)
    print("DOWNLOAD_OK", len(data), "bytes ->", OUT)

def local_fallback():
    import segno
    qr = segno.make(APP_URL, error="m")
    qr.save(OUT, scale=10, border=4, dark="#1A2A3A", light="#FFFFFF")
    print("SEGNO_OK ->", OUT)

if __name__ == "__main__":
    try:
        download()
    except Exception as e:
        print("download failed:", type(e).__name__, str(e)[:160])
        try:
            local_fallback()
        except Exception as e2:
            print("fallback failed:", type(e2).__name__, str(e2)[:160])
            sys.exit(1)

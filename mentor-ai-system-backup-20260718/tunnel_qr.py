import qrcode
from PIL import Image, ImageDraw, ImageFont

URL = "https://bench-departmental-water-ontario.trycloudflare.com"

# Build QR
qr = qrcode.QRCode(
    version=3,
    error_correction=qrcode.constants.ERROR_CORRECT_M,
    box_size=14,
    border=4,
)
qr.add_data(URL)
qr.make(fit=True)
img = qr.make_image(fill_color="#1f2937", back_color="white").convert("RGB")

W, H = img.size

# Canvas with title + url below
margin = 24
title_h = 46
url_h = 30
canvas = Image.new("RGB", (W, H + margin * 2 + title_h + url_h), "white")
canvas.paste(img, (0, margin + title_h))

d = ImageDraw.Draw(canvas)
try:
    font_t = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 26)
    font_u = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 16)
except Exception:
    font_t = ImageFont.load_default()
    font_u = ImageFont.load_default()

d.text((W // 2, margin + title_h - 38), "扫码访问导师匹配系统(公网)", fill="#111827", font=font_t, anchor="mm")
d.text((W // 2, margin + title_h + H + 12), URL, fill="#2563eb", font=font_u, anchor="mm")

out = "C:/Users/mmm/WorkBuddy/2026-07-15-11-29-19/mentor-ai-system/tunnel_qr.png"
canvas.save(out)
print("saved", out, canvas.size)

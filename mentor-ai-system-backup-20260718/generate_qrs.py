import qrcode
from PIL import Image, ImageDraw, ImageFont

BASE = "https://groove-mentor-themes-figure.trycloudflare.com"

ENDS = [
    ("导师端（注册 / 登录）", "/register", "导师在这里注册账号并登录"),
    ("学员端（报名入口）", "/student-register", "学员在这里注册报名"),
    ("管理端（后台）", "/dashboard", "管理员进入管理后台"),
]


def make_qr(url, size=300):
    qr = qrcode.QRCode(box_size=10, border=3, error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data(url)
    qr.make(fit=True)
    return qr.make_image(fill_color="#1f2937", back_color="white").convert("RGB").resize((size, size))


try:
    font_t = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 30)
    font_s = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 18)
    font_u = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 15)
except Exception:
    font_t = font_s = font_u = ImageFont.load_default()

W = 620
pad = 24
qr_box = 300
card_h = qr_box + 96
gap = 18
header_h = 150
H = header_h + pad + len(ENDS) * card_h + (len(ENDS) - 1) * gap + pad

canvas = Image.new("RGB", (W, H), "white")
d = ImageDraw.Draw(canvas)

# Header
d.text((W // 2, 40), "AI 导师匹配系统 · 公网入口", fill="#111827", font=font_t, anchor="mm")
d.text((W // 2, 84), BASE, fill="#2563eb", font=font_u, anchor="mm")
d.text((W // 2, 116), "手机扫码即可访问（无需在同一局域网）", fill="#6b7280", font=font_s, anchor="mm")

y = header_h + pad
for title, path, desc in ENDS:
    url = BASE + path
    qr = make_qr(url, qr_box)
    canvas.paste(qr, (pad, y))
    tx = pad + qr_box + 24
    d.text((tx, y + 30), title, fill="#111827", font=font_t, anchor="lm")
    d.text((tx, y + 78), desc, fill="#374151", font=font_s, anchor="lm")
    d.text((tx, y + 120), url, fill="#2563eb", font=font_u, anchor="lm")
    y += card_h + gap

out = "C:/Users/mmm/WorkBuddy/2026-07-15-11-29-19/mentor-ai-system/tunnel_qr_3ends.png"
canvas.save(out)
print("saved", out, canvas.size)

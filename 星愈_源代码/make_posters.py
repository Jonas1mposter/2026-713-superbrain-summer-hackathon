# -*- coding: utf-8 -*-
"""星愈App 温馨海报生成器：把 AI 插画与清晰中文排版合成两张竖向海报。"""
import glob, os
from PIL import Image, ImageDraw, ImageFont

ASSETS = "poster-assets"
OUT = "poster-output"
os.makedirs(OUT, exist_ok=True)

W, H = 1080, 1920
FONT = "C:/Windows/Fonts"

def F(name, sz):
    return ImageFont.truetype(os.path.join(FONT, name), sz)

# 字体（微软雅黑常规 + 粗体）
FT_TITLE = F("msyhbd.ttc", 76)
FT_EN    = F("msyh.ttc", 30)
FT_TAG   = F("msyhbd.ttc", 30)
FT_SLOG  = F("msyh.ttc", 40)
FT_HEAD  = F("msyhbd.ttc", 38)
FT_DESC  = F("msyh.ttc", 30)
FT_FOOT  = F("msyh.ttc", 28)

def wrap(text, font, max_w):
    lines = []
    for para in text.split("\n"):
        cur = ""
        for ch in para:
            if font.getlength(cur + ch) <= max_w:
                cur += ch
            else:
                lines.append(cur)
                cur = ch
        lines.append(cur)
    return lines

def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))

def make_poster(src, pal, content):
    pal = {k: hex2rgb(v) for k, v in pal.items()}
    img = Image.open(src).convert("RGB")
    iw, ih = img.size
    img = img.resize((W, int(ih * (W / iw))))
    crop_h = 1080
    if img.height >= crop_h:
        img = img.crop((0, 0, W, crop_h))
    else:
        bg = Image.new("RGB", (W, crop_h), pal["bg"])
        bg.paste(img, (0, 0)); img = bg

    base = Image.new("RGB", (W, H), pal["bg"])
    base.paste(img, (0, 0))
    d = ImageDraw.Draw(base, "RGBA")

    # 白色圆角卡（带柔和阴影）
    card_top = 980
    d.rounded_rectangle([44, card_top + 14, W - 44, H - 54], radius=44, fill=(0, 0, 0, 30))
    d.rounded_rectangle([44, card_top, W - 44, H - 68], radius=44, fill=pal["card"])
    d = ImageDraw.Draw(base, "RGBA")

    PAD = 96
    x = PAD
    y = card_top + 70

    # 顶部小标签
    tag = content["tag"]
    tw = d.textlength(tag, font=FT_TAG)
    d.rounded_rectangle([x, y, x + tw + 44, y + 56], radius=28, fill=pal["accent"])
    d.text((x + 22, y + 11), tag, font=FT_TAG, fill=(255, 255, 255))
    y += 86

    # 主标题
    d.text((x, y), content["title"], font=FT_TITLE, fill=pal["ink"])
    y += 92
    # 英文/小标
    d.text((x, y), content["en"], font=FT_EN, fill=pal["muted"])
    y += 52
    # slogan
    for ln in wrap(content["slogan"], FT_SLOG, W - 2 * PAD):
        d.text((x, y), ln, font=FT_SLOG, fill=pal["accent2"])
        y += 52
    y += 18

    # 分隔线
    d.line([(x, y), (W - PAD, y)], fill=pal["line"], width=2)
    y += 44

    # 功能列表
    for i, it in enumerate(content["items"]):
        cy = y + 30
        # 数字徽章
        r = 34
        d.ellipse([x, cy - r, x + 2 * r, cy + r], fill=it["color"])
        d.text((x + r - 13, cy - 22), str(i + 1), font=FT_HEAD, fill=(255, 255, 255))
        tx = x + 2 * r + 34
        d.text((tx, y - 2), it["head"], font=FT_HEAD, fill=pal["ink"])
        dy = y + 50
        for ln in wrap(it["desc"], FT_DESC, W - tx - PAD):
            d.text((tx, dy), ln, font=FT_DESC, fill=pal["muted"])
            dy += 42
        y = max(dy, cy + r) + 40

    # 底部标语
    d.line([(x, y), (W - PAD, y)], fill=pal["line"], width=2)
    y += 34
    d.text((x, y), content["footer"], font=FT_FOOT, fill=pal["muted"])

    out = os.path.join(OUT, content["file"])
    base.convert("RGB").save(out, "PNG")
    print("saved", out)

imgs = sorted(glob.glob(os.path.join(ASSETS, "*.png")))
print("images:", imgs)

# ---------- 海报1：品牌 + 记录观察 ----------
make_poster(imgs[0], {
    "bg": "#FFF6F3", "card": "#FFFFFF", "line": "#F1D9D2",
    "ink": "#5A4A4A", "muted": "#9A8580", "accent": "#F4A9B8", "accent2": "#E07A90",
}, {
    "file": "poster1.png",
    "tag": "自闭症儿童家长专属",
    "title": "星愈",
    "en": "XingYu · 饮食观察小助手",
    "slogan": "用科学的方法，观察饮食与身体的联系",
    "items": [
        {"color": "#F4A9B8", "head": "记录每日饮食", "desc": "拍照 / 语音 / 文字，轻松录入孩子吃了什么"},
        {"color": "#F6C28B", "head": "观察身体反应", "desc": "情绪 · 行为 · 皮肤 · 肠胃 · 睡眠 全面记录"},
        {"color": "#A9C7E8", "head": "智能发现规律", "desc": "自动关联饮食与反应，给出温和可落地的建议"},
        {"color": "#B3D8B0", "head": "社区温暖陪伴", "desc": "共享友好食谱，和千万家长彼此支持"},
    ],
    "footer": "温柔陪伴每一个家庭的成长之路",
})

# ---------- 海报2：数据洞察 + 社区 ----------
make_poster(imgs[1], {
    "bg": "#F1F8F5", "card": "#FFFFFF", "line": "#D6Ebe3",
    "ink": "#3E5A54", "muted": "#7E938C", "accent": "#7FC9BC", "accent2": "#3FA497",
}, {
    "file": "poster2.png",
    "tag": "数据背后有温度",
    "title": "懂数据的陪伴",
    "en": "Insight · 不止记录，更懂孩子",
    "slogan": "让每一餐的观察，都变成安心的底气",
    "items": [
        {"color": "#7FC9BC", "head": "智能识别录入", "desc": "一句话口述，自动分类食物与身体反应"},
        {"color": "#9DB8E0", "head": "趋势一目了然", "desc": "7 / 14 / 30 天反应趋势，变化看得见"},
        {"color": "#E6B36A", "head": "专属友好食谱", "desc": "GFCF 友好食谱，营养又安心"},
        {"color": "#C9A9D8", "head": "家长互助社区", "desc": "真实经验分享，彼此照亮前行的路"},
    ],
    "footer": "星愈，与千万家长一起温柔前行",
})

print("ALL_DONE")

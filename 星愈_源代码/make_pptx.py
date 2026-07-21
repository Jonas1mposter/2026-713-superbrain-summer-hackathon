# -*- coding: utf-8 -*-
"""纯标准库生成「星愈」路演 PPT (.pptx)，不依赖 python-pptx。
通过手写 OOXML 并打包为 zip 实现。"""
import zipfile, os, datetime

EMU = 914400
SW, SH = 13.333, 7.5

def inch(v): return int(round(v * EMU))
def esc(t):
    return (str(t).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
            .replace('"', '&quot;'))

# 配色
PRIMARY   = "6B8EB8"
PRIMARY_L = "9BB0D0"
PRIMARY_D = "4A70A0"
ACCENT    = "E8A87C"
ACCENT_D  = "D4916A"
INK       = "2E3848"
GREY      = "6B7280"
LIGHT     = "F4F6FA"
CARD      = "EEF2F8"
WHITE     = "FFFFFF"
FONT = "Microsoft YaHei"

# ---------------- XML 构建基元 ----------------
def run_xml(text, size_pt, color_hex, bold=False, italic=False):
    b = ' b="1"' if bold else ''
    i = '<a:i/>' if italic else ''
    return (f'<a:r><a:rPr lang="zh-CN" sz="{int(round(size_pt*100))}"{b}>{i}'
            f'<a:solidFill><a:srgbClr val="{color_hex}"/></a:solidFill>'
            f'<a:latin typeface="{FONT}"/><a:ea typeface="{FONT}"/></a:rPr>'
            f'<a:t>{esc(text)}</a:t></a:r>')

def para_xml(runs, align='l', sa=6, line=None, anchor_inline=False):
    lns = f'<a:lnSpc><a:spcPct val="{int(round((line or 1.15)*1000))}"/></a:lnSpc>' if line else ''
    spc = (f'<a:spcBef><a:spcPts val="0"/></a:spcBef>'
           f'<a:spcAft><a:spcPts val="{int(round(sa*100))}"/></a:spcAft>')
    pPr = f'<a:pPr algn="{align}">{lns}{spc}</a:pPr>'
    return f'<a:p>{pPr}{"".join(runs)}</a:p>'

def box(eid, x, y, w, h, fill=None, line=None, line_w=1.0, geom='rect',
        anchor='t', paras=None):
    fillxml = f'<a:solidFill><a:srgbClr val="{fill}"/></a:solidFill>' if fill else '<a:noFill/>'
    if line:
        lnxml = f'<a:ln w="{int(round(line_w*12700))}"><a:solidFill><a:srgbClr val="{line}"/></a:solidFill></a:ln>'
    else:
        lnxml = '<a:ln><a:noFill/></a:ln>'
    if paras:
        body = ''.join(paras)
        bp = f'<a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="{anchor}"><a:noAutofit/></a:bodyPr>'
        tx = f'<p:txBody>{bp}<a:lstStyle/>{body}</p:txBody>'
    else:
        tx = '<p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody>'
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{eid}" name="b{eid}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>'
            f'<p:spPr><a:xfrm><a:off x="{inch(x)}" y="{inch(y)}"/><a:ext cx="{inch(w)}" cy="{inch(h)}"/></a:xfrm>'
            f'<a:prstGeom prst="{geom}"><a:avLst/></a:prstGeom>{fillxml}{lnxml}</p:spPr>{tx}</p:sp>')

def slide_xml(shapes):
    tree = ''.join(shapes)
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            '<p:cSld><p:spTree>'
            '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
            '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
            '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
            f'{tree}'
            '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>')

# ---------------- 幻灯片内容 ----------------
slides = []  # 每个元素为 list of shape-xml

def build():
    pass

# 通用页脚 / 标签
def footer(shapes, page, start_id):
    nid = start_id
    shapes.append(box(nid, 0.55, 7.05, 9, 0.35, paras=[para_xml([run_xml('星愈 · 观察饮食反应', 9, PRIMARY_L, False)], sa=0)]))
    nid += 1
    shapes.append(box(nid, 11.0, 7.05, 1.78, 0.35, paras=[para_xml([run_xml(f'{page:02d} / 12', 9, GREY, False)], align='r', sa=0)]))
    nid += 1
    return nid

def section_tag(shapes, start_id, txt, color=ACCENT):
    nid = start_id
    shapes.append(box(nid, 0.55, 0.62, 0.16, 0.42, fill=color))
    nid += 1
    shapes.append(box(nid, 0.85, 0.6, 8, 0.46, paras=[para_xml([run_xml(txt, 14, GREY, True)], anchor_inline=True, sa=0)], anchor='ctr'))
    nid += 1
    return nid

# ===== Slide 1 封面 =====
def s1():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=PRIMARY_D)); nid += 1
    sh.append(box(nid, 9.6, -1.4, 4.2, 4.2, fill=PRIMARY, geom='ellipse')); nid += 1
    sh.append(box(nid, 10.9, 4.6, 3.6, 3.6, fill=ACCENT_D, geom='ellipse')); nid += 1
    sh.append(box(nid, -1.0, 5.4, 3.2, 3.2, fill=PRIMARY, geom='ellipse')); nid += 1
    sh.append(box(nid, 0.9, 1.55, 11, 0.5, paras=[para_xml([run_xml('儿童食物敏感 · 科学记录 · 温柔陪伴', 16, ACCENT, True)], sa=0)])); nid += 1
    sh.append(box(nid, 0.85, 2.35, 11.5, 1.7, paras=[
        para_xml([run_xml('星愈', 72, WHITE, True)], sa=10, line=1.0),
        para_xml([run_xml('观察饮食反应', 30, PRIMARY_L, False)], sa=0, line=1.0)])); nid += 1
    sh.append(box(nid, 0.9, 4.55, 2.2, 0.09, fill=ACCENT)); nid += 1
    sh.append(box(nid, 0.9, 4.85, 11, 1.0, paras=[
        para_xml([run_xml('把模糊的感受，变成可以追溯的客观线索。', 17, WHITE, False)], sa=8, line=1.3),
        para_xml([run_xml('一份随身记录表格，帮你沉淀饮食与行为的数据，看见孩子的身体信号。', 13, PRIMARY_L, False)], sa=0, line=1.3)])); nid += 1
    sh.append(box(nid, 0.92, 6.65, 11, 0.4, paras=[para_xml([run_xml('项目路演  |  2026', 12, PRIMARY_L, False)], sa=0)])); nid += 1
    return sh

# ===== Slide 2 定位 =====
def s2():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'ELEVATOR PITCH · 一句话定位')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('我们是做什么的', 30, INK, True)], sa=0)])); nid += 1
    sh.append(box(nid, 0.85, 2.05, 11.6, 2.5, fill=CARD, geom='roundRect', anchor='ctr', paras=[
        para_xml([run_xml('星愈是一款面向过敏 / 敏感体质儿童的', 19, INK, False), run_xml('饮食反应记录与陪伴 App', 19, PRIMARY_D, True), run_xml('。', 19, INK, False)], sa=10, line=1.35),
        para_xml([run_xml('家长用 30 秒记录每日饮食与情绪、行为、皮肤、肠胃反应，', 19, INK, False)], sa=10, line=1.35),
        para_xml([run_xml('系统自动生成趋势图表，帮你在延迟数小时甚至数日的反应中，', 19, INK, False)], sa=10, line=1.35),
        para_xml([run_xml('找到饮食与身体的关联。', 19, INK, False)], sa=0, line=1.35)])); nid += 1
    sh.append(box(nid, 0.95, 4.95, 11.4, 1.6, paras=[
        para_xml([run_xml('星愈', 15, ACCENT_D, True), run_xml(' 不是诊断工具，而是一本随身的数据笔记本。', 15, GREY, False)], sa=10, line=1.5),
        para_xml([run_xml('不诊断、不开处方、不强制忌口——只帮你「看见」，把分析与决定的权利留给你。', 15, GREY, False)], sa=0, line=1.5)])); nid += 1
    nid = footer(sh, 2, nid)
    return sh

# ===== Slide 3 痛点 =====
def s3():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'PROBLEM · 痛点')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('家长的困境：信号被掩盖，关联被断开', 28, INK, True)], sa=0)])); nid += 1
    pains = [
        ('反应延迟，难以关联', '食物带来的身体反应常滞后数小时乃至数日，大脑很难把行为变化与饮食建立联系。'),
        ('信号被当成「脾气差」', '烦躁、湿疹、腹泻等被误读为性格或皮肤问题，身体发出的信号就这样被掩盖。'),
        ('缺少趁手工具', '市面产品多为诊断 / 忌口导向，缺乏「温和记录 + 长期观察」的陪伴式工具。'),
        ('家长焦虑两难', '海量信息难辨真伪，忌口怕营养不良，不忌口怕加重——决策缺乏自己的数据支撑。'),
    ]
    x, cw, gap = 0.85, 2.78, 0.16
    for i, (t1, t2) in enumerate(pains):
        cx = x + i * (cw + gap)
        sh.append(box(nid, cx, 2.2, cw, 3.0, fill=CARD, geom='roundRect')); nid += 1
        sh.append(box(nid, cx, 2.2, cw, 0.62, fill=PRIMARY, geom='roundRect', anchor='ctr', paras=[para_xml([run_xml(f'0{i+1}', 20, WHITE, True), run_xml('  ' + t1, 13, WHITE, True)], sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.2, 3.0, cw - 0.4, 2.05, paras=[para_xml([run_xml(t2, 12.5, INK, False)], sa=0, line=1.35)])); nid += 1
    sh.append(box(nid, 0.85, 5.55, 11.6, 0.95, fill=PRIMARY_D, geom='roundRect', anchor='ctr', paras=[para_xml([run_xml('数据印证：', 15, ACCENT, True), run_xml('中国 0–5 岁儿童食物过敏自报患病率已达 4.81%，且呈持续上升趋势。', 15, WHITE, False)], sa=0)])); nid += 1
    nid = footer(sh, 3, nid)
    return sh

# ===== Slide 4 解决方案 =====
def s4():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=LIGHT)); nid += 1
    nid = section_tag(sh, nid, 'SOLUTION · 解决方案')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('星愈 = 一份随身记录表格 + 一个温柔的数据看板', 27, INK, True)], sa=0)])); nid += 1
    princ = [
        ('不诊断', '不做医疗判断，不替代医生。星愈的定位是记录与观察。'),
        ('不强制忌口', '把分析与决定的权利留给你，避免「一刀切」带来的营养风险。'),
        ('只帮你看见', '把每日模糊的感受，沉淀为可对比、可追溯的客观线索。'),
    ]
    x, cw = 0.85, 3.78
    for i, (t1, t2) in enumerate(princ):
        cx = x + i * (cw + 0.13)
        sh.append(box(nid, cx, 2.3, cw, 2.5, fill=WHITE, line=PRIMARY_L, line_w=1.2, geom='roundRect')); nid += 1
        sh.append(box(nid, cx + 0.3, 2.6, 0.7, 0.7, fill=ACCENT, geom='ellipse', anchor='ctr', paras=[para_xml([run_xml(str(i+1), 22, WHITE, True)], align='ctr', sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.3, 3.5, cw - 0.6, 0.5, paras=[para_xml([run_xml(t1, 18, PRIMARY_D, True)], sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.3, 4.05, cw - 0.6, 1.5, paras=[para_xml([run_xml(t2, 13, INK, False)], sa=0, line=1.4)])); nid += 1
    sh.append(box(nid, 0.85, 5.25, 11.6, 1.2, paras=[para_xml([run_xml('慢慢记录，慢慢摸索，找到让孩子更舒服的生活方式。', 18, PRIMARY_D, True, True)], align='ctr', sa=0)])); nid += 1
    nid = footer(sh, 4, nid)
    return sh

# ===== Slide 5 核心功能 =====
def s5():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'PRODUCT · 核心功能')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('四大功能，覆盖记录到陪伴', 28, INK, True)], sa=0)])); nid += 1
    feats = [
        ('📝 每日打卡', '早中晚吃了什么，30 秒勾选；拍照留存餐食照片；一键标记睡眠、情绪、皮肤与肠胃反应。', PRIMARY),
        ('📈 趋势看板', '折线 / 扇形 / 柱状图自动生成；支持按天对比、同时段对比（早餐对早餐）。', PRIMARY_D),
        ('🧭 多维追踪', '情绪 😊 · 行为 🏃 · 皮肤 😮‍💨 · 肠胃 💩 四维反应体系，把模糊感受结构化。', ACCENT_D),
        ('🤝 社区陪伴', '分享经验与食谱给其他家长，支持一键分享到微信 / 朋友圈 / 微博 / QQ。', PRIMARY_L),
    ]
    x0, y0, cw, ch, gx, gy = 0.85, 2.25, 5.7, 2.15, 0.2, 0.2
    for i, (t1, t2, col) in enumerate(feats):
        r, c = divmod(i, 2)
        cx, cy = x0 + c * (cw + gx), y0 + r * (ch + gy)
        sh.append(box(nid, cx, cy, cw, ch, fill=CARD, geom='roundRect')); nid += 1
        sh.append(box(nid, cx, cy, 0.14, ch, fill=col)); nid += 1
        sh.append(box(nid, cx + 0.35, cy + 0.22, cw - 0.6, 0.5, paras=[para_xml([run_xml(t1, 18, col, True)], sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.35, cy + 0.82, cw - 0.6, 1.2, paras=[para_xml([run_xml(t2, 12.5, INK, False)], sa=0, line=1.35)])); nid += 1
    nid = footer(sh, 5, nid)
    return sh

# ===== Slide 6 差异化 =====
def s6():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=LIGHT)); nid += 1
    nid = section_tag(sh, nid, 'WHY 星愈 · 差异化')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('为什么是星愈', 28, INK, True)], sa=0)])); nid += 1
    diff = [
        ('延迟反应视角', '专为「数小时后才显现」的慢性食物不耐受设计，而非只捕捉即时过敏。'),
        ('客观而非诊断', '只沉淀数据、不制造焦虑，把判断权交还给家长与医生。'),
        ('温柔设计', '低饱和浅色视觉系统，适配碎片化的育儿时间，降低使用门槛。'),
        ('隐私优先', '本地优先存储 + 后端账号体系（SQLite），数据可同步、可掌控。'),
    ]
    x, cw = 0.85, 2.85
    for i, (t1, t2) in enumerate(diff):
        cx = x + i * (cw + 0.18)
        sh.append(box(nid, cx, 2.3, cw, 3.2, fill=WHITE, line=PRIMARY_L, line_w=1.0, geom='roundRect')); nid += 1
        sh.append(box(nid, cx + cw/2 - 0.45, 2.55, 0.9, 0.9, fill=PRIMARY, geom='ellipse', anchor='ctr', paras=[para_xml([run_xml(str(i+1), 26, WHITE, True)], align='ctr', sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.22, 3.65, cw - 0.44, 0.6, paras=[para_xml([run_xml(t1, 15, PRIMARY_D, True)], align='ctr', sa=0)])); nid += 1
        sh.append(box(nid, cx + 0.22, 4.3, cw - 0.44, 1.1, paras=[para_xml([run_xml(t2, 12, INK, False)], align='ctr', sa=0, line=1.35)])); nid += 1
    nid = footer(sh, 6, nid)
    return sh

# ===== Slide 7 市场 =====
def s7():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'MARKET · 市场机会')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('高频刚需，且持续增长', 28, INK, True)], sa=0)])); nid += 1
    stats = [
        ('4.81%', ['0–5岁儿童', '食物过敏患病率', '（2024）'], PRIMARY_D),
        ('↑ 3.85%', ['2010 至 2024', '患病率持续上升'], ACCENT_D),
        ('~4%', ['儿童至少对一种', '食物过敏'], PRIMARY),
        ('12.30%', ['城市 0–24月龄', '婴幼儿过敏', '现患率'], PRIMARY_L),
    ]
    x, cw = 0.85, 2.78
    for i, (num, lines, col) in enumerate(stats):
        cx = x + i * (cw + 0.16)
        desc_paras = [para_xml([run_xml(ln, 12, WHITE, False)], align='ctr', sa=2, line=1.2) for ln in lines]
        sh.append(box(nid, cx, 2.25, cw, 2.35, fill=col, geom='roundRect', anchor='ctr',
                      paras=[para_xml([run_xml(num, 32, WHITE, True)], align='ctr', sa=4, line=1.0)] + desc_paras)); nid += 1
    sh.append(box(nid, 0.85, 5.0, 11.6, 1.5, paras=[
        para_xml([run_xml('过敏管理是一个长期过程。', 16, INK, True), run_xml(' 孩子从婴幼儿到学龄期都需要持续记录与观察，家长对「趁手记录工具」的需求是高频且刚性的。', 15, GREY, False)], sa=8, line=1.4),
        para_xml([run_xml('数据来源：中国疾病预防控制中心 × 国家卫健委《中国 0–5 岁儿童食物过敏流行现况及影响因素分析》（2024）等公开研究。', 11, GREY, False, True)], sa=0, line=1.4)])); nid += 1
    nid = footer(sh, 7, nid)
    return sh

# ===== Slide 8 商业模式 =====
def s8():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=LIGHT)); nid += 1
    nid = section_tag(sh, nid, 'BUSINESS MODEL · 商业模式')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('免费筑底，多元变现', 28, INK, True)], sa=0)])); nid += 1
    bm = [
        ('基础版免费', '记录、趋势看板、社区陪伴，零门槛获取早期用户。'),
        ('会员订阅', '进阶分析报告、多娃档案、PDF 导出、家人共享。'),
        ('电商 / 内容', '敏宝友好食材、低敏食谱商城，按佣金变现。'),
        ('B 端合作', '与儿科 / 营养科合作，作为随访记录工具。'),
        ('脱敏数据洞察', '群体饮食-反应趋势，服务科研与食品企业。'),
    ]
    y = 2.3
    for i, (t1, t2) in enumerate(bm):
        ry = y + i * 0.86
        sh.append(box(nid, 0.85, ry, 11.6, 0.74, fill=WHITE, line=PRIMARY_L, line_w=1.0, geom='roundRect')); nid += 1
        sh.append(box(nid, 0.85, ry, 3.4, 0.74, fill=PRIMARY, geom='roundRect', anchor='ctr', paras=[para_xml([run_xml(t1, 15, WHITE, True)], sa=0)])); nid += 1
        sh.append(box(nid, 4.4, ry, 7.9, 0.74, anchor='ctr', paras=[para_xml([run_xml(t2, 13, INK, False)], sa=0)])); nid += 1
    nid = footer(sh, 8, nid)
    return sh

# ===== Slide 9 技术架构 =====
def s9():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'TECH · 技术架构')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('轻量、零依赖、开箱即用', 28, INK, True)], sa=0)])); nid += 1
    tech = [
        ('前端', '单文件 SPA（原生 JS），零构建、秒开、极易部署与维护。'),
        ('后端', 'Node.js + 内置 SQLite（node:sqlite），零外部数据库依赖。'),
        ('账号体系', '手机号注册 / 登录 + 微信 OAuth 登录，会话安全可控。'),
        ('分享能力', 'Web Share API + 自建分享弹窗，覆盖微信 / 朋友圈 / 微博 / QQ。'),
        ('部署', '静态托管 + 后端自动同步，开箱即用、可一键发布。'),
    ]
    y = 2.3
    for i, (t1, t2) in enumerate(tech):
        ry = y + i * 0.86
        sh.append(box(nid, 0.85, ry, 11.6, 0.74, fill=CARD, geom='roundRect')); nid += 1
        sh.append(box(nid, 0.85, ry, 2.6, 0.74, fill=ACCENT, geom='roundRect', anchor='ctr', paras=[para_xml([run_xml(t1, 15, WHITE, True)], sa=0)])); nid += 1
        sh.append(box(nid, 3.65, ry, 8.6, 0.74, anchor='ctr', paras=[para_xml([run_xml(t2, 13, INK, False)], sa=0)])); nid += 1
    nid = footer(sh, 9, nid)
    return sh

# ===== Slide 10 路线图 =====
def s10():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=LIGHT)); nid += 1
    nid = section_tag(sh, nid, 'ROADMAP · 路线图')
    sh.append(box(nid, 0.85, 1.35, 11.6, 0.6, paras=[para_xml([run_xml('已上线，并持续进化', 28, INK, True)], sa=0)])); nid += 1
    phases = [
        ('已上线', ['打卡记录 · 趋势看板', '社区分享 · 微信登录'], PRIMARY, True),
        ('Q3', ['多娃档案 · 家人共享', 'PDF 报告导出'], PRIMARY_D, False),
        ('Q4', ['AI 关联提示：', '「某食物持续摄入后', '状态变化」'], ACCENT_D, False),
        ('明年', ['打通医疗机构', '上线低敏食材商城'], ACCENT, False),
    ]
    x, cw = 0.95, 2.78
    sh.append(box(nid, 1.3, 3.35, 10.0, 0.05, fill=PRIMARY_L)); nid += 1
    for i, (ph, lines, col, done) in enumerate(phases):
        cx = x + i * (cw + 0.2)
        sh.append(box(nid, cx, 2.35, cw, 0.6, paras=[para_xml([run_xml(ph, 18, col, True)], align='ctr', sa=0)])); nid += 1
        sh.append(box(nid, cx + cw/2 - 0.22, 3.18, 0.44, 0.44, fill=col, geom='ellipse')); nid += 1
        desc_paras = [para_xml([run_xml(ln, 13, INK, False)], align='ctr', sa=2, line=1.3) for ln in lines]
        sh.append(box(nid, cx, 3.8, cw, 1.9, fill=WHITE, line=col, line_w=1.4, geom='roundRect', anchor='ctr', paras=desc_paras)); nid += 1
        if done:
            sh.append(box(nid, cx, 5.85, cw, 0.4, paras=[para_xml([run_xml('✓ 当前版本', 12, PRIMARY, True)], align='ctr', sa=0)])); nid += 1
    nid = footer(sh, 10, nid)
    return sh

# ===== Slide 11 团队与愿景 =====
def s11():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=WHITE)); nid += 1
    nid = section_tag(sh, nid, 'VISION · 愿景')
    sh.append(box(nid, 0.85, 1.4, 11.6, 0.7, paras=[para_xml([run_xml('让每一个敏感体质的孩子，都被温柔地「看见」', 26, INK, True)], sa=0)])); nid += 1
    sh.append(box(nid, 0.85, 2.35, 5.6, 3.9, fill=CARD, geom='roundRect', paras=[
        para_xml([run_xml('我们的相信', 17, PRIMARY_D, True)], sa=6, line=1.3),
        para_xml([run_xml('家长的长期观察，', 14, INK, False)], sa=6, line=1.3),
        para_xml([run_xml('是最珍贵的第一手数据。', 14, INK, False)], sa=6, line=1.3),
        para_xml([run_xml('', 6, INK, False)], sa=6, line=1.3),
        para_xml([run_xml('我们不替代专业医疗，', 14, INK, False)], sa=6, line=1.3),
        para_xml([run_xml('而是把日常记录变成', 14, INK, False)], sa=6, line=1.3),
        para_xml([run_xml('医患沟通的有力依据。', 14, INK, False)], sa=0, line=1.3)])); nid += 1
    sh.append(box(nid, 6.85, 2.35, 5.6, 3.9, fill=PRIMARY_D, geom='roundRect', paras=[
        para_xml([run_xml('我们在寻找', 17, ACCENT, True)], sa=6, line=1.3),
        para_xml([run_xml('• 早期用户与家长顾问', 14, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('• 儿科 / 营养科医疗合作', 14, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('• 天使轮投资伙伴', 14, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('• 内容 / 电商供应链伙伴', 14, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('', 6, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('一起把「看见」做成', 14, WHITE, False)], sa=6, line=1.3),
        para_xml([run_xml('一件长期的事。', 14, WHITE, False)], sa=0, line=1.3)])); nid += 1
    nid = footer(sh, 11, nid)
    return sh

# ===== Slide 12 结尾 =====
def s12():
    sh, nid = [], 2
    sh.append(box(nid, 0, 0, SW, SH, fill=PRIMARY_D)); nid += 1
    sh.append(box(nid, 9.6, -1.4, 4.2, 4.2, fill=PRIMARY, geom='ellipse')); nid += 1
    sh.append(box(nid, -1.0, 5.0, 3.2, 3.2, fill=ACCENT_D, geom='ellipse')); nid += 1
    sh.append(box(nid, 0.9, 2.2, 11.5, 1.0, paras=[para_xml([run_xml('星愈', 56, WHITE, True)], align='ctr', sa=0)])); nid += 1
    sh.append(box(nid, 5.56, 3.35, 2.2, 0.09, fill=ACCENT)); nid += 1
    sh.append(box(nid, 0.9, 3.7, 11.5, 0.7, paras=[para_xml([run_xml('慢慢记录，慢慢摸索，找到让孩子更舒服的生活方式。', 18, PRIMARY_L, False)], align='ctr', sa=0)])); nid += 1
    sh.append(box(nid, 0.9, 4.8, 11.5, 0.6, paras=[para_xml([run_xml('谢谢观看  ·  期待与你同行', 20, WHITE, True)], align='ctr', sa=0)])); nid += 1
    sh.append(box(nid, 0.9, 5.7, 11.5, 0.5, paras=[para_xml([run_xml('联系方式 / 体验入口：（请在此放置微信 / 邮箱 / 二维码）', 13, PRIMARY_L, False, True)], align='ctr', sa=0)])); nid += 1
    return sh

slides = [s1(), s2(), s3(), s4(), s5(), s6(), s7(), s8(), s9(), s10(), s11(), s12()]

# ---------------- 打包 OOXML ----------------
NS = {
    'ct': 'http://schemas.openxmlformats.org/package/2006/content-types',
    'r':  'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'p':  'http://schemas.openxmlformats.org/presentationml/2006/main',
    'a':  'http://schemas.openxmlformats.org/drawingml/2006/main',
}
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'

def write_zip(path):
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        # [Content_Types].xml
        overrides = ''.join(
            f'<Override PartName="/ppt/slides/slide{i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
            for i in range(len(slides)))
        ct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
              '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
              '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
              '<Default Extension="xml" ContentType="application/xml"/>'
              '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
              '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'
              '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'
              '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
              + overrides +
              '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
              '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
              '</Types>')
        z.writestr('[Content_Types].xml', ct)

        # _rels/.rels
        rels_root = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
            '</Relationships>')
        z.writestr('_rels/.rels', rels_root)

        # ppt/presentation.xml
        sldid = ''.join(f'<p:sldId id="{256+i}" r:id="rId{i+2}"/>' for i in range(len(slides)))
        pres = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
            f'<p:sldIdLst>{sldid}</p:sldIdLst>'
            '<p:sldSz cx="12192000" cy="6858000" type="screen16x9"/>'
            '<p:notesSz cx="6858000" cy="9144000"/>'
            '</p:presentation>')
        z.writestr('ppt/presentation.xml', pres)

        # ppt/_rels/presentation.xml.rels
        pres_rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>']
        for i in range(len(slides)):
            pres_rels.append(f'<Relationship Id="rId{i+2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide{i+1}.xml"/>')
        pres_rels.append('</Relationships>')
        z.writestr('ppt/_rels/presentation.xml.rels', ''.join(pres_rels))

        # slideMaster1.xml
        master = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            '<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>'
            '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
            '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
            '</p:spTree></p:cSld>'
            '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
            '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
            '<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>'
            '</p:sldMaster>')
        z.writestr('ppt/slideMasters/slideMaster1.xml', master)

        # slideMaster1.xml.rels
        master_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>'
            '</Relationships>')
        z.writestr('ppt/slideMasters/_rels/slideMaster1.xml.rels', master_rels)

        # slideLayout1.xml
        layout = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'type="blank" preserve="1">'
            '<p:cSld name="Blank"><p:spTree>'
            '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
            '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
            '</p:spTree></p:cSld>'
            '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>'
            '</p:sldLayout>')
        z.writestr('ppt/slideLayouts/slideLayout1.xml', layout)

        # slideLayout1.xml.rels
        layout_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>'
            '</Relationships>')
        z.writestr('ppt/slideLayouts/_rels/slideLayout1.xml.rels', layout_rels)

        # theme1.xml
        theme = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">'
            '<a:themeElements><a:clrScheme name="Office">'
            '<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>'
            '<a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>'
            '<a:dk2><a:srgbClr val="44546A"/></a:dk2>'
            '<a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>'
            '<a:accent1><a:srgbClr val="6B8EB8"/></a:accent1>'
            '<a:accent2><a:srgbClr val="E8A87C"/></a:accent2>'
            '<a:accent3><a:srgbClr val="A5A5A5"/></a:accent3>'
            '<a:accent4><a:srgbClr val="FFC000"/></a:accent4>'
            '<a:accent5><a:srgbClr val="5B9BD5"/></a:accent5>'
            '<a:accent6><a:srgbClr val="70AD47"/></a:accent6>'
            '<a:hlink><a:srgbClr val="0563C1"/></a:hlink>'
            '<a:folHlink><a:srgbClr val="954F72"/></a:folHlink>'
            '</a:clrScheme>'
            '<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/><a:font script="Latn" typeface="Microsoft YaHei"/></a:majorFont>'
            '<a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/><a:font script="Latn" typeface="Microsoft YaHei"/></a:minorFont></a:fontScheme>'
            '<a:fmtScheme name="Office"><a:fillStyleLst/><a:lnStyleLst/><a:effectStyleLst/><a:bgFillStyleLst/></a:fmtScheme>'
            '</a:themeElements></a:theme>')
        z.writestr('ppt/theme/theme1.xml', theme)

        # slides
        for i, sh in enumerate(slides):
            z.writestr(f'ppt/slides/slide{i+1}.xml', slide_xml(sh))
            srel = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
                '</Relationships>')
            z.writestr(f'ppt/slides/_rels/slide{i+1}.xml.rels', srel)

        # docProps
        now = datetime.datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
        core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            '<dc:title>星愈App 路演 PPT</dc:title>'
            '<dc:creator>星愈团队</dc:creator>'
            f'<dcterms:created xsi:type="dcterms:W3CDTF">{now}</dcterms:created>'
            f'<dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>'
            '</cp:coreProperties>')
        z.writestr('docProps/core.xml', core)
        app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" '
            'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'
            '<Application>Microsoft Office PowerPoint</Application>'
            f'<Slides>{len(slides)}</Slides>'
            '</Properties>')
        z.writestr('docProps/app.xml', app)

if __name__ == '__main__':
    out = '星愈App路演PPT.pptx'
    write_zip(out)
    print('saved', out, 'slides:', len(slides))

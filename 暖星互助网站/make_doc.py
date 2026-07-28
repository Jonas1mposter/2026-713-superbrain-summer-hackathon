# -*- coding: utf-8 -*-
import os
from docx import Document
from docx.shared import Pt, RGBColor
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

FONT = "Microsoft YaHei"

def _set_cjk(run):
    run.font.name = FONT
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.get_or_add_rFonts()
    rfonts.set(qn('w:eastAsia'), FONT)

def heading(doc, text, level=1):
    h = doc.add_heading(level=level)
    run = h.add_run(text)
    _set_cjk(run)
    return h

def para(doc, text, bold=False, italic=False, size=None, color=None, align=None):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = color
    _set_cjk(run)
    return p

def bullet(doc, text, level=0):
    p = doc.add_paragraph(style='List Bullet')
    if level:
        p.paragraph_format.left_indent = Pt(18 * level)
    run = p.add_run(text)
    _set_cjk(run)
    return p

def numbered(doc, text):
    p = doc.add_paragraph(style='List Number')
    run = p.add_run(text)
    _set_cjk(run)
    return p

# ---------------- 文档内容 ----------------
doc = Document()

# 正文默认字体
normal = doc.styles['Normal']
normal.font.name = FONT
normal.font.size = Pt(11)
normal.element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), FONT)

# 标题
t = doc.add_heading(level=0)
trun = t.add_run('暖星互助网站：陪伴每一颗星星的成长')
_set_cjk(trun)

para(doc, '—— 一份关于本网站如何帮助孤独症儿童的说明', italic=True, color=RGBColor(0x5b, 0x6b, 0x57))

para(doc,
     '孤独症（自闭症）儿童常常被称作"来自星星的孩子"：他们或许不善言辞，或许对声音、光线格外敏感，'
     '却同样渴望被理解、被看见。暖星互助网站希望成为一束温柔的光——让知识更易得、让表达有出口、'
     '让努力被看见、让家庭不孤单。',
     )

# 一
heading(doc, '一、这个网站是什么', 1)
para(doc,
     '暖星互助网站是一个面向孤独症儿童家庭、特教老师与公益机构的互助平台。它把"科普知识、康复素材、'
     '家长互助、儿童互动、应急求助"集合在一个温暖、易懂、无障碍的网页里。')
bullet(doc, '家长、老师和孩子们无需安装任何软件，打开浏览器就能使用；')
bullet(doc, '支持简体中文、繁體中文、English、日本語、한국어 五种语言；')
bullet(doc, '内置字号调节、朗读、语音输入、关闭动画等无障碍功能，让不同能力与不同语言背景的家庭都能用得上。')

# 二
heading(doc, '二、这个网站会出现在什么地方', 1)
para(doc, '它不是一台冰冷的机器，而是一种随时可以打开的陪伴，会出现在这些地方：')
bullet(doc, '家庭的书桌与客厅：家长用手机或电脑打开，陪孩子一起进入"儿童小天地"；')
bullet(doc, '康复机构与特教课堂：老师把它当作课堂辅助工具，引导孩子练习表达与创作；')
bullet(doc, '公益与慈善活动：通过"做慈善"按钮和分享链接，把资源传递给更多家庭；')
bullet(doc, '线上社群：家长把链接发给同为照顾者的朋友，让更多人获得支持。')

# 三
heading(doc, '三、它能给孤独症儿童带来什么帮助', 1)

heading(doc, '1. 在游戏与创作中练习表达（儿童小天地）', 2)
bullet(doc, 'AI 小课堂：教孩子用"让 AI 画一幅画"的方式把想法说出来，从选词到写提示词，逐步锻炼语言与表达能力；每过一关还能收获金币，建立成就感。')
bullet(doc, '创作广场：孩子可以上传自己的画作或小游戏，公开展示并被他人看到，获得"被看见、被认可"的积极体验——这是社交信心的重要来源。')
bullet(doc, '虚拟伙伴：一个可以穿衣打扮的小伙伴，用装扮游戏降低社交压力，给孩子稳定、安全的情感陪伴。')

heading(doc, '2. 多语言与无障碍，让每个孩子都能用', 2)
para(doc,
     '朗读功能把文字变成声音，帮助阅读有困难的孩子理解内容；语音输入让孩子"说"就能变成文字；'
     '调大字号、关闭动画则照顾视觉敏感与注意力容易分散的孩子。技术应当为差异服务，而不是把人挡在门外。')

heading(doc, '3. 夸夸墙：持续的正向鼓励', 2)
para(doc,
     '夸夸墙收集来自家人、老师与陌生人的一句句夸奖。对孤独症儿童而言，频繁、具体的正向反馈，'
     '有助于建立自我价值感，让他们更愿意尝试与表达。')

heading(doc, '4. 安全感：应急与求助', 2)
para(doc,
     '应急求助页汇集了情绪失控应对、儿童防走失指南和帮扶热线，在关键时刻为家庭提供清晰、'
     '可操作的指引，让慌乱时也有处可寻。')

# 四
heading(doc, '四、它也支持家长与特教老师', 1)
para(doc,
     '家长互助社区让照顾者分享经验、互相打气，减轻孤独与焦虑。当家长被支持，孩子也就被更好地支持。'
     '机构查询则帮助家庭找到就近的专业资源，少走弯路。')

# 五
heading(doc, '五、写在最后', 1)
para(doc,
     '暖星互助网站未必能替代专业康复，但它希望成为日常里那一点点温暖：让知识更易得、让表达有出口、'
     '让努力被看见、让家庭不孤单。愿每一个孩子，都能被这个世界温柔相待。')

para(doc, '暖星互助 · 用爱与专业，陪伴每一颗星星。', italic=True, color=RGBColor(0x5b, 0x6b, 0x57))

out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets', 'docs')
os.makedirs(out_dir, exist_ok=True)
docx_path = os.path.join(out_dir, 'autism-help-guide.docx')
doc.save(docx_path)
print('SAVED_DOCX:', docx_path)

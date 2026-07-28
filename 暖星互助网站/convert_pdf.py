# -*- coding: utf-8 -*-
import os
import win32com.client

base = os.path.dirname(os.path.abspath(__file__))
docs = os.path.join(base, 'assets', 'docs')
docx = os.path.join(docs, 'autism-help-guide.docx')
pdf = os.path.join(docs, 'autism-help-guide.pdf')

word = win32com.client.Dispatch('Word.Application')
word.Visible = False
try:
    doc = word.Documents.Open(docx)
    doc.SaveAs(pdf, FileFormat=17)  # 17 = wdFormatPDF
    doc.Close()
    print('SAVED_PDF:', pdf)
finally:
    word.Quit()

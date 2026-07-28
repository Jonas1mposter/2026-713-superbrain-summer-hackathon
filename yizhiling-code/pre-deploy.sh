#!/bin/bash
# pre-deploy.sh — 上传前必跑！检查所有文件语法
# 用法: bash pre-deploy.sh

NODE="C:/Users/hugoc/.workbuddy/binaries/node/versions/22.22.2/node.exe"
DIR="C:/Users/hugoc/WorkBuddy/2026-07-15-09-42-29"
ERRORS=0

echo "========== 益志领 预部署检查 =========="
echo "目录: $DIR"

# 1. 检查 Node.js 文件语法
for f in chat-server-prod.js screening.js; do
  if [ -f "$DIR/$f" ]; then
    "$NODE" --check "$DIR/$f" 2>&1 && echo "✓ $f" || { echo "✗ $f 语法错误！"; ERRORS=$((ERRORS+1)); }
  fi
done

# 2. 检查 HTML 内嵌 JS 语法
for f in mentor.html student.html; do
  if [ -f "$DIR/$f" ]; then
    "$NODE" -e "const fs=require('fs');const h=fs.readFileSync(process.argv[1],'utf8');const m=h.match(/<script>([\s\S]*?)<\/script>/g);if(!m){process.exit(0)}let e=0;m.forEach((s,i)=>{try{new Function(s.replace(/<\/?script>/g,''))}catch(err){e++;console.log('  Block '+i+': '+err.message.substring(0,80))}});process.exit(e>0?1:0)" "$DIR/$f" 2>&1
    [ $? -eq 0 ] && echo "✓ $f" || { echo "✗ $f JS语法错误！"; ERRORS=$((ERRORS+1)); }
  fi
done

# 3. 检查死代码
grep -q "function scheduleStudentReply\|function generateStudentReply\|function runScreen\|function showScreenError" "$DIR/mentor.html" 2>/dev/null
if [ $? -eq 0 ]; then echo "✗ mentor.html 仍有死代码函数！"; ERRORS=$((ERRORS+1)); else echo "✓ 无死代码"; fi

# 4. 检查敏感信息
grep -q "BKOZkgOD0K15gsjok3d7hd8ierYm70FE" "$DIR/chat-server-prod.js" 2>/dev/null
if [ $? -eq 0 ]; then echo "✗ chat-server-prod.js 仍有硬编码密钥！"; ERRORS=$((ERRORS+1)); else echo "✓ 无硬编码密钥"; fi

echo "======================================"
if [ $ERRORS -gt 0 ]; then echo "✗ 发现 $ERRORS 个问题，请修复后再部署！"; exit 1; else echo "✓ 全部通过，可以部署"; exit 0; fi

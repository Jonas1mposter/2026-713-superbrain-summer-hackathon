#!/bin/bash
# ============================================
# 益志领 chat-server 启动 + 全端点健康检查
# 用法: bash ensure-server.sh
# 以后每次改完 mentor.html 跑这个就行
# ============================================

NODE="C:/Users/hugoc/.workbuddy/binaries/node/versions/22.22.2/node.exe"
SERVER_DIR="/c/Users/hugoc/WorkBuddy/2026-07-15-09-42-29"
PORT=3001
TMP="$SERVER_DIR/.ensure_tmp.txt"

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

pass=0
fail=0

check() {
    local name="$1"; local url="$2"; local method="${3:-GET}"; local body="${4:-}"
    if [ "$method" = "POST" ]; then
        code=$(curl -s -o "$TMP" -w "%{http_code}" -X POST "$url" \
            -H "Content-Type: application/json" -d "$body" --max-time 30 2>/dev/null)
    else
        code=$(curl -s -o "$TMP" -w "%{http_code}" "$url" --max-time 5 2>/dev/null)
    fi
    if [ "$code" = "200" ]; then
        echo -e "  ${GREEN}[PASS]${NC} $name (HTTP $code)"
        ((pass++))
    else
        echo -e "  ${RED}[FAIL]${NC} $name (HTTP $code)"
        ((fail++))
    fi
}

echo "============================================"
echo "  益志领 chat-server 健康检查"
echo "  $(date '+%Y-%m-%d %H:%M:%S')"
echo "============================================"

# 1. 端口检查
echo ""
echo "[1/2] 端口检查..."
if netstat -ano 2>/dev/null | grep -q ":$PORT.*LISTENING"; then
    echo -e "  ${GREEN}[OK]${NC} 端口 $PORT 已在监听"
else
    echo -e "  ${YELLOW}[启动]${NC} 端口 $PORT 未监听，正在启动..."
    cd "$SERVER_DIR" && "$NODE" chat-server.js &
    sleep 2
    if netstat -ano 2>/dev/null | grep -q ":$PORT.*LISTENING"; then
        echo -e "  ${GREEN}[OK]${NC} chat-server 已启动"
    else
        echo -e "  ${RED}[FAIL]${NC} 启动失败！请手动执行: node chat-server.js"
        exit 1
    fi
fi

# 2. 端点全量检查
echo ""
echo "[2/2] API 端点检查..."

check "首页 mentor.html"          "http://localhost:$PORT/"
check "注册同步飞书"              "http://localhost:$PORT/api/register"  POST \
    '{"name":"hc","phone":"13800000000","gender":"男","city":"上海","industry":"教育","expertise":["职业规划"],"source":"自主报名","willing":"是"}'
check "匹配学生 (飞书实时)"        "http://localhost:$PORT/api/match-students" POST \
    '{"gender":"男","industry":"互联网科技","expertise":["职业规划"],"teachingTopics":["职场发展规划"],"hours":10,"maxStudents":3,"city":"上海"}'
check "视频会议"                  "http://localhost:$PORT/api/video-call" POST \
    '{"mentorName":"test","studentName":"test","meetingId":"test-123"}'

echo ""
echo "============================================"
if [ $fail -eq 0 ]; then
    echo -e "  ${GREEN}全部通过！$pass/$((pass+fail)) 端点正常${NC}"
    echo -e "  ${GREEN}前端 fetch 飞书数据已就绪 ✓${NC}"
else
    echo -e "  ${RED}$fail 个端点异常！${NC}"
fi
echo "============================================"
rm -f "$TMP"
exit $fail

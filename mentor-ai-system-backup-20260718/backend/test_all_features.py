"""全功能测试脚本 - 使用标准库 urllib，无需第三方依赖"""
import json
import urllib.request
import urllib.error
import urllib.parse

BASE = "http://localhost:5000"

results = []
passed = 0
failed = 0


def call(method, path, payload=None, expect_status=200):
    """发起 HTTP 请求，返回 (ok, status, data)"""
    url = BASE + path
    data = None
    headers = {'Content-Type': 'application/json'}
    if payload is not None:
        data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            status = resp.status
            body = resp.read().decode('utf-8')
            try:
                parsed = json.loads(body)
            except:
                parsed = body
            ok = (status == expect_status)
            return ok, status, parsed
    except urllib.error.HTTPError as e:
        body = e.read().decode('utf-8')
        try:
            parsed = json.loads(body)
        except:
            parsed = body
        ok = (e.code == expect_status)
        return ok, e.code, parsed
    except Exception as e:
        return False, 0, str(e)


def check(name, method, path, payload=None, expect_status=200, expect_fields=None):
    global passed, failed
    ok, status, data = call(method, path, payload, expect_status)
    info = ""
    if ok and expect_fields:
        for f in expect_fields:
            if isinstance(data, dict) and f not in data:
                ok = False
                info = f" 缺少字段 {f}"
    if ok:
        passed += 1
        results.append(f"  ✅ PASS  {name}  [{method} {path}] -> {status}")
    else:
        failed += 1
        results.append(f"  ❌ FAIL  {name}  [{method} {path}] -> {status} | {info} | {str(data)[:200]}")
    return ok, status, data


print("=" * 70)
print("AI 导师管理体系 - 全功能测试")
print("=" * 70)

# ---------- 1. 健康检查 ----------
print("\n[1] 基础健康检查")
check("健康检查", "GET", "/api/health", expect_fields=["status"])

# ---------- 2. 仪表盘 ----------
print("\n[2] 仪表盘 Dashboard")
check("仪表盘统计", "GET", "/api/dashboard/stats", expect_fields=["mentors", "students", "events"])
check("导师等级分布", "GET", "/api/dashboard/mentor-grade-distribution")
check("月度活动趋势", "GET", "/api/dashboard/monthly-activity-trend")
check("匹配成功率趋势", "GET", "/api/dashboard/match-success-trend")
check("AI自动化统计", "GET", "/api/dashboard/automation-stats", expect_fields=["automationRate"])

# ---------- 3. 导师管理 ----------
print("\n[3] 导师管理 Mentors")
check("导师列表", "GET", "/api/mentors", expect_fields=["data", "total"])
check("导师列表(筛选status)", "GET", "/api/mentors?status=approved")
check("导师列表(筛选industry)", "GET", "/api/mentors?industry=" + urllib.parse.quote("科技"))
# 创建新导师（注册流程）
new_mentor = {
    "name": "测试导师王五", "gender": "男", "phone": "13800000000",
    "email": "wangwu@test.com", "city": "上海", "industry": "科技",
    "company": "测试公司", "position": "技术总监", "yearsOfExperience": 12,
    "skills": ["编程", "AI"], "bio": "热心公益，愿意帮助困境青少年",
    "targetAgeGroups": ["12-15"], "mentorshipDirections": ["career", "study"],
    "availability": {"mon": True, "wed": True}, "teachingPhilosophy": "因材施教", "capacity": 2
}
ok, st, created = check("创建导师(注册+AI初筛+画像)", "POST", "/api/mentors", new_mentor, expect_status=201, expect_fields=["id", "aiScreening", "portrait"])
new_mentor_id = created.get("id") if isinstance(created, dict) else None

if new_mentor_id:
    check("导师详情", "GET", f"/api/mentors/{new_mentor_id}", expect_fields=["name", "portrait"])
    check("审核通过导师", "POST", f"/api/mentors/{new_mentor_id}/approve", expect_fields=["status"])
    check("更新导师信息", "PUT", f"/api/mentors/{new_mentor_id}", {"city": "北京"}, expect_fields=["city"])
    check("导师评估历史", "GET", f"/api/mentors/{new_mentor_id}/evaluation")
    check("拒绝导师(已审核的再拒绝测试)", "POST", f"/api/mentors/{new_mentor_id}/reject", expect_fields=["status"])

# ---------- 4. 学生管理 ----------
print("\n[4] 学生管理 Students")
check("学生列表", "GET", "/api/students", expect_fields=["data", "total"])
new_student = {
    "name": "测试学生小李", "gender": "女", "age": 14, "grade": "初二",
    "city": "云南", "school": "某中学", "personalStatement": "我想看看外面的世界",
    "needsDescription": "需要学业指导和心理支持", "interestedIndustries": ["科技"],
    "mentorshipDirections": ["study", "psychology"], "availability": {"sat": True}
}
ok, st, created_s = check("创建学生", "POST", "/api/students", new_student, expect_status=201, expect_fields=["id"])
new_student_id = created_s.get("id") if isinstance(created_s, dict) else None
if new_student_id:
    check("学生详情", "GET", f"/api/students/{new_student_id}", expect_fields=["name"])
    check("更新学生", "PUT", f"/api/students/{new_student_id}", {"city": "贵州"}, expect_fields=["city"])
    check("删除学生", "DELETE", f"/api/students/{new_student_id}")

# ---------- 5. AI 匹配 ----------
print("\n[5] AI 匹配 Matching")
check("执行AI匹配(stable算法)", "POST", "/api/matching/run", {"algorithm": "stable"}, expect_fields=["assignments", "stats"])
ok, st, greedy_res = check("执行AI匹配(greedy算法)", "POST", "/api/matching/run", {"algorithm": "greedy"}, expect_fields=["assignments", "stats"])
# 获取匹配列表
ok, st, matches_list = check("匹配列表", "GET", "/api/matching/matches", expect_fields=["data", "total"])
match_id = None
if isinstance(matches_list, dict) and matches_list.get("data"):
    # 找一个 ai_recommended 状态的可确认
    for m in matches_list["data"]:
        if m.get("status") == "ai_recommended":
            match_id = m["id"]
            break
    if match_id is None and matches_list["data"]:
        match_id = matches_list["data"][0]["id"]
if match_id:
    check("确认匹配", "POST", f"/api/matching/matches/{match_id}/confirm", expect_fields=["status"])
    check("拒绝匹配(测试另一状态)", "POST", f"/api/matching/matches/{match_id}/reject", expect_fields=["status"])
# 推荐API (用学生id=1)
ok, st, rec = check("单学生Top-K推荐", "GET", "/api/matching/recommendations/1?topK=3", expect_fields=["recommendations"])

# ---------- 6. 活动管理 ----------
print("\n[6] 活动管理 Events")
check("活动列表", "GET", "/api/events", expect_fields=["data", "total"])
new_event = {
    "title": "测试职业分享会", "description": "为困境青少年分享职业经验", "eventType": "career",
    "location": "上海", "eventDate": "2026-08-15T14:00:00", "startTime": "14:00",
    "endTime": "16:00", "maxMentors": 5, "maxStudents": 20, "status": "published",
    "targetAudience": "困境青少年"
}
ok, st, created_e = check("创建活动(AI方案生成)", "POST", "/api/events", new_event, expect_status=201, expect_fields=["id", "aiPlan"])
new_event_id = created_e.get("id") if isinstance(created_e, dict) else None
if new_event_id:
    check("活动详情(含报名/反馈)", "GET", f"/api/events/{new_event_id}", expect_fields=["registrations", "feedbacks"])
    # 用已存在的导师报名（取一个approved导师）
    ok, st, mentors = call("GET", "/api/mentors?status=approved")
    mentor_for_reg = None
    if isinstance(mentors, dict) and mentors.get("data"):
        mentor_for_reg = mentors["data"][0]["id"]
    if mentor_for_reg:
        ok, st, reg = check("导师报名活动", "POST", f"/api/events/{new_event_id}/register", {"mentorId": mentor_for_reg}, expect_status=201, expect_fields=["id"])
        reg_id = reg.get("id") if isinstance(reg, dict) else None
        if reg_id:
            check("确认报名", "POST", f"/api/events/{new_event_id}/registrations/{reg_id}/confirm", expect_fields=["status"])
    # 提交反馈
    fb = {"content": "活动很有意义，老师讲得很好，收获很大！", "rating": 5, "fromType": "student", "fromName": "小明"}
    ok, st, feedback = check("提交活动反馈(情感分析)", "POST", f"/api/events/{new_event_id}/feedback", fb, expect_status=201, expect_fields=["id", "sentimentScore"])
    check("活动反馈列表", "GET", f"/api/events/{new_event_id}/feedbacks")
    check("更新活动", "PUT", f"/api/events/{new_event_id}", {"status": "completed"}, expect_fields=["status"])

# ---------- 7. 评估中心 ----------
print("\n[7] 评估中心 Evaluations")
check("评估列表", "GET", "/api/evaluations")
ok, st, eval_stats = check("评估统计", "GET", "/api/evaluations/stats", expect_fields=["total", "avgScore", "gradeDistribution"])
# 批量评估
ok, st, batch = check("批量评估所有导师", "POST", "/api/evaluations/run-batch", {"period": "2026Q3"}, expect_fields=["data", "total"])
# 单个导师评估 (取一个导师id)
ok, st, mentors = call("GET", "/api/mentors")
mid = None
if isinstance(mentors, dict) and mentors.get("data"):
    mid = mentors["data"][0]["id"]
if mid:
    check("单个导师评估", "POST", f"/api/evaluations/run/{mid}", {"period": "2026Q3"}, expect_status=201, expect_fields=["id"])

# ---------- 8. 通知 Agent ----------
print("\n[8] 通知 Agent Notifications")
check("通知模板列表", "GET", "/api/notifications/templates")
check("通知列表", "GET", "/api/notifications", expect_fields=["data", "total"])
# 手动发送通知
ok, st, mentors = call("GET", "/api/mentors")
rid = None
if isinstance(mentors, dict) and mentors.get("data"):
    rid = mentors["data"][0]["id"]
if rid:
    send_payload = {
        "templateType": "EVENT_INVITE", "recipientId": rid, "recipientType": "mentor",
        "context": {"eventTitle": "测试活动", "eventDate": "2026-08-15", "eventType": "career", "location": "上海"}
    }
    check("手动发送通知", "POST", "/api/notifications/send", send_payload, expect_status=201, expect_fields=["id"])

# ---------- 总结 ----------
print("\n" + "=" * 70)
print(f"测试结果: ✅ 通过 {passed} 项 | ❌ 失败 {failed} 项")
print("=" * 70)
for r in results:
    print(r)

if failed > 0:
    print(f"\n⚠️ 有 {failed} 项测试失败，请检查上方详情")
else:
    print("\n🎉 所有功能测试通过！")

import subprocess, json, sys

BASE = "KcugbOR78aIM8qsdD7acjSZrnYg"
TABLE = "tblirWAKSvnogaSY"

# 新冷门院校映射：姓名 -> (学校, 专业)
NEW = {
    '小雨': ('上海工艺美术职业学院', '数字媒体艺术设计'),
    '阿木': ('阿坝师范学院', '小学教育'),
    '志强': ('武汉工程职业技术学院', '机械制造与自动化'),
    '小芳': ('三江学院', '新闻学'),
    '小琪': ('北京城市学院', '金融学'),
    '陈乐': ('深圳职业技术学院', '法律事务'),
    '王浩': ('浙江树人学院', '工商管理'),
    '林晓': ('广州卫生职业技术学院', '临床医学'),
    '张悦': ('上海第二工业大学', '信息管理'),
    '黄蕾': ('成都文理学院', '应用心理学'),
}

def run(args):
    r = subprocess.run(["lark-cli", "base"] + args, shell=True, capture_output=True, encoding="utf-8")
    if r.returncode != 0 or not r.stdout.strip():
        print("ERR:", r.stderr[:300]); sys.exit(1)
    return json.loads(r.stdout)

def field_meta(table):
    d = run(["+field-list", "--base-token", BASE, "--table-id", table, "--as", "user", "--format", "json"])
    return {f["id"]: f["name"] for f in d["data"]["fields"]}

def fetch_records(table):
    m = field_meta(table)
    d = run(["+record-list", "--base-token", BASE, "--table-id", table, "--as", "user", "--format", "json"])
    fids = d["data"]["field_id_list"]
    rec_ids = d["data"]["record_id_list"]
    rows = d["data"]["data"]
    out = []
    for i, row in enumerate(rows):
        obj = {"record_id": rec_ids[i]}
        for j, fid in enumerate(fids):
            obj[m[fid]] = row[j]
        out.append(obj)
    return out

recs = fetch_records(TABLE)
print(f"飞书学生表共 {len(recs)} 条记录，开始更新学校+专业...")
updated = 0
for r in recs:
    name = r.get("姓名", "")
    # 姓名可能是数组或字符串，统一取
    if isinstance(name, list):
        name = name[0] if name else ""
    if name in NEW:
        school, major = NEW[name]
        payload = json.dumps({"学校": school, "所学专业": major})
        run(["+record-upsert", "--base-token", BASE, "--table-id", TABLE,
             "--record-id", r["record_id"], "--as", "user", "--json", payload])
        print(f"  ✓ {name}: {school} / {major}")
        updated += 1
    else:
        print(f"  - 跳过 {name}（不在更新名单）")

print(f"\n完成：共更新 {updated} 条记录到飞书云端学生表")

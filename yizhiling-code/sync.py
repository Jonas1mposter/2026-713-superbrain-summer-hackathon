#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从飞书多维表格（益志领导师信息库）同步导师表 + 学生表到本地 JSON 缓存，
供 Node 数据服务（data-server.js）提供 REST API 使用。"""
import subprocess, json, os, sys

BASE = "KcugbOR78aIM8qsdD7acjSZrnYg"
MENTOR_TBL = "tbldm5vVzOdN5RZ2"   # 导师信息登记表
STUDENT_TBL = "tblirWAKSvnogaSY"  # 学生信息表
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")


def run(args):
    cmd = ["lark-cli", "base"] + args + ["--as", "user", "--format", "json"]
    r = subprocess.run(cmd, shell=True, capture_output=True, encoding="utf-8")
    if r.returncode != 0 or not r.stdout.strip():
        print("ERR:", r.stderr[:500]); sys.exit(1)
    return json.loads(r.stdout)


def field_meta(table):
    d = run(["+field-list", "--base-token", BASE, "--table-id", table])
    return {f["id"]: {"name": f["name"], "multiple": f.get("multiple", False)}
            for f in d["data"]["fields"]}


def fetch_rows(table):
    m = field_meta(table)
    d = run(["+record-list", "--base-token", BASE, "--table-id", table])
    if d["data"].get("has_more"):
        print("WARN: has_more=true，存在分页，当前仅同步第一页")
    fids = d["data"]["field_id_list"]
    out = []
    for row in d["data"]["data"]:
        obj = {}
        for i, fid in enumerate(fids):
            mm = m[fid]
            v = row[i]
            if v is None:
                obj[mm["name"]] = None
            elif isinstance(v, list):
                obj[mm["name"]] = v if mm["multiple"] else (v[0] if v else None)
            else:
                obj[mm["name"]] = v
        out.append(obj)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    mentors = fetch_rows(MENTOR_TBL)
    students = fetch_rows(STUDENT_TBL)
    with open(os.path.join(OUT, "mentors.json"), "w", encoding="utf-8") as f:
        json.dump(mentors, f, ensure_ascii=False, indent=2)
    with open(os.path.join(OUT, "students.json"), "w", encoding="utf-8") as f:
        json.dump(students, f, ensure_ascii=False, indent=2)
    print("OK  mentors=%d  students=%d  -> %s" % (len(mentors), len(students), OUT))


if __name__ == "__main__":
    main()

-- =========================================================
-- 暖星互助 · 角色迁移：删除 admin，把全部管理权限交给 official
-- 用法：Supabase 后台 → SQL Editor → 粘贴本文件全部内容 → Run
-- 说明：本段可重复运行（drop policy if exists / create or replace），安全。
--       前置：已运行过 supabase-schema.sql（建表 + 原 is_admin 函数）。
-- =========================================================

-- 1) 新增 is_official() 函数：只认 official 角色（拥有原 admin 的全部权限）
create or replace function is_official() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'official');
$$;

-- 2) 把原本用 is_admin() 的「查询/删除」策略全部改为 is_official()
--    （works_select 之前依赖 is_admin()，必须先重建它，否则后面 DROP is_admin() 会失败）
drop policy if exists works_select on works;
create policy works_select on works for select
  using (status = 'approved' or auth.uid() = user_id or is_official());

drop policy if exists works_delete on works;
create policy works_delete on works for delete
  using (is_official());

drop policy if exists praises_delete on praises;
create policy praises_delete on praises for delete
  using (is_official());

-- 3) 把你（及所有历史）admin 账号转为 official，保留全部管理权限
--    ⚠️ 必须执行：否则前端改完后管理后台会因账号仍是 admin 而进不去
update profiles set role = 'official' where role = 'admin';

-- 4)（可选）清理：删掉不再使用的 is_admin() 函数，避免遗留
--    此时没有任何策略再依赖它，可以安全删除
drop function if exists is_admin();

-- =========================================================
-- 暖星互助 · AI 小课堂（儿童模式）
-- 关卡进度记录 + 完成关卡领取金币
-- 说明：本文件是 DDL/函数，需用「项目所有者」身份在
--       Supabase 后台 SQL Editor 运行（anon key 无建表权限）。
--       幂等：可重复运行，不报错、不重复插数据。
-- =========================================================

-- 1) 关卡进度表：记录每位用户完成了哪些关卡、提交了什么内容
create table if not exists public.ai_class_progress (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  level      text not null check (level in ('basic','intro','advanced')),
  content    text,
  coins      integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, level)
);

-- 2) 行级安全：只能看/写自己的进度
alter table public.ai_class_progress enable row level security;

drop policy if exists ai_class_progress_select on public.ai_class_progress;
create policy ai_class_progress_select on public.ai_class_progress
  for select using (auth.uid() = user_id);

drop policy if exists ai_class_progress_insert on public.ai_class_progress
  for insert with check (auth.uid() = user_id);

-- 3) 完成关卡并领取金币（SECURITY DEFINER 以库主身份执行，绕开 RLS）
--    - 幂等：同一关卡重复点击只领一次
--    - 原子：写入进度 + 给 profiles.coins 加币，一起成功
create or replace function public.complete_ai_class(
  p_level   text,
  p_content text,
  p_coins   integer
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_exists boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select exists(
    select 1 from public.ai_class_progress
    where user_id = v_uid and level = p_level
  ) into v_exists;

  if v_exists then
    return json_build_object('ok', true, 'already', true, 'coins', 0);
  end if;

  insert into public.ai_class_progress (user_id, level, content, coins)
  values (v_uid, p_level, coalesce(p_content, ''), p_coins);

  update public.profiles set coins = coins + p_coins where id = v_uid;

  return json_build_object('ok', true, 'already', false, 'coins', p_coins);
end;
$$;

grant execute on function public.complete_ai_class(text, text, integer)
  to anon, authenticated;

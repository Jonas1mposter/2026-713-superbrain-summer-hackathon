-- =========================================================
-- 暖星互助 · Supabase 数据库结构
-- ---------------------------------------------------------
-- 用法：Supabase 后台 → SQL Editor → 粘贴本文件全部内容 → Run
-- 执行顺序：扩展 → 表 → 函数/触发器 → 行级权限(RLS) → 授权 → 演示数据
-- 说明：账号走 Supabase Auth（无需自建服务器），数据跨设备自动同步。
-- =========================================================

-- 1) 扩展（crypt/gen_salt 用于演示账号密码；Supabase 默认已可用）
create extension if not exists pgcrypto;

-- 2) 表结构
create table if not exists profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  username   text unique not null,
  nick       text not null default '',
  role       text not null default 'parent',   -- parent | official
  coins      integer not null default 120,
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

create table if not exists posts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  nick       text not null default '',
  title      text not null,
  content    text not null,
  category   text not null default '提问',
  status     text not null default 'pending',   -- pending | approved | rejected
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

create table if not exists comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references posts(id) on delete cascade,
  nick       text not null default '',
  text       text not null,
  status     text not null default 'approved',
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

create table if not exists works (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  name       text not null,
  type       text not null default 'art',         -- game | art | story
  intro      text not null default '',
  cover      text not null default '',
  html       text not null default '',
  status     text not null default 'approved',
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

create table if not exists praises (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  nick       text not null default '',
  content    text not null,
  status     text not null default 'pending',      -- pending | approved | rejected
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

create index if not exists idx_posts_status on posts(status);
create index if not exists idx_posts_created on posts(created_at desc);
create index if not exists idx_works_status on works(status);
create index if not exists idx_comments_post on comments(post_id);
create index if not exists idx_praises_status on praises(status);
create index if not exists idx_praises_created on praises(created_at desc);

-- 3) 辅助函数（security definer：绕过 RLS 读取角色，避免策略递归）
create or replace function is_moderator() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'official');
$$;

create or replace function is_official() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'official');
$$;

-- 新用户注册时，自动建 profiles 行（从 Auth 的 user_metadata 取用户名/昵称/角色）
create or replace function handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username, nick, role, coins, created_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'nick', new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    'parent',
    120,
    extract(epoch from now())::bigint * 1000
  )
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- 发帖自动进入审核（命中禁用词直接 rejected，否则 pending 等审核员通过）
create or replace function moderate_post() returns trigger
  language plpgsql set search_path = public as $$
begin
  if new.title ~* '政治|暴力|色情|诈骗|赌博|毒品|自杀|枪支'
     or new.content ~* '政治|暴力|色情|诈骗|赌博|毒品|自杀|枪支' then
    new.status := 'rejected';
  else
    new.status := 'pending';
  end if;
  return new;
end; $$;
drop trigger if exists on_post_insert on posts;
create trigger on_post_insert
  before insert on posts
  for each row execute function moderate_post();

-- 发布作品奖励 10 金币
create or replace function award_work_coins() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  update profiles set coins = coins + 10 where id = new.user_id;
  return new;
end; $$;
drop trigger if exists on_work_inserted on works;
create trigger on_work_inserted
  after insert on works
  for each row execute function award_work_coins();

-- 发表夸夸自动进入审核（命中禁用词直接 rejected，否则 pending 等审核员通过）
create or replace function moderate_praise() returns trigger
  language plpgsql set search_path = public as $$
begin
  if new.content ~* '政治|暴力|色情|诈骗|赌博|毒品|自杀|枪支'
     then new.status := 'rejected';
  else
    new.status := 'pending';
  end if;
  return new;
end; $$;
drop trigger if exists on_praise_insert on praises;
create trigger on_praise_insert
  before insert on praises
  for each row execute function moderate_praise();

-- 4) 行级权限（RLS）
alter table profiles enable row level security;
alter table posts    enable row level security;
alter table comments enable row level security;
alter table works    enable row level security;
alter table praises  enable row level security;

-- profiles：任何人可看；仅本人可改、可建（自建资料行，供前端自修复）
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select using (true);
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update using (auth.uid() = id);
drop policy if exists profiles_insert on profiles;
create policy profiles_insert on profiles for insert with check (auth.uid() = id);

-- posts：公开可见已审核；作者/审核员可见全部；登录用户可发；审核员可改状态
drop policy if exists posts_select on posts;
create policy posts_select on posts for select
  using (status = 'approved' or auth.uid() = user_id or is_moderator());
drop policy if exists posts_insert on posts;
create policy posts_insert on posts for insert
  with check (auth.uid() = user_id);
drop policy if exists posts_update on posts;
create policy posts_update on posts for update
  using (is_moderator()) with check (is_moderator());

-- comments：公开可见已审核；登录用户可发
drop policy if exists comments_select on comments;
create policy comments_select on comments for select
  using (status = 'approved' or is_moderator());
drop policy if exists comments_insert on comments;
create policy comments_insert on comments for insert
  with check (auth.uid() is not null);

-- works：公开可见已审核；作者/官方可见全部；登录用户可发；仅官方可删
drop policy if exists works_select on works;
create policy works_select on works for select
  using (status = 'approved' or auth.uid() = user_id or is_official());
drop policy if exists works_insert on works;
create policy works_insert on works for insert
  with check (auth.uid() = user_id);
drop policy if exists works_delete on works;
create policy works_delete on works for delete
  using (is_official());

-- praises：公开可见已审核；作者/审核员可见全部；登录用户可发；审核员可改状态；仅官方可删
drop policy if exists praises_select on praises;
create policy praises_select on praises for select
  using (status = 'approved' or auth.uid() = user_id or is_moderator());
drop policy if exists praises_insert on praises;
create policy praises_insert on praises for insert
  with check (auth.uid() = user_id);
drop policy if exists praises_update on praises;
create policy praises_update on praises for update
  using (is_moderator()) with check (is_moderator());
drop policy if exists praises_delete on praises;
create policy praises_delete on praises for delete
  using (is_official());

-- 5) 授权（让 anon / authenticated 经由 API 能读能写）
grant usage on schema public to anon, authenticated;
grant select, insert, update on profiles to authenticated;
grant select on profiles to anon;
grant select, insert, update on posts to authenticated;
grant select on posts to anon;
grant select, insert on comments to authenticated;
grant select on comments to anon;
grant select, insert on works to authenticated;
grant select, delete on works to authenticated;
grant select on works to anon;
grant select, insert, update, delete on praises to authenticated;
grant select on praises to anon;

-- =========================================================
-- 以下内容（演示账号 / 示例帖）已拆到 supabase-demo.sql，
-- 请单独运行：先跑本文件建好表与权限，再跑 supabase-demo.sql 建演示账号。
-- 即便演示账号那段执行报错，本文件已让网站核心功能可用。
-- =========================================================

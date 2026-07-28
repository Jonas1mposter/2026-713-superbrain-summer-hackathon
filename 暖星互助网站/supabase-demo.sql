-- =========================================================
-- 暖星互助 · 演示账号 + 示例帖（运行 supabase-schema.sql 之后再跑本文件）
-- ---------------------------------------------------------
-- 用法：Supabase 后台 → SQL Editor → 粘贴本文件全部内容 → Run
-- 说明：直接在 Auth 里建 2 个演示账号（parent / 官方），
--       并补 identity 与 profiles 角色、再加一条欢迎帖。
--       本段可重复运行（已用 WHERE NOT EXISTS 去重，不用 ON CONFLICT，
--       避免新版 Supabase 报 42P10）。
-- 备选：若本文件整体报错，请改用后台 Authentication → Add user 手动建
--       两个账号（邮箱见下），再在 SQL Editor 跑“修正角色”那段即可。
-- =========================================================

-- 确保密码加密所需的扩展可用
create extension if not exists pgcrypto;

-- 1) 建演示账号（密码已加密；同名邮箱已存在则跳过）
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, confirmation_token, email_change,
  last_sign_in_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, is_sso_user, deleted_at
)
select
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(), 'authenticated', 'authenticated',
  email, crypt(pw, gen_salt('bf')), now(), now(), now(), '', '', null,
  '{"provider":"email","providers":["email"]}'::jsonb,
  ('{"username":' || to_json(u) || ',"nick":' || to_json(n) || ',"role":' || to_json(rl) || '}')::jsonb,
  false, false, null
from (values
  ('parent@nuansing.local',  '123456', '家长演示', '家长', 'parent'),
  ('official@nuansing.local','909625', '官方',   '官方',   'official')
) as t(email, pw, n, u, rl)
where not exists (select 1 from auth.users au where au.email = t.email);

-- 2) 补 identity（邮箱登录所需；每个用户 email identity 唯一）
insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id,
       jsonb_build_object('sub', u.id::text, 'email', u.email),
       'email', now(), now(), now()
from auth.users u
where u.email in ('parent@nuansing.local','official@nuansing.local')
  and not exists (
    select 1 from auth.identities ai
    where ai.user_id = u.id and ai.provider = 'email'
  );

-- 3) 修正 profiles 的角色/昵称/用户名（与 auth 元数据对齐；触发器可能未完全写入）
update profiles p set username = v.u, nick = v.n, role = v.rl
from auth.users u,
     (values
       ('parent@nuansing.local',  '家长演示', '家长', 'parent'),
       ('official@nuansing.local','官方',    '官方',  'official')
     ) as v(email, u, n, rl)
where p.id = u.id and u.email = v.email;

-- 4) 示例帖（让社区不空）
insert into posts (user_id, nick, title, content, category, status, created_at)
select id, '官方', '欢迎来到暖星互助 👋',
       '这里是家长与特教老师互相支持的角落。发帖会先进入审核，通过后公开展示；作品发布即上广场并奖励 10 金币。',
       '公告', 'approved', extract(epoch from now())::bigint * 1000
from profiles where username = 'official'
and not exists (select 1 from posts);

-- 5) 示例夸夸（让夸夸墙一开始就有内容；status 直接 approved）
insert into praises (user_id, nick, content, status, created_at)
select id, '暖星小伙伴', v.content, 'approved', extract(epoch from now())::bigint * 1000 - v.off * 60000
from profiles p, (values
  (1, '你每一次努力开口说话，都像小星星亮了一下，我们为你骄傲 ✨'),
  (2, '世界有时太吵，但你用自己的方式感受它，这很珍贵 🌿'),
  (3, '慢慢的也没关系，你的节奏我们愿意陪着走 🐢'),
  (4, '你画的那一笔、搭的那一块，都是独一无二的礼物 🎨'),
  (5, '不需要和别人一样，你本来就很可爱 💛'),
  (6, '今天你愿意看我一眼，我就收到了整个宇宙的好消息 🌟')
) as v(off, content)
where p.username = 'official'
and not exists (select 1 from praises);

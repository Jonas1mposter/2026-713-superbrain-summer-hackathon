-- =========================================================
-- 暖星互助 · 帽子随头发上移（约 +20px 抬高）
-- ---------------------------------------------------------
-- 用法：Supabase 后台 → SQL Editor → 粘贴全部 → Run
-- 说明：直接用 UPDATE 会被 RLS（行级安全）拦截，
--       所以改用 security definer 函数以库主身份执行，绕开 RLS。
-- =========================================================

create or replace function update_hats_up()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 小红帽
  update character_items
  set svg = '<path d="M104 64 Q150 10 196 64 Q150 44 104 64 Z" fill="#E3B7A0"/><rect x="100" y="60" width="100" height="14" rx="7" fill="#D49B82"/>'
  where id = 'd1c00000-0000-4000-8000-000000000101';

  -- 草帽
  update character_items
  set svg = '<ellipse cx="150" cy="52" rx="80" ry="20" fill="#E8D9A8"/><path d="M120 52 Q150 16 180 52 Z" fill="#DCC890"/>'
  where id = 'd1c00000-0000-4000-8000-000000000102';

  -- 猫耳发箍
  update character_items
  set svg = '<path d="M112 40 L104 10 L132 32 Z" fill="#B98CA0"/><path d="M188 40 L196 10 L168 32 Z" fill="#B98CA0"/><path d="M116 34 L112 20 L126 32 Z" fill="#F2C9DE"/><path d="M184 34 L188 20 L174 32 Z" fill="#F2C9DE"/>'
  where id = 'd1c00000-0000-4000-8000-000000000103';
end; $$;

select update_hats_up();
drop function if exists update_hats_up();

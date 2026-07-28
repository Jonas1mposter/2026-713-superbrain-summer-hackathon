-- =========================================================
-- 暖星互助 · 官方金币无限：更新 buy_character_item 函数
-- 用法：Supabase 后台 → SQL Editor → 粘贴本文件全部内容 → Run
-- 作用：official 角色购买服装时跳过金币校验与扣费（前端显示 ∞），
--       其余角色逻辑不变。本段可重复运行。
-- =========================================================

create or replace function buy_character_item(item uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_price int;
  v_coins int;
  v_role  text;
begin
  select price into v_price from character_items where id = item;
  if not found then raise exception '服装不存在'; end if;

  select role, coins into v_role, v_coins from profiles where id = auth.uid();
  if not found then raise exception '请先登录'; end if;

  -- 官方角色金币无限：跳过金币校验与扣费，直接发放服装
  if v_role = 'official' then
    insert into user_items (user_id, item_id)
    values (auth.uid(), item)
    on conflict (user_id, item_id) do nothing;
    return true;
  end if;

  if v_coins < v_price then raise exception '金币不足'; end if;

  update profiles set coins = coins - v_price where id = auth.uid();

  insert into user_items (user_id, item_id)
  values (auth.uid(), item)
  on conflict (user_id, item_id) do nothing;

  return true;
end; $$;

-- =========================================================
-- 暖星互助 · 虚拟人物 & 服装商店
-- ---------------------------------------------------------
-- 用法：在已运行 supabase-schema.sql 之后，
--       Supabase 后台 → SQL Editor → 粘贴本文件全部内容 → Run
-- 说明：
--   character_items : 服装目录（公开可见），svg 字段是叠在角色上的 SVG 片段
--   user_items      : 用户购买的服装（仅本人可见/可改）
--   profiles.equipped : jsonb，记录每个部位当前穿的服装 id，如 {"hat":"xxx","top":"yyy"}
--   buy_character_item : 原子函数，校验金币并扣费、发放服装（security definer 绕过 RLS）
--                       official 角色金币无限：跳过校验与扣费，直接发放服装
-- 幂等：重复运行不会报错或重复插数据。
-- =========================================================

-- 1) profiles 增加 equipped 字段（记录已穿上的服装）
alter table profiles add column if not exists equipped jsonb not null default '{}'::jsonb;

-- 2) 服装目录表
create table if not exists character_items (
  id      uuid primary key default gen_random_uuid(),
  category text not null,             -- hat | top | bottom | shoes | acc
  name    text not null,
  price   integer not null default 0, -- 金币价格
  svg     text not null default '',   -- 叠在虚拟人物上的 SVG 片段
  sort    integer not null default 0,
  created_at bigint not null default (extract(epoch from now())::bigint * 1000)
);

-- 3) 用户购买的服装（含唯一约束，便于幂等发放）
create table if not exists user_items (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null references profiles(id) on delete cascade,
  item_id  uuid not null references character_items(id) on delete cascade,
  created_at bigint not null default (extract(epoch from now())::bigint * 1000),
  unique (user_id, item_id)
);

create index if not exists idx_items_category on character_items(category);
create index if not exists idx_useritems_user on user_items(user_id);

-- 4) 原子购买函数：校验金币 → 扣费 → 发放服装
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

-- 5) 行级权限（RLS）
alter table character_items enable row level security;
alter table user_items      enable row level security;

-- 服装目录：所有人可见
drop policy if exists items_select on character_items;
create policy items_select on character_items for select using (true);

-- 我的服装：仅本人可读写
drop policy if exists useritems_select on user_items;
create policy useritems_select on user_items for select using (auth.uid() = user_id);
drop policy if exists useritems_insert on user_items;
create policy useritems_insert on user_items for insert with check (auth.uid() = user_id);
drop policy if exists useritems_delete on user_items;
create policy user_items_delete on user_items for delete using (auth.uid() = user_id);

-- 6) 授权
grant usage on schema public to anon, authenticated;
grant select on character_items to anon, authenticated;
grant select, insert, update, delete on user_items to authenticated;
grant execute on function buy_character_item(uuid) to authenticated;

-- 7) 种子数据：15 件示例服装（3 件/部位），重复运行安全
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000101','hat','小红帽',30,'<path d="M104 64 Q150 10 196 64 Q150 44 104 64 Z" fill="#E3B7A0"/><rect x="100" y="60" width="100" height="14" rx="7" fill="#D49B82"/>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000101');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000102','hat','草帽',40,'<ellipse cx="150" cy="52" rx="80" ry="20" fill="#E8D9A8"/><path d="M120 52 Q150 16 180 52 Z" fill="#DCC890"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000102');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000103','hat','猫耳发箍',50,'<path d="M112 40 L104 10 L132 32 Z" fill="#B98CA0"/><path d="M188 40 L196 10 L168 32 Z" fill="#B98CA0"/><path d="M116 34 L112 20 L126 32 Z" fill="#F2C9DE"/><path d="M184 34 L188 20 L174 32 Z" fill="#F2C9DE"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000103');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000104','top','星空背带裙',50,'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#9DB4C0"/><rect x="128" y="150" width="10" height="42" rx="5" fill="#7E9AA8"/><rect x="162" y="150" width="10" height="42" rx="5" fill="#7E9AA8"/>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000104');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000105','top','小熊卫衣',60,'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#C9A27E"/><circle cx="112" cy="150" r="16" fill="#C9A27E"/><circle cx="188" cy="150" r="16" fill="#C9A27E"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000105');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000106','top','彩虹毛衣',70,'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#E7C6C0"/><path d="M104 172 Q150 164 196 172" stroke="#9DB4C0" stroke-width="8" fill="none"/><path d="M100 200 Q150 192 200 200" stroke="#E3B7A0" stroke-width="8" fill="none"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000106');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000107','bottom','牛仔裤',40,'<rect x="116" y="262" width="30" height="100" rx="12" fill="#7E9AA8"/><rect x="154" y="262" width="30" height="100" rx="12" fill="#7E9AA8"/>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000107');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000108','bottom','背带短裤',35,'<rect x="116" y="262" width="68" height="46" rx="12" fill="#8DA47E"/><rect x="132" y="250" width="8" height="20" fill="#6F8463"/><rect x="160" y="250" width="8" height="20" fill="#6F8463"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000108');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000109','bottom','草莓半裙',45,'<path d="M116 262 L184 262 L196 352 Q150 366 104 352 Z" fill="#E3B7A0"/><circle cx="140" cy="300" r="5" fill="#C98A7A"/><circle cx="166" cy="316" r="5" fill="#C98A7A"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000109');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000110','shoes','小黄鞋',25,'<ellipse cx="131" cy="372" rx="24" ry="13" fill="#E8C879"/><ellipse cx="169" cy="372" rx="24" ry="13" fill="#E8C879"/>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000110');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000111','shoes','红雨靴',40,'<rect x="110" y="350" width="42" height="32" rx="12" fill="#E3B7A0"/><rect x="148" y="350" width="42" height="32" rx="12" fill="#E3B7A0"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000111');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000112','shoes','小白鞋',50,'<ellipse cx="131" cy="372" rx="24" ry="13" fill="#FDFAF6" stroke="#D8CDBE" stroke-width="3"/><ellipse cx="169" cy="372" rx="24" ry="13" fill="#FDFAF6" stroke="#D8CDBE" stroke-width="3"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000112');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000113','acc','圆框眼镜',30,'<g stroke="#4A4541" stroke-width="3.5" fill="none"><circle cx="132" cy="90" r="15"/><circle cx="168" cy="90" r="15"/><line x1="147" y1="90" x2="153" y2="90"/></g>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000113');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000114','acc','蝴蝶结',35,'<path d="M150 52 L120 40 L120 64 Z" fill="#E3B7A0"/><path d="M150 52 L180 40 L180 64 Z" fill="#E3B7A0"/><circle cx="150" cy="52" r="7" fill="#D49B82"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000114');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000115','acc','小围巾',45,'<path d="M120 150 Q150 168 180 150 L184 168 Q150 188 116 168 Z" fill="#9DB4C0"/><rect x="138" y="166" width="14" height="34" rx="7" fill="#7E9AA8"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000115');

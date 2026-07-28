-- =========================================================
-- 暖星互助 · 服装商店扩展包（18 件新服装）
-- ---------------------------------------------------------
-- 用法：在已运行 supabase-character.sql 之后，
--       Supabase 后台 → SQL Editor → 粘贴本文件 → Run
-- 新增内容：
--   1. 新分类 bg（背景）3 件
--   2. hat 帽子 +3 件（共 6 件）
--   3. top 上衣 +3 件（共 6 件）
--   4. bottom 下装 +3 件（共 6 件）
--   5. shoes 鞋子 +3 件（共 6 件）
--   6. acc 配饰 +3 件（共 6 件）
-- 幂等：重复运行安全
-- =========================================================

-- ========== 新分类：bg 背景风景 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000201','bg','星空之夜',60,
'<rect x="0" y="0" width="300" height="420" rx="16" fill="#1a1a3e"/><circle cx="40" cy="50" r="2" fill="#fff"/><circle cx="80" cy="30" r="1.5" fill="#fff"/><circle cx="130" cy="20" r="2" fill="#fff"/><circle cx="200" cy="40" r="1.5" fill="#fff"/><circle cx="260" cy="30" r="2" fill="#fff"/><circle cx="60" cy="80" r="1.5" fill="#fff"/><circle cx="240" cy="70" r="2" fill="#fff"/><circle cx="180" cy="15" r="1" fill="#fff"/><path d="M220 35 Q230 20 245 30 Q255 20 265 35 Q265 45 242 48 Q220 45 220 35 Z" fill="#F7E9B0" opacity="0.8"/>',1
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000201');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000202','bg','花园午后',55,
'<rect x="0" y="0" width="300" height="420" rx="16" fill="#E8F0DE"/><circle cx="30" cy="370" r="18" fill="#FFB6C1"/><circle cx="30" cy="370" r="8" fill="#FFD700"/><circle cx="270" cy="360" r="16" fill="#C9B4E8"/><circle cx="270" cy="360" r="7" fill="#FFD700"/><circle cx="260" cy="380" r="14" fill="#FFB6C1"/><path d="M0 390 Q150 380 300 390 L300 420 L0 420 Z" fill="#8DA47E"/>',2
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000202');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000203','bg','海边日落',65,
'<rect x="0" y="0" width="300" height="420" rx="16" fill="#FFE4B5"/><rect x="0" y="0" width="300" height="220" rx="16" fill="#87CEEB"/><circle cx="150" cy="120" r="30" fill="#FFD700" opacity="0.9"/><path d="M0 220 Q150 210 300 220 L300 420 L0 420 Z" fill="#4A90A4" opacity="0.6"/><path d="M50 230 Q60 220 70 230 Q80 220 90 230" stroke="#fff" stroke-width="2" fill="none"/><path d="M200 240 Q210 230 220 240 Q230 230 240 240" stroke="#fff" stroke-width="2" fill="none"/>',3
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000203');

-- ========== hat 帽子 +3 件 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000104','hat','生日帽',35,
'<path d="M150 6 L124 56 L176 56 Z" fill="#FFB6C1"/><circle cx="150" cy="6" r="8" fill="#FFD700"/><circle cx="135" cy="30" r="4" fill="#6B9EFF"/><circle cx="165" cy="40" r="4" fill="#FF6B9D"/><circle cx="140" cy="48" r="3" fill="#9DB4C0"/>',4
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000104');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000105','hat','兔耳发箍',45,
'<rect x="102" y="48" width="96" height="8" rx="4" fill="#D49B82"/><ellipse cx="120" cy="28" rx="11" ry="20" fill="#F2C9DE"/><ellipse cx="180" cy="28" rx="11" ry="20" fill="#F2C9DE"/><ellipse cx="120" cy="32" rx="5" ry="12" fill="#E3B7A0"/><ellipse cx="180" cy="32" rx="5" ry="12" fill="#E3B7A0"/>',5
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000105');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000106','hat','星星发箍',40,
'<rect x="102" y="48" width="96" height="8" rx="4" fill="#4A4541"/><path d="M118 38 L121 30 L124 38 L132 38 L126 44 L129 52 L121 47 L113 52 L116 44 L110 38 Z" fill="#FFD700"/><path d="M182 38 L185 30 L188 38 L196 38 L190 44 L193 52 L185 47 L177 52 L180 44 L174 38 Z" fill="#FFD700"/>',6
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000106');

-- ========== top 上衣 +3 件 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000107','top','海军领衫',55,
'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#FFFFFF"/><path d="M100 158 Q150 172 200 158 L192 196 Q150 206 108 196 Z" fill="#4A6FA5"/><rect x="144" y="158" width="12" height="50" fill="#4A6FA5"/><path d="M140 210 L150 224 L160 210" stroke="#4A6FA5" stroke-width="3" fill="none"/>',4
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000107');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000108','top','红色小披风',65,
'<path d="M104 158 Q150 148 196 158 L210 282 Q150 272 90 282 Z" fill="#C9444B" opacity="0.93"/><circle cx="150" cy="156" r="7" fill="#FFD700"/><path d="M110 158 L96 280" stroke="#A03036" stroke-width="2"/><path d="M190 158 L204 280" stroke="#A03036" stroke-width="2"/>',5
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000108');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000109','top','公主蓬蓬裙',75,
'<path d="M104 158 Q150 148 196 158 L196 200 L224 284 Q150 294 76 284 L104 200 Z" fill="#F8D4E8"/><circle cx="150" cy="170" r="5" fill="#FFB6D9"/><path d="M104 200 Q150 206 196 200" stroke="#E3B7A0" stroke-width="2" fill="none"/><path d="M80 280 Q150 288 220 280" stroke="#FFB6D9" stroke-width="3" fill="none"/>',6
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000109');

-- ========== bottom 下装 +3 件 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000110','bottom','运动短裤',30,
'<rect x="112" y="262" width="76" height="42" rx="8" fill="#4A6FA5"/><rect x="116" y="300" width="28" height="22" fill="#4A6FA5"/><rect x="156" y="300" width="28" height="22" fill="#4A6FA5"/><rect x="112" y="262" width="76" height="6" fill="#FFFFFF"/><path d="M146 262 L154 262 L154 304 L146 304 Z" fill="#374F7A"/>',4
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000110');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000111','bottom','蓬蓬纱裙',50,
'<path d="M106 262 L194 262 L218 348 Q150 362 82 348 Z" fill="#F8D4E8" opacity="0.82"/><path d="M106 262 L98 310" stroke="#E3B7A0" stroke-width="1.5"/><path d="M194 262 L202 310" stroke="#E3B7A0" stroke-width="1.5"/><path d="M150 262 L150 318" stroke="#E3B7A0" stroke-width="1.5"/><path d="M128 262 L118 314" stroke="#E3B7A0" stroke-width="1.5"/><path d="M172 262 L182 314" stroke="#E3B7A0" stroke-width="1.5"/>',5
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000111');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000112','bottom','绿色长裙',45,
'<path d="M112 262 L188 262 L210 404 Q150 414 90 404 Z" fill="#8DA47E"/><path d="M112 262 L188 262 L188 282 L112 282 Z" fill="#6F8463"/><circle cx="150" cy="320" r="4" fill="#E7EEDF"/><circle cx="140" cy="350" r="3" fill="#E7EEDF"/><circle cx="165" cy="370" r="4" fill="#E7EEDF"/>',6
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000112');

-- ========== shoes 鞋子 +3 件 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000113','shoes','滑板鞋',35,
'<ellipse cx="131" cy="374" rx="27" ry="13" fill="#2E2A26"/><ellipse cx="169" cy="374" rx="27" ry="13" fill="#2E2A26"/><rect x="107" y="364" width="48" height="5" fill="#FFD700"/><rect x="145" y="364" width="48" height="5" fill="#FFD700"/><path d="M110 370 L128 370" stroke="#fff" stroke-width="1.5"/><path d="M148 370 L166 370" stroke="#fff" stroke-width="1.5"/>',4
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000113');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000114','shoes','芭蕾舞鞋',30,
'<ellipse cx="131" cy="378" rx="22" ry="8" fill="#F8D4E8"/><ellipse cx="169" cy="378" rx="22" ry="8" fill="#F8D4E8"/><path d="M120 370 Q131 360 142 370" stroke="#E3B7A0" stroke-width="2" fill="none"/><path d="M158 370 Q169 360 180 370" stroke="#E3B7A0" stroke-width="2" fill="none"/><circle cx="131" cy="366" r="3" fill="#FFB6D9"/><circle cx="169" cy="366" r="3" fill="#FFB6D9"/>',5
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000114');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000115','shoes','毛绒拖鞋',25,
'<ellipse cx="131" cy="376" rx="27" ry="15" fill="#E8D9A8"/><ellipse cx="169" cy="376" rx="27" ry="15" fill="#E8D9A8"/><ellipse cx="131" cy="366" rx="23" ry="8" fill="#F7E9B0"/><ellipse cx="169" cy="366" rx="23" ry="8" fill="#F7E9B0"/><circle cx="125" cy="362" r="2" fill="#DCC890"/><circle cx="137" cy="362" r="2" fill="#DCC890"/><circle cx="163" cy="362" r="2" fill="#DCC890"/><circle cx="175" cy="362" r="2" fill="#DCC890"/>',6
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000115');

-- ========== acc 配饰 +3 件 ==========
insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000116','acc','头戴耳机',40,
'<path d="M96 92 Q96 38 150 38 Q204 38 204 92" stroke="#4A4541" stroke-width="6" fill="none"/><rect x="86" y="82" width="20" height="30" rx="10" fill="#4A4541"/><rect x="194" y="82" width="20" height="30" rx="10" fill="#4A4541"/><rect x="88" y="86" width="16" height="22" rx="8" fill="#6F8463"/><rect x="196" y="86" width="16" height="22" rx="8" fill="#6F8463"/>',4
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000116');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000117','acc','红色领结',35,
'<path d="M150 148 L118 136 L118 160 Z" fill="#C9444B"/><path d="M150 148 L182 136 L182 160 Z" fill="#C9444B"/><rect x="145" y="140" width="10" height="16" rx="2" fill="#A03036"/>',5
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000117');

insert into character_items (id, category, name, price, svg, sort)
select 'd1c00000-0000-4000-8000-000000000118','acc','超级英雄面具',50,
'<path d="M104 76 Q150 66 196 76 L190 108 Q150 118 110 108 Z" fill="#4A4541" opacity="0.35" stroke="#4A4541" stroke-width="2"/><ellipse cx="132" cy="90" rx="14" ry="10" fill="none" stroke="#4A4541" stroke-width="2.5"/><ellipse cx="168" cy="90" rx="14" ry="10" fill="none" stroke="#4A4541" stroke-width="2.5"/><path d="M104 76 L96 60" stroke="#4A4541" stroke-width="2"/><path d="M196 76 L204 60" stroke="#4A4541" stroke-width="2"/>',6
where not exists (select 1 from character_items where id='d1c00000-0000-4000-8000-000000000118');

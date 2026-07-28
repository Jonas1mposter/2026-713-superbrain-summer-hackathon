-- =====================================================
-- 作品迭代功能：给 works 表增加 iterates_id 列
-- 在 Supabase 后台 SQL Editor 运行
-- =====================================================

-- 1. 增加 iterates_id 列（指向被迭代的原作品，NULL 表示普通新作品）
ALTER TABLE works ADD COLUMN IF NOT EXISTS iterates_id UUID REFERENCES works(id) ON DELETE SET NULL;

-- 2. 允许用户插入 status='pending' 的作品（迭代提交）
--    原有 INSERT 策略通常只允许 user_id = auth.uid()，这里确保 pending 也能插入
--    如果已有 works_insert 策略，以下会替换它
DROP POLICY IF EXISTS works_insert ON works;
CREATE POLICY works_insert ON works
  FOR INSERT WITH CHECK (user_id = auth.uid());

-- 3. 允许用户 SELECT 自己的所有作品（包括 pending 迭代）
--    公开列表只看 approved（listWorks 已在查询时加 .eq('status','approved')）
DROP POLICY IF EXISTS works_select ON works;
CREATE POLICY works_select ON works
  FOR SELECT USING (status = 'approved' OR user_id = auth.uid());

-- 4. 允许 official 角色更新作品状态（审核通过/驳回）
--    以及更新原作品内容（迭代通过时）
DROP POLICY IF EXISTS works_update ON works;
CREATE POLICY works_update ON works
  FOR UPDATE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'official')
  );

-- 5. 允许 official 角色删除作品（迭代通过后删除迭代记录 / 管理删除）
DROP POLICY IF EXISTS works_delete ON works;
CREATE POLICY works_delete ON works
  FOR DELETE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'official')
  );

-- 完成。现在：
-- - 普通用户可发布 status=approved 的新作品（不变）
-- - 作者可提交 status=pending 的迭代作品（iterates_id 指向原作品）
-- - 官方审核员可在管理后台看到 pending 作品，通过/驳回
-- - 通过迭代：approveWork() 用新内容更新原作品并删除迭代记录
-- - 驳回迭代：rejectWork() 将迭代记录 status 改为 rejected

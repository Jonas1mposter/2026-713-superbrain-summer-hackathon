<template>
  <div class="page">
    <!-- 加载中 -->
    <div v-if="loading" class="skeleton-list">
      <div v-for="i in 4" :key="i" class="skeleton-cell">
        <div class="skel-avatar"></div>
        <div class="skel-lines">
          <div class="skel-line w-50"></div>
          <div class="skel-line w-30"></div>
        </div>
      </div>
    </div>

    <!-- 错误态 -->
    <div v-else-if="errorMsg" class="error-state">
      <van-empty :description="errorMsg">
        <template #image>
          <div style="font-size: 64px;">😵</div>
        </template>
        <van-button round type="primary" size="small" @click="load">重新加载</van-button>
      </van-empty>
    </div>

    <!-- 正常 -->
    <template v-else>
      <van-tabs v-model:active="tab" sticky>
        <van-tab title="学生">
          <account-list :list="students" @refresh="load" />
        </van-tab>
        <van-tab title="导师">
          <account-list :list="mentors" @refresh="load" />
        </van-tab>
      </van-tabs>

      <div v-if="!accounts.length" class="empty-tip">
        <van-empty description="暂无白名单账号">
          <template #image>
            <div style="font-size: 64px;">📋</div>
          </template>
          <div class="empty-hint">点击下方"添加白名单"按钮录入第一位账号</div>
        </van-empty>
      </div>
    </template>

    <div class="fab">
      <van-button type="primary" round block @click="showAdd = true">添加白名单</van-button>
      <!-- V1.9.36 / Alpha 1.3.2：数据留痕 — 3 个 CSV 导出按钮 -->
      <div class="export-row">
        <van-button size="small" plain type="success" icon="down" @click="exportLog('students-log')">学生留痕 CSV</van-button>
        <van-button size="small" plain type="primary" icon="down" @click="exportLog('mentors-log')">导师留痕 CSV</van-button>
        <van-button size="small" plain type="warning" icon="down" @click="exportLog('matches-log')">匹配留痕 CSV</van-button>
      </div>
      <!-- Alpha 1.9.10：CSV 批量导入 -->
      <van-button type="success" round block style="margin-top:8px" @click="resetImport(); showImport = true">CSV 批量导入</van-button>
    </div>

    <!-- V1.9.21 / Alpha 1.1.4：加宽弹窗 + 加高内容区，避免长表单 footer 确认按钮被裁剪 -->
    <!-- V1.9.33 / Alpha 1.3.2：删除 :width="2000"（inline style 压过 Vant max-width 导致 mobile 端超屏错乱） -->
    <!-- V1.9.35 / Alpha 1.3.2：宽度完全交给 CSS .add-dialog + @media 媒体查询（PC 2000px 双列 / Mobile 96vw 单列） -->
    <!-- 宽度用 :width 内联控制（1400px 桌面宽版），绕开 scoped+teleport 导致 CSS 不生效的坑；
         max-width:98vw 在移动端限幅，避免溢出（见文件末尾非 scoped 样式块） -->
    <van-dialog
      v-model:show="showAdd"
      title="添加白名单"
      :width="'1400px'"
      show-cancel-button
      @confirm="onAdd"
      class="add-dialog"
      close-on-click-overlay
    >
      <van-form>
        <!-- Alpha 1.9.8：所有字段必填，没信息填「无」 -->
        <div class="req-tip">⚠️ 本表单所有字段均必填，没有的信息请填「无」</div>
        <!-- V1.9.22 / Alpha 1.1.5：双列布局（左右分栏，中间竖线分隔） -->
        <div class="form-grid">
          <!-- 左列：基础信息 -->
          <div class="form-col">
            <div class="form-col-title">📌 基础信息</div>
            <van-field
              v-model="form.phone"
              label="手机号"
              placeholder="11 位手机号"
              maxlength="11"
              :rules="[
                { required: true, message: '请输入手机号' },
                { pattern: /^1\d{10}$/, message: '手机号格式不正确（需 11 位数字，以 1 开头）' },
              ]"
            />
            <van-field v-model="form.name" label="姓名" placeholder="姓名" />
            <van-radio-group v-model="form.type" direction="horizontal" class="type-radio">
              <van-radio name="student">学生</van-radio>
              <van-radio name="mentor">导师</van-radio>
            </van-radio-group>

            <!-- 学生专属：基础信息组 -->
            <template v-if="form.type === 'student'">
              <van-field
                v-model="form.grade"
                is-link
                readonly
                label="年级"
                placeholder="请选择"
                @click="showGradePicker = true"
              />
              <van-radio-group v-model="form.gender" direction="horizontal" class="type-radio">
                <span class="field-label">性别</span>
                <van-radio name="male">男</van-radio>
                <van-radio name="female">女</van-radio>
                <van-radio name="other">其他</van-radio>
              </van-radio-group>
              <van-field
                v-model="form.personality"
                label="性格"
                placeholder="如：内向但有想法"
                type="textarea"
                rows="2"
                autosize
              >
                <template #button>
                  <van-button
                    size="small"
                    type="primary"
                    plain
                    :loading="personalityLoading"
                    @click="onFormatPersonality"
                  >✨ AI 标准化</van-button>
                </template>
              </van-field>
              <div v-if="personalityResult" class="ai-result">
                <div class="ai-tags">
                  <van-tag
                    v-for="t in personalityResult.tags"
                    :key="t"
                    type="primary"
                    size="medium"
                    class="ai-tag"
                  >{{ t }}</van-tag>
                  <van-tag v-if="!personalityResult.tags.length" type="warning" size="medium">未匹配到标签</van-tag>
                </div>
                <div class="ai-summary">{{ personalityResult.summary }}</div>
              </div>
            </template>

            <!-- 导师专属：基础信息组 -->
            <template v-if="form.type === 'mentor'">
              <van-radio-group v-model="form.gender" direction="horizontal" class="type-radio">
                <span class="field-label">性别</span>
                <van-radio name="male">男</van-radio>
                <van-radio name="female">女</van-radio>
                <van-radio name="other">其他</van-radio>
              </van-radio-group>
            </template>
          </div>

          <!-- 中间分隔线 -->
          <div class="form-col-divider" />

          <!-- 右列：营员/详细信息 -->
          <div class="form-col">
            <div class="form-col-title">📋 详细信息</div>
            <template v-if="form.type === 'student'">
              <!-- V1.9.45：感兴趣方向改为 picker（与导师专精领域同选项），选「其他」可自定义 -->
              <van-field
                v-model="form.interests"
                is-link
                readonly
                label="感兴趣方向"
                placeholder="请选择"
                @click="showInterestPicker = true"
              />
              <van-field
                v-if="form.interests === '其他'"
                v-model="interestCustom"
                label="其他方向"
                placeholder="请具体填写感兴趣方向"
              />
              <van-field v-model="form.school" label="学校" placeholder="如：北京大学" />
              <van-field
                v-model="form.wechat"
                label="微信号"
                placeholder="必填（无则填「无」）"
                required
                :rules="[{ required: true, message: '请输入微信号（无则填无）' }]"
              />
              <van-field
                v-model="form.tshirtSize"
                label="客服尺码"
                placeholder="S/M/L/XL"
                is-link
                readonly
                @click="showTshirtPicker = true"
              />
              <van-field
                v-model="form.note"
                label="备注"
                placeholder="其他需要记录的信息（选填）"
                type="textarea"
                rows="2"
                autosize
              />
              <van-field
                v-model="form.needType"
                is-link
                readonly
                label="需求类型"
                placeholder="请选择"
                @click="showNeedPicker = true"
              />
              <van-radio-group v-model="form.preferredMentorGender" direction="horizontal" class="type-radio">
                <span class="field-label">期望导师性别</span>
                <van-radio name="any">不限</van-radio>
                <van-radio name="male">男</van-radio>
                <van-radio name="female">女</van-radio>
              </van-radio-group>
              <div class="switch-row">
                <span class="field-label">要求同地区</span>
                <van-switch v-model="form.preferredSameRegion" size="22" />
              </div>
              <!-- Alpha 1.9.10：补齐学生匹配维度录入入口（原先缺失导致 region/时间/资质维度恒默认） -->
              <van-field
                v-model="form.region"
                is-link
                readonly
                label="所在地区"
                placeholder="请选择（无则填无）"
                @click="showStudentRegionPicker = true"
              />
              <div class="checkbox-group">
                <span class="field-label">期望时段</span>
                <van-checkbox-group v-model="form.preferredSlots" direction="horizontal">
                  <van-checkbox name="无">无</van-checkbox>
                  <van-checkbox name="周末">周末</van-checkbox>
                  <van-checkbox name="工作日">工作日</van-checkbox>
                </van-checkbox-group>
              </div>
              <div class="checkbox-group">
                <span class="field-label">必需资质</span>
                <van-checkbox-group v-model="form.requiredQualifications" direction="horizontal">
                  <van-checkbox v-for="q in QUALIFICATIONS" :key="q" :name="q">{{ q }}</van-checkbox>
                </van-checkbox-group>
              </div>
            </template>

            <template v-if="form.type === 'mentor'">
              <van-field v-model="form.city" label="常住城市" placeholder="如：北京" />
              <!-- Alpha 1.9.10：导师性格（与学生对等，AI 标准化后参与性格匹配加分） -->
              <van-field
                v-model="form.personality"
                label="性格"
                placeholder="如：外向健谈"
                type="textarea"
                rows="2"
                autosize
              >
                <template #button>
                  <van-button
                    size="small"
                    type="primary"
                    plain
                    :loading="personalityLoading"
                    @click="onFormatPersonality"
                  >✨ AI 标准化</van-button>
                </template>
              </van-field>
              <div v-if="personalityResult" class="ai-result">
                <div class="ai-tags">
                  <van-tag
                    v-for="t in personalityResult.tags"
                    :key="t"
                    type="primary"
                    size="medium"
                    class="ai-tag"
                  >{{ t }}</van-tag>
                  <van-tag v-if="!personalityResult.tags.length" type="warning" size="medium">未匹配到标签</van-tag>
                </div>
                <div class="ai-summary">{{ personalityResult.summary }}</div>
              </div>
              <van-radio-group v-model="form.expectedStudentGender" direction="horizontal" class="type-radio">
                <span class="field-label">期望学员性别</span>
                <van-radio name="any">不限</van-radio>
                <van-radio name="male">男</van-radio>
                <van-radio name="female">女</van-radio>
              </van-radio-group>
              <div class="checkbox-group">
                <span class="field-label">每月可用档位</span>
                <van-checkbox-group v-model="form.weekdayWeekendSlots" direction="horizontal">
                  <van-checkbox name="无">无</van-checkbox>
                  <van-checkbox name="周末">周末</van-checkbox>
                  <van-checkbox name="工作日">工作日</van-checkbox>
                </van-checkbox-group>
                <!-- Alpha 1.6.2：「晚间」拆出来单独 checkbox + 2 个 time picker（细化为具体时间段） -->
                <div class="evening-row">
                  <van-checkbox v-model="form.eveningEnabled" name="evening-toggle" shape="square" class="evening-toggle">
                    晚间
                  </van-checkbox>
                  <template v-if="form.eveningEnabled">
                    <span class="evening-sep">·</span>
                    <span class="field-label-sm">从</span>
                    <van-field
                      v-model="form.eveningStart"
                      class="time-field"
                      placeholder="19:00"
                      readonly
                      is-link
                      @click="showEveningStartPicker = true"
                    />
                    <span class="field-label-sm">至</span>
                    <van-field
                      v-model="form.eveningEnd"
                      class="time-field"
                      placeholder="22:00"
                      readonly
                      is-link
                      @click="showEveningEndPicker = true"
                    />
                  </template>
                </div>
              </div>
              <van-field
                v-model="form.industry"
                is-link
                readonly
                label="所属行业"
                placeholder="请选择"
                @click="showIndustryPicker = true"
              />
              <div class="checkbox-group">
                <span class="field-label">可提供服务</span>
                <van-checkbox-group v-model="form.serviceTypes" direction="horizontal">
                  <van-checkbox name="无">无</van-checkbox>
                  <van-checkbox name="线上沟通">线上沟通</van-checkbox>
                  <van-checkbox name="线下活动">线下活动</van-checkbox>
                  <van-checkbox name="公益营授课">公益营授课</van-checkbox>
                  <van-checkbox name="电话回访">电话回访</van-checkbox>
                </van-checkbox-group>
              </div>
              <!-- V1.9.36：CSV 留痕字段（导师） -->
              <van-field
                v-model="form.specialty"
                is-link
                readonly
                label="专精领域"
                placeholder="请选择"
                @click="showSpecialtyPicker = true"
              />
              <van-field
                v-model="form.preferredRegion"
                is-link
                readonly
                label="期望辅导区域"
                placeholder="请选择"
                @click="showRegionPicker = true"
              />
              <div class="stepper-row">
                <span class="field-label">可同时辅导人数</span>
                <van-stepper v-model="form.maxCapacity" :min="1" :max="20" />
              </div>
              <!-- Alpha 1.9.18：擅长授课主题改为多选，与学生需求类型对齐 -->
              <div class="field-label" style="padding:0 16px;margin-bottom:6px;">擅长授课主题</div>
              <van-checkbox-group v-model="form.teachingTopics" direction="horizontal" style="padding:0 16px;flex-wrap:wrap;gap:8px;">
                <van-checkbox v-for="t in NEED_TYPES" :key="t" :name="t" shape="square">{{ t }}</van-checkbox>
              </van-checkbox-group>
              <van-field
                v-model="form.qualification"
                is-link
                readonly
                label="资质类型"
                placeholder="请选择（无则填无）"
                @click="showQualificationPicker = true"
              />
              <van-field v-model="form.mentorSchool" label="毕业院校" placeholder="如：复旦大学" />
              <van-field
                v-model.number="form.workYears"
                label="工作年限"
                placeholder="0"
                type="number"
              />
              <van-field v-model="form.organization" label="所在机构" placeholder="如：阿里 / 腾讯" />
              <van-field
                v-model.number="form.annualHoursCap"
                label="年度时长上限"
                placeholder="如：30"
                type="number"
              />
              <!-- Alpha 1.9.6：导师微信号设为必填（三振升级通知管理员时需此联系导师） -->
              <van-field
                v-model="form.wechat"
                label="导师微信号"
                placeholder="必填，用于三振升级时通知管理员联系"
                required
                :rules="[{ required: true, message: '请输入导师微信号' }]"
              />
              <!-- Alpha 1.9.7：飞书用户ID（open_id），用于三振升级时 @ 通知管理员/导师 -->
              <van-field
                v-model="form.larkOpenId"
                label="飞书用户ID"
                placeholder="选填，飞书 open_id（用于 @ 通知）"
              />
            </template>
          </div>
        </div>

        <!-- popups 留在 form 末尾（不显示在两列里） -->
        <van-popup v-model:show="showGradePicker" position="bottom" round>
          <van-picker
            :columns="gradeColumns"
            @confirm="onGradeConfirm"
            @cancel="showGradePicker = false"
          />
        </van-popup>
        <van-popup v-model:show="showTshirtPicker" position="bottom" round>
          <van-picker
            :columns="[{ text: '无', value: '无' }, { text: 'S', value: 'S' }, { text: 'M', value: 'M' }, { text: 'L', value: 'L' }, { text: 'XL', value: 'XL' }]"
            @confirm="onTshirtConfirm"
            @cancel="showTshirtPicker = false"
          />
        </van-popup>
        <van-popup v-model:show="showNeedPicker" position="bottom" round>
          <van-picker
            :columns="needTypeColumns"
            @confirm="onNeedConfirm"
            @cancel="showNeedPicker = false"
          />
        </van-popup>
        <van-popup v-model:show="showIndustryPicker" position="bottom" round>
          <van-picker
            :columns="industryColumns"
            @confirm="onIndustryConfirm"
            @cancel="showIndustryPicker = false"
          />
        </van-popup>
        <!-- V1.9.43：专精领域 picker -->
        <van-popup v-model:show="showSpecialtyPicker" position="bottom" round>
          <van-picker
            :columns="specialtyColumns"
            @confirm="onSpecialtyConfirm"
            @cancel="showSpecialtyPicker = false"
          />
        </van-popup>
        <!-- V1.9.43：期望辅导区域 picker -->
        <van-popup v-model:show="showRegionPicker" position="bottom" round>
          <van-picker
            :columns="regionColumns"
            @confirm="onRegionConfirm"
            @cancel="showRegionPicker = false"
          />
        </van-popup>
        <!-- Alpha 1.9.10：学生所在地区 picker -->
        <van-popup v-model:show="showStudentRegionPicker" position="bottom" round>
          <van-picker
            :columns="studentRegionColumns"
            @confirm="onStudentRegionConfirm"
            @cancel="showStudentRegionPicker = false"
          />
        </van-popup>
        <!-- Alpha 1.9.10：导师资质类型 picker（与学员必需资质对齐） -->
        <van-popup v-model:show="showQualificationPicker" position="bottom" round>
          <van-picker
            :columns="qualificationColumns"
            @confirm="onQualificationConfirm"
            @cancel="showQualificationPicker = false"
          />
        </van-popup>
        <!-- V1.9.45：学生感兴趣方向 picker -->
        <van-popup v-model:show="showInterestPicker" position="bottom" round>
          <van-picker
            :columns="interestColumns"
            @confirm="onInterestConfirm"
            @cancel="showInterestPicker = false"
          />
        </van-popup>
        <!-- Alpha 1.6.2：晚间时间 picker（HH:MM） -->
        <van-popup v-model:show="showEveningStartPicker" position="bottom" round>
          <van-picker
            :columns="hourMinuteColumns"
            @confirm="(opt: any) => { form.eveningStart = opt.selectedValues.join(':'); showEveningStartPicker = false }"
            @cancel="showEveningStartPicker = false"
          />
        </van-popup>
        <van-popup v-model:show="showEveningEndPicker" position="bottom" round>
          <van-picker
            :columns="hourMinuteColumns"
            @confirm="(opt: any) => { form.eveningEnd = opt.selectedValues.join(':'); showEveningEndPicker = false }"
            @cancel="showEveningEndPicker = false"
          />
        </van-popup>
        <van-popup v-model:show="showTagPicker" position="bottom" round style="max-height: 80vh;">
          <div class="tag-picker">
            <div class="tag-picker-header">
              <span class="t-title">🎯 请选择性格标签（1-5 个）</span>
              <span class="t-count">已选 {{ tagPickerSelection.length }} / 5</span>
            </div>
            <div class="tag-picker-tip">从下方标签库中勾选最贴切的性格特征词。</div>
            <div class="tag-picker-list">
              <van-check-tag
                v-for="t in (personalityResult?.candidateTags || [])"
                :key="t"
                :checked="tagPickerSelection.includes(t)"
                @change="(checked: boolean) => toggleTagPick(t, checked)"
                class="picker-tag"
              >{{ t }}</van-check-tag>
            </div>
            <div class="tag-picker-footer">
              <van-button block type="primary" :disabled="tagPickerSelection.length === 0" @click="onTagPickerConfirm">
                确认选择（{{ tagPickerSelection.length }}）
              </van-button>
            </div>
          </div>
        </van-popup>

        <div class="pwd-hint">🔑 初始密码自动设为：<code>yizhiling2026</code>，首次登录需修改</div>
      </van-form>
    </van-dialog>
  </div>

  <!-- Alpha 1.9.10 / CSV 批量导入弹窗 -->
  <van-dialog
    v-model:show="showImport"
    title="CSV 批量导入"
    :width="'1000px'"
    show-cancel-button
    confirm-button-text="确认导入"
    @confirm="onCommitImport"
    @closed="resetImport"
  >
    <div class="import-body">
      <div class="import-section">
        <span class="field-label">角色</span>
        <van-radio-group v-model="importType" direction="horizontal">
          <van-radio name="student">学生</van-radio>
          <van-radio name="mentor">导师</van-radio>
        </van-radio-group>
      </div>

      <div class="import-section">
        <span class="field-label">文件</span>
        <div class="import-file-row">
          <input
            ref="fileInputRef"
            type="file"
            accept=".csv"
            style="display:none"
            @change="onFileChange"
          />
          <van-button size="small" plain @click="fileInputRef?.click()">选择 CSV 文件</van-button>
          <span class="import-filename">{{ importFileName || '未选择文件' }}</span>
        </div>
      </div>

      <van-button
        type="primary"
        size="small"
        :loading="importing"
        :disabled="!importCsvText || importing"
        @click="onParseCsv"
      >解析</van-button>

      <!-- 预览列表 -->
      <div v-if="importRows.length > 0" class="import-preview">
        <div class="import-summary">
          共 {{ importTotal }} 行，有效 <span class="valid-count">{{ importValidCount }}</span> 行，
          无效 <span class="invalid-count">{{ importTotal - importValidCount }}</span> 行
        </div>
        <div class="import-row-list">
          <div
            v-for="row in importRows"
            :key="row.rowIndex"
            class="import-row-item"
            :class="{ 'row-valid': row.valid, 'row-invalid': !row.valid }"
          >
            <div class="import-row-header">
              <span class="import-row-num">#{{ row.rowIndex }}</span>
              <span class="import-row-name">{{ row.fields?.name || '—' }}</span>
              <span class="import-row-phone">{{ row.fields?.phone || '—' }}</span>
              <van-tag :type="row.valid ? 'success' : 'danger'" size="small">
                {{ row.valid ? '✓ 有效' : '✗ 无效' }}
              </van-tag>
            </div>
            <div v-if="!row.valid" class="import-row-errors">
              <div v-for="(err, ei) in row.errors" :key="ei" class="error-item">{{ err }}</div>
            </div>
          </div>
        </div>
        <van-button
          type="primary"
          block
          :loading="committing"
          :disabled="committing || importValidCount === 0"
          style="margin-top:12px"
          @click="onCommitImport"
        >确认导入（{{ importValidCount }} 条有效）</van-button>
      </div>
    </div>
  </van-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, reactive } from 'vue'
import { showToast } from 'vant'
import { adminApi, type AdminAccount } from '@/api/admin'
import AccountList from './AccountList.vue'  // V1.9.34 / Alpha 1.3.2：bug fix - 没 import 导致 list 不渲染
import { useAppStore } from '@/store'

// 需求类型枚举（与飞书表单对齐）
// 年级枚举
const GRADES = [
  '无',
  '一年级', '二年级', '三年级', '四年级', '五年级', '六年级',
  '初一', '初二', '初三',
  '高一', '高二', '高三',
  '大一', '大二', '大三', '大四',
  '研一', '研二', '研三',
]
const gradeColumns = GRADES.map((g) => ({ text: g, value: g }))

const NEED_TYPES = ['无', '学业辅导', '职业规划', '心理支持', '升学指导', '技能培训', '其他']
const needTypeColumns = NEED_TYPES.map((t) => ({ text: t, value: t }))

// 行业枚举（与飞书/后端 synonyms.ts INDUSTRY_GROUPS 对齐）
const INDUSTRIES = ['无', '互联网/科技', '金融', '医疗', '教育', '心理', '法律', '艺术', '职业']
const industryColumns = INDUSTRIES.map((t) => ({ text: t, value: t }))

// V1.9.43：导师「专精领域」和「期望辅导区域」改为 picker
const SPECIALTIES = ['无', '互联网/科技', '产品/运营', '人工智能/数据', '金融/投资', '医疗/健康', '教育/心理', '法律/公益', '艺术/设计', '职业/生涯规划', '公共管理/社会创新', '新能源/环保', '制造业/供应链', '其他']
const specialtyColumns = SPECIALTIES.map((t) => ({ text: t, value: t }))
const REGIONS = ['无', '不限', '北京', '上海', '广东', '浙江', '江苏', '四川/西部', '华中', '东北', '西北', '西南', '华南', '华北', '线上（不限区域）']
const regionColumns = REGIONS.map((t) => ({ text: t, value: t }))

// Alpha 1.9.10：学生「所在地区」专用选项（不含「无/不限」，避免与「无要求」语义冲突；选「线上（不限区域）」即视为不限区域）
const STUDENT_REGIONS = ['北京', '上海', '广东', '浙江', '江苏', '四川/西部', '华中', '东北', '西北', '西南', '华南', '华北', '线上（不限区域）']
const studentRegionColumns = STUDENT_REGIONS.map((t) => ({ text: t, value: t }))

// Alpha 1.9.10：学员「必需资质」与导师「资质类型」共用同一受控词表，使资质维度端到端可匹配
const QUALIFICATIONS = ['无', '心理咨询师', '教师资格', '职业规划师', '医护人员', '社会工作者', '企业管理者']
const qualificationColumns = QUALIFICATIONS.map((t) => ({ text: t, value: t }))

// V1.9.45：学生「感兴趣方向」改为与导师「专精领域」同选项的 picker，并支持「其他」自定义填写
const INTERESTS = SPECIALTIES
const interestColumns = INTERESTS.map((t) => ({ text: t, value: t }))

const accounts = ref<AdminAccount[]>([])
const tab = ref(0)
const showAdd = ref(false)
const loading = ref(true)
const errorMsg = ref('')
const showNeedPicker = ref(false)
const showIndustryPicker = ref(false)
const showSpecialtyPicker = ref(false)
const showRegionPicker = ref(false)
const showInterestPicker = ref(false)
const showStudentRegionPicker = ref(false)
const showQualificationPicker = ref(false)
const showGradePicker = ref(false)
const showTshirtPicker = ref(false)

// Alpha 1.9.10 / CSV 批量导入
const showImport = ref(false)
const importType = ref<'student' | 'mentor'>('student')
const importFileName = ref('')
const importCsvText = ref('')
const importBatchId = ref('')
const importRows = ref<Array<{ rowIndex: number; fields: Record<string, any>; errors: string[]; valid: boolean }>>([])
const importTotal = ref(0)
const importValidCount = ref(0)
const importing = ref(false)
const committing = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
// V1.9.45：学生「感兴趣方向」选「其他」时的自定义内容
const interestCustom = ref('')
// v3 性格 AI 标准化
const personalityLoading = ref(false)
const personalityResult = ref<{ tags: string[]; summary: string; formatted: string; needManualPick?: boolean; candidateTags?: string[] } | null>(null)
const showTagPicker = ref(false)
const tagPickerSelection = ref<string[]>([])

// 表单：根据角色 type 切换展示字段
const form = reactive({
  phone: '',
  name: '',
  type: 'student' as 'student' | 'mentor',
  // 学生专属
  grade: '',
  gender: '' as string,
  personality: '',
  needType: '',
  preferredMentorGender: 'any',
  preferredSameRegion: false,
  region: '',              // Alpha 1.9.10：学生所在地区（参与匹配 region 维度）
  interests: '',          // V1.9.36：学生感兴趣方向（CSV 留痕用）
  // Alpha 1.9.10：学生匹配维度录入入口（原先缺失导致 region/时间/资质维度恒默认）
  preferredSlots: [] as string[],   // 期望时段（无/周末/工作日）
  requiredQualifications: [] as string[], // 必需资质（无/心理咨询师/...）
  // 导师专属
  city: '',
  expectedStudentGender: 'any',
  // Alpha 1.6.2：原 monthlyAvailableSlots: string[] 拆分为 weekdayWeekendSlots + evening 三个独立字段
  // 提交时 onAdd 重新拼成 string[]，保持向后兼容 db 存储格式 ['周末', '工作日', '晚间 19:00-22:00']
  weekdayWeekendSlots: [] as string[],
  eveningEnabled: false,
  eveningStart: '19:00',  // Alpha 1.6.2：晚间开始时间（HH:MM）
  eveningEnd: '22:00',    // Alpha 1.6.2：晚间结束时间（HH:MM）
  industry: '' as string,
  serviceTypes: [] as string[],
  specialty: '',          // V1.9.36：导师专精领域
  preferredRegion: '',    // V1.9.36：导师期望辅导区域
  maxCapacity: 1,         // V1.9.36：导师可同时辅导人数
  teachingTopics: [] as string[], // Alpha 1.9.18：改为多选数组
  qualification: '',      // V1.9.36：导师资质类型
  mentorSchool: '',        // V1.9.36：导师毕业院校（避免与学生 school 同名）
  workYears: 0,           // V1.9.36：导师工作年限
  organization: '',       // V1.9.36：导师所在机构
  annualHoursCap: 0,      // V1.9.36：导师年度时长上限
  // 2026 暑期营员信息表新增字段（学生）
  school: '',
  wechat: '',
  larkOpenId: '',
  tshirtSize: '' as string,
  note: '',
})

// Alpha 1.6.2：晚间时间 picker 状态
const showEveningStartPicker = ref(false)
const showEveningEndPicker = ref(false)
// HH:MM 选择列（00-23 时, 00/30 分）
const hourMinuteColumns = [
  Array.from({ length: 24 }, (_, h) => ({ text: String(h).padStart(2, '0'), value: String(h).padStart(2, '0') })),
  [{ text: '00', value: '00' }, { text: '30', value: '30' }],
]

function resetForm() {
  form.phone = ''
  form.name = ''
  form.type = 'student'
  form.grade = ''
  form.gender = ''
  form.personality = ''
  form.needType = ''
  form.preferredMentorGender = 'any'
  form.preferredSameRegion = false
  form.city = ''
  form.expectedStudentGender = 'any'
  // Alpha 1.6.2：清空晚间细分字段
  form.weekdayWeekendSlots = []
  form.eveningEnabled = false
  form.eveningStart = '19:00'
  form.eveningEnd = '22:00'
  form.industry = ''
  form.serviceTypes = []
  form.school = ''
  form.wechat = ''
  form.larkOpenId = ''
  form.tshirtSize = ''
  form.note = ''
  // V1.9.36：清空 CSV 留痕新增字段
  form.region = ''
  form.interests = ''
  interestCustom.value = ''
  form.specialty = ''
  form.preferredRegion = ''
  form.maxCapacity = 1
  form.teachingTopics = []
  form.qualification = ''
  form.mentorSchool = ''
  form.workYears = 0
  form.organization = ''
  form.annualHoursCap = 0
  // Alpha 1.9.10：清空新增的学生匹配维度字段
  form.preferredSlots = []
  form.requiredQualifications = []
  personalityResult.value = null
}

const students = computed(() => accounts.value.filter((a) => a.type === 'student'))
const mentors = computed(() => accounts.value.filter((a) => a.type === 'mentor'))

// Bug fix #X：L3 标签选择器逻辑
function toggleTagPick(tag: string, checked: boolean) {
  if (checked) {
    if (tagPickerSelection.value.length >= 5) {
      showToast('最多选 5 个')
      return
    }
    if (!tagPickerSelection.value.includes(tag)) tagPickerSelection.value.push(tag)
  } else {
    tagPickerSelection.value = tagPickerSelection.value.filter((t) => t !== tag)
  }
}

function onTagPickerConfirm() {
  const sel = tagPickerSelection.value
  if (sel.length === 0) return
  const summary = form.personality.trim()
  const formatted = sel.join('|') + '|' + summary
  personalityResult.value = {
    tags: [...sel],
    summary,
    formatted,
  }
  showTagPicker.value = false
  showToast(`已选择 ${sel.length} 个标签`)
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const r = await adminApi.listAccounts()
    accounts.value = r.data
  } catch (e: any) {
    const code = e?.response?.data?.code
    if (code === 401) {
      // 拦截器已跳登录
    } else {
      const status = e?.response?.status
      errorMsg.value = status === 500
        ? '服务暂不可用，请稍后重试'
        : (e?.message?.includes('Network') || status === 0)
          ? '网络连接失败，请检查网络'
          : '加载失败，请稍后重试'
    }
  } finally {
    loading.value = false
  }
}

async function onAdd() {
  // Alpha 1.9.8：所有字段必填，没信息填「无」
  const reqChecks: [string, unknown][] = form.type === 'student'
    ? [
        ['手机号', form.phone], ['姓名', form.name], ['性别', form.gender], ['年级', form.grade],
        ['性格', form.personality], ['感兴趣方向', form.interests], ['学校', form.school],
        ['微信号', form.wechat], ['客服尺码', form.tshirtSize], ['需求类型', form.needType],
        ['期望导师性别', form.preferredMentorGender],
        ['所在地区', form.region], ['期望时段', form.preferredSlots], ['必需资质', form.requiredQualifications],
      ]
    : [
        ['手机号', form.phone], ['姓名', form.name], ['性别', form.gender],
        ['性格', form.personality], ['常住城市', form.city],
        ['期望学员性别', form.expectedStudentGender], ['每月可用档位', form.weekdayWeekendSlots],
        ['所属行业', form.industry], ['可提供服务', form.serviceTypes], ['专精领域', form.specialty],
        ['期望辅导区域', form.preferredRegion], ['擅长授课主题', form.teachingTopics],
        ['资质类型', form.qualification], ['毕业院校', form.mentorSchool], ['工作年限', form.workYears],
        ['所在机构', form.organization], ['年度时长上限', form.annualHoursCap],
        ['导师微信号', form.wechat], ['飞书用户ID', form.larkOpenId],
      ]
  for (const [label, val] of reqChecks) {
    const empty = val === '' || val === null || val === undefined || (Array.isArray(val) && val.length === 0)
    if (empty) {
      showToast(`请填写${label}（无则填「无」）`)
      return
    }
  }
  // Bug fix #X：强制性格描述必须格式化后才能保存（用户要求）
  // 如果用户输入了 raw 但没点过 AI 标准化或没选过标签，禁止保存
  if (form.personality.trim() && !personalityResult.value?.formatted) {
    showToast('请先点「✨ AI 标准化」处理性格描述')
    return
  }
  // Alpha 1.9.8：多选「无」与其他互斥（勾了无就只剩无）
  if (form.weekdayWeekendSlots.includes('无') && form.weekdayWeekendSlots.length > 1) form.weekdayWeekendSlots = ['无']
  if (form.serviceTypes.includes('无') && form.serviceTypes.length > 1) form.serviceTypes = ['无']
  try {
    // 根据角色构建提交数据
    const baseData: any = {
      phone: form.phone,
      name: form.name,
      type: form.type,
      password: 'yizhiling2026',
      mustChangePassword: 1,
      gender: form.gender || undefined,
      // 2026 暑期营员信息表新增字段
      school: form.school || undefined,
      wechat: form.wechat || undefined,
      tshirtSize: form.tshirtSize || undefined,
      note: form.note || '无',    // Alpha 1.9.10：备注改为选填，留空传「无」
    }
    if (form.type === 'student') {
      Object.assign(baseData, {
        grade: form.grade || undefined,
        // v3：AI 已处理则用格式化结果，否则用原文
        personality: personalityResult.value?.formatted || form.personality || undefined,
        personalityTags: personalityResult.value?.tags || [],  // Alpha 1.9.10：性格标签数组（用于匹配）
        needType: form.needType || undefined,
        preferredMentorGender: form.preferredMentorGender,
        preferredSameRegion: form.preferredSameRegion,
        // V1.9.36：CSV 留痕字段
        region: form.region || undefined,
        // Alpha 1.9.10：学生匹配维度录入入口（无则填「无」，匹配时视为无要求）
        preferredSlots: form.preferredSlots,
        requiredQualifications: form.requiredQualifications,
        // V1.9.45：感兴趣方向选「其他」时，优先用自定义内容；否则用选项值
        interests: (form.interests === '其他' && interestCustom.value.trim()
          ? interestCustom.value.trim()
          : form.interests) || undefined,
      })
    } else {
      // Alpha 1.6.2：晚间 checkbox + 时间 picker 拼成 ['晚间 19:00-22:00']，向后兼容 db 存储格式
      const eveningSlot = form.eveningEnabled && form.eveningStart && form.eveningEnd
        ? `晚间 ${form.eveningStart}-${form.eveningEnd}`
        : (form.eveningEnabled ? '晚间' : '')
      const monthlyAvailableSlots = [...form.weekdayWeekendSlots, ...(eveningSlot ? [eveningSlot] : [])]
      Object.assign(baseData, {
        city: form.city || undefined,
        expectedStudentGender: form.expectedStudentGender,
        monthlyAvailableSlots,
        industry: form.industry || undefined,
        serviceTypes: form.serviceTypes,
        // V1.9.36：CSV 留痕字段
        specialty: form.specialty || undefined,
        preferredRegion: form.preferredRegion || undefined,
        maxCapacity: form.maxCapacity || 1,
        teachingTopics: form.teachingTopics || undefined,
        qualification: form.qualification || undefined,
        mentorSchool: form.mentorSchool || undefined,
        workYears: form.workYears || undefined,
        organization: form.organization || undefined,
        annualHoursCap: form.annualHoursCap || undefined,
        larkOpenId: form.larkOpenId || undefined,
        // Alpha 1.9.10：导师性格（AI 标准化 + 标签数组，匹配用）
        personality: personalityResult.value?.formatted || form.personality || undefined,
        personalityTags: personalityResult.value?.tags || [],
      })
    }
    await adminApi.addAccount(baseData)
    showToast('已添加，初始密码 yizhiling2026')
    resetForm()
    // V1.9.34 / Alpha 1.3.2：bug fix - Vant van-dialog 默认不自动关弹窗（无 beforeClose），必须手动 set false
    showAdd.value = false
    await load()
  } catch (e: any) {
    // 添加失败（请求拦截器已 toast 具体原因），重新打开弹窗让用户修正
    showAdd.value = true
  }
}

function onNeedConfirm({ selectedValues }: any) {
  form.needType = selectedValues?.[0] ?? ''
  showNeedPicker.value = false
}

function onIndustryConfirm({ selectedValues }: any) {
  form.industry = selectedValues?.[0] ?? ''
  showIndustryPicker.value = false
}

// V1.9.43：专精领域 / 期望辅导区域 picker 确认
function onSpecialtyConfirm({ selectedValues }: any) {
  form.specialty = selectedValues?.[0] ?? ''
  showSpecialtyPicker.value = false
}

function onRegionConfirm({ selectedValues }: any) {
  form.preferredRegion = selectedValues?.[0] ?? ''
  showRegionPicker.value = false
}

// Alpha 1.9.10：学生所在地区 picker 确认（学生端存 form.region，参与匹配 region 维度）
function onStudentRegionConfirm({ selectedValues }: any) {
  form.region = selectedValues?.[0] ?? ''
  showStudentRegionPicker.value = false
}

// Alpha 1.9.10：导师资质类型 picker 确认（与学员必需资质同词表，使资质维度可匹配）
function onQualificationConfirm({ selectedValues }: any) {
  form.qualification = selectedValues?.[0] ?? ''
  showQualificationPicker.value = false
}

// ========== Alpha 1.9.10 / CSV 批量导入 ==========
function resetImport() {
  importType.value = 'student'
  importFileName.value = ''
  importCsvText.value = ''
  importBatchId.value = ''
  importRows.value = []
  importTotal.value = 0
  importValidCount.value = 0
  importing.value = false
  committing.value = false
  if (fileInputRef.value) fileInputRef.value.value = ''  // 清除文件输入，确保下次可重复选
}

function onFileChange(e: Event) {
  const files = (e.target as HTMLInputElement)?.files
  if (!files || !files[0]) return
  const file = files[0]
  importFileName.value = file.name
  const reader = new FileReader()
  reader.onload = () => {
    importCsvText.value = String(reader.result || '')
  }
  reader.readAsText(file, 'utf-8')
}

async function onParseCsv() {
  if (!importCsvText.value) return
  importing.value = true
  try {
    const r = await adminApi.csvImport({
      type: importType.value,
      csv: importCsvText.value,
    })
    const d = r.data as any
    importBatchId.value = d.batchId
    importRows.value = d.rows || []
    importTotal.value = d.total || 0
    importValidCount.value = d.validCount || 0
  } catch (e: any) {
    showToast(e?.response?.data?.message || '解析失败')
  } finally {
    importing.value = false
  }
}

async function onCommitImport() {
  if (!importBatchId.value || importValidCount.value === 0) return
  committing.value = true
  try {
    const r = await adminApi.csvCommit(importBatchId.value)
    const d = r.data as any
    showToast(`导入成功 ${d.imported} 行，跳过 ${d.skipped} 行，失败 ${d.failed} 行`)
    showImport.value = false
    await load()
  } catch (e: any) {
    showToast(e?.response?.data?.message || '提交失败')
  } finally {
    committing.value = false
  }
}

// V1.9.45：学生感兴趣方向 picker 确认
function onInterestConfirm({ selectedValues }: any) {
  form.interests = selectedValues?.[0] ?? ''
  if (form.interests !== '其他') interestCustom.value = ''
  showInterestPicker.value = false
}

function onTshirtConfirm({ selectedValues }: any) {
  form.tshirtSize = selectedValues?.[0] ?? ''
  showTshirtPicker.value = false
}

function onGradeConfirm({ selectedValues }: any) {
  form.grade = selectedValues?.[0] ?? ''
  showGradePicker.value = false
}

// v3 AI 性格标准化
async function onFormatPersonality() {
  const raw = form.personality.trim()
  if (!raw) {
    showToast('请先输入性格描述')
    return
  }
  personalityLoading.value = true
  personalityResult.value = null
  try {
    const res = await adminApi.formatPersonality(raw)
    personalityResult.value = res.data
    // Bug fix #X：L3 fallback — 弹出标签选择器让用户手动选
    if (res.data.needManualPick && Array.isArray(res.data.candidateTags)) {
      tagPickerSelection.value = []
      showTagPicker.value = true
      showToast('AI 未识别，请从下方选择标签')
    } else if (res.data.tags.length === 0) {
      showToast('AI 未匹配到标签库中的标签，请手动选择')
      // 关键词也失败时也弹出选择器
      if (Array.isArray(res.data.candidateTags) && res.data.candidateTags.length > 0) {
        tagPickerSelection.value = []
        showTagPicker.value = true
      }
    } else {
      showToast(`已匹配 ${res.data.tags.length} 个标签`)
    }
  } catch (e: any) {
    const msg = e?.response?.data?.message || 'AI 处理失败'
    showToast(`${msg}，将使用原文保存`)
  } finally {
    personalityLoading.value = false
  }
}

// V1.9.36 / Alpha 1.3.2：导出数据留痕 CSV（浏览器直接下载，不上传网盘）
function exportLog(kind: 'students-log' | 'mentors-log' | 'matches-log') {
  const store = useAppStore()
  const token = store.adminToken
  if (!token) {
    showToast('请先登录')
    return
  }
  // 用 fetch + blob 触发浏览器下载（axios responseType blob 也行）
  const url = `/api/v1/admin/export/${kind}`
  fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      // 从响应头拿文件名
      const cd = r.headers.get('Content-Disposition') || ''
      const m = cd.match(/filename="([^"]+)"/)
      const filename = m?.[1] || `${kind}.csv`
      return r.blob().then((b) => ({ b, filename }))
    })
    .then(({ b, filename }) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(b)
      a.download = filename
      a.click()
      URL.revokeObjectURL(a.href)
      showToast(`已下载 ${filename}`)
    })
    .catch((e: any) => {
      showToast('导出失败：' + (e?.message || e))
    })
}

onMounted(load)

// Alpha 1.9.10：导师擅长领域标签添加
</script>

<style scoped>
.page { padding-bottom: 80px; min-width: 320px; }
.fab { position: fixed; bottom: 60px; left: 16px; right: 16px; z-index: 10; }
/* Alpha 1.6.2：导出按钮行（3 个小按钮，PC 横向 / Mobile 自动换行成 2 列） */
.export-row {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;  /* Alpha 1.6.2：mobile 允许换行（之前 no-wrap 导致 3 个按钮挤一排文字断行） */
}
.export-row .van-button {
  flex: 1 1 calc(50% - 4px);  /* Alpha 1.6.2：mobile 自动两列布局（每个按钮占 50% 减 gap） */
  min-width: 0;  /* Alpha 1.6.2：允许 flex item 收缩到内容以下 */
  white-space: nowrap;  /* Alpha 1.6.2：禁止按钮文字断行成 "学生留痕 / CSV" 两行 */
}
.empty-tip { padding: 32px 0; }
.empty-hint { font-size: 12px; color: #969799; margin-top: 8px; }
.error-state { padding: 32px 16px; }
.pwd-hint {
  padding: 10px 16px;
  font-size: 12px;
  color: #646566;
  background: #f7f8fa;
  border-top: 1px solid #ebedf0;
}
.pwd-hint code { background: #fff; padding: 1px 5px; border-radius: 3px; color: #1989fa; }

/* 注：.add-dialog 的「宽度限幅 / 内容滚动 / 吸底 footer」样式已从 scoped 迁移到
   文件末尾的【非 scoped】全局块。原因：van-dialog 默认 teleport 到 body，
   被传送出的 dialog 根节点不带本组件的 data-v 作用域属性，scoped 选择器（含 :deep 左侧）
   无法命中，导致之前 1400px 宽度从不生效。详见末尾全局样式块的注释。 */

/* V1.9.31 / Alpha 1.3.1：双列布局（左右分栏，中间竖线分隔）+ 防溢出 */
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1px 1fr;
  gap: 0;
  align-items: start;
  width: 100%;
  max-width: 100%;
}

/* Alpha 1.6.2：响应式断点从 768px 改到 1024px（Pad 横屏及以下都走单列，避免双列挤压） */
@media (max-width: 1024px) {
  .form-grid {
    grid-template-columns: 1fr !important;
  }
  .form-col-divider {
    display: none !important;
  }
  .form-col {
    padding: 0 !important;
  }
  .form-col + .form-col {
    border-top: 1px dashed #ebedf0;
    margin-top: 8px;
    padding-top: 8px !important;
  }
}
.form-col {
  padding: 4px 16px;        /* V1.9.32：左右留白从 12 提到 16，更舒展 */
  min-width: 0;  /* 防止 grid item 内容溢出 */
  max-width: 100%;
  overflow: hidden;
}
.form-col-divider {
  background: #dcdee0;       /* V1.9.32：从 #ebedf0 加深，更明显的分栏感 */
  align-self: stretch;
  min-height: 100%;
}
.form-col-title {
  font-size: 14px;           /* V1.9.32：13 → 14，更突出 */
  font-weight: 700;          /* V1.9.32：600 → 700 */
  color: #1989fa;
  padding: 8px 0 6px;        /* V1.9.32：6/4 → 8/6 */
  border-bottom: 1px solid #e8e8e8;  /* V1.9.32：f0f0f0 → e8e8e8 */
  margin-bottom: 8px;        /* V1.9.32：6 → 8 */
}
/* Alpha 1.9.8：所有字段必填提示条 */
.req-tip {
  background: #fff7e6;
  border: 1px solid #ffd591;
  color: #d46b08;
  font-size: 13px;
  font-weight: 600;
  padding: 8px 12px;
  border-radius: 8px;
  margin: 4px 0 10px;
}
/* V1.9.31：双列布局下收紧 van-field 间距 + 防溢出 */
.form-col :deep(.van-field) {
  padding: 10px 0;           /* V1.9.32：6 → 10，行高更舒展 */
  min-width: 0;
  max-width: 100%;
}
.form-col :deep(.van-field__label) {
  width: 6em;
  font-size: 13px;
  color: #646566;
  flex-shrink: 0;
}
.form-col :deep(.van-field__control) {
  font-size: 13px;
  min-width: 0;
  max-width: 100%;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.form-col :deep(.van-field__body) {
  min-width: 0;
  width: 100%;
}
.form-col :deep(.van-checkbox-group) {
  flex-wrap: wrap;
  gap: 4px;
}
/* Alpha 1.6.2：checkbox label 禁止断字（之前 "周末" 被竖排拆成 "周 末"） */
.form-col :deep(.van-checkbox),
.form-col :deep(.van-checkbox__label) {
  white-space: nowrap;
}
.form-col :deep(.type-radio) {
  padding: 4px 0;
  font-size: 13px;
  gap: 4px;
}
.form-col :deep(.type-radio .van-radio) {
  margin-right: 8px;
}
.form-col :deep(.switch-row),
.form-col :deep(.stepper-row) {
  padding: 4px 0;
  font-size: 13px;
}

.type-radio {
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.type-radio .field-label {
  font-size: 14px;
  color: #646566;
  flex-shrink: 0;
  min-width: 80px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
}
.switch-row .field-label { font-size: 14px; color: #646566; }

.form-section-title {
  padding: 12px 16px 8px;
  font-size: 13px;
  font-weight: 600;
  color: #1989fa;
  background: #f7f8fa;
  border-top: 1px solid #ebedf0;
  border-bottom: 1px solid #ebedf0;
}

.stepper-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
}
.stepper-row .field-label { font-size: 14px; color: #646566; }

.checkbox-group {
  padding: 10px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.checkbox-group .field-label {
  font-size: 14px;
  color: #646566;
  flex-shrink: 0;
  min-width: 80px;
}

/* Alpha 1.6.2：晚间时间段行（checkbox + 从-X-至-Y 时间 picker） */
.evening-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  width: 100%;  /* 撑满 checkbox-group 第二行 */
}
.evening-row .evening-toggle {
  flex-shrink: 0;
}
.evening-row .evening-sep {
  color: #c8c9cc;
  font-size: 12px;
  margin: 0 2px;
}
.evening-row .field-label-sm {
  font-size: 12px;
  color: #969799;
  flex-shrink: 0;
}
.evening-row .time-field {
  /* 覆盖 van-field 默认 padding 让时间 picker 更紧凑 */
  flex: 1 1 80px;
  min-width: 80px;
  background: #f7f8fa;
  border-radius: 6px;
  padding: 4px 8px !important;
  margin: 0;
}
.evening-row .time-field :deep(.van-field__body) {
  padding: 0;
}
.evening-row .time-field :deep(.van-field__control) {
  font-size: 13px;
  text-align: center;
  color: #323233;
}

.skeleton-list { padding: 12px; }
.skeleton-cell {
  background: #fff;
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 8px;
  display: flex;
  gap: 10px;
  align-items: center;
}
.skel-avatar {
  width: 32px; height: 32px; border-radius: 50%;
  background: linear-gradient(90deg, #f2f3f5 25%, #e8e8e8 50%, #f2f3f5 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
.skel-lines { flex: 1; }
.skel-line {
  height: 12px; border-radius: 3px; margin: 4px 0;
  background: linear-gradient(90deg, #f2f3f5 25%, #e8e8e8 50%, #f2f3f5 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
}
.skel-line.w-50 { width: 50%; }
.skel-line.w-30 { width: 30%; height: 10px; }
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

@media (max-width: 375px) {
  .fab { bottom: 56px; left: 12px; right: 12px; }
}

/* v3 性格 AI 标准化结果 */
.ai-result {
  margin: 0 16px 8px;
  padding: 10px 12px;
  background: #f0f9ff;
  border-radius: 8px;
  border: 1px solid #d0e8ff;
}
.ai-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}
.ai-tag {
  flex-shrink: 0;
}
.ai-summary {
  font-size: 13px;
  color: #323233;
  line-height: 1.5;
}

/* Bug fix #X：L3 标签选择器样式 */
.tag-picker { padding: 16px 16px 0; }
.tag-picker-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.tag-picker-header .t-title {
  font-size: 16px;
  font-weight: 600;
  color: #323233;
}
.tag-picker-header .t-count {
  font-size: 13px;
  color: #1989fa;
}
.tag-picker-tip {
  font-size: 12px;
  color: #969799;
  margin-bottom: 12px;
}
.tag-picker-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: 50vh;
  overflow-y: auto;
  padding: 4px 0 12px;
}
.picker-tag { margin: 0; }
.tag-picker-footer { padding: 8px 0 16px; }
</style>

<!--
  非 scoped 全局样式：dialog 根节点被 Vant teleport 到 body，不带本组件 data-v 作用域，
  因此必须在【非 scoped】块里写，且用「同元素」选择器 .add-dialog.van-dialog 命中。
  宽度由 <van-dialog :width="'1400px'"> 内联控制；此处只补 max-width 限幅 + 内容滚动 + 吸底 footer。
-->
<style>
.add-dialog.van-dialog {
  /* 桌面 1400px（来自 :width 内联）；移动端用 98vw 限幅防溢出 */
  max-width: 98vw !important;
  max-height: min(800px, 90vh);
}
.add-dialog .van-dialog__content {
  max-height: calc(min(800px, 90vh) - 100px);  /* 减去 header(~50px) + footer(~50px) */
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 0 80px;  /* 底部留白给吸底 footer */
}
.add-dialog .van-dialog__content::-webkit-scrollbar { width: 6px; }
.add-dialog .van-dialog__content::-webkit-scrollbar-track {
  background: #f7f8fa;
  border-radius: 3px;
}
.add-dialog .van-dialog__content::-webkit-scrollbar-thumb {
  background: #c8c9cc;
  border-radius: 3px;
}
.add-dialog .van-dialog__content::-webkit-scrollbar-thumb:hover {
  background: #1989fa;
}
.add-dialog .van-dialog__footer {
  position: sticky;
  bottom: 0;
  background: #fff;
  border-top: 1px solid #ebedf0;
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.06);
  z-index: 2;
}

/* Alpha 1.9.10 / CSV 批量导入弹窗 */
.import-body {
  padding: 16px 20px;
  max-height: 70vh;
  overflow-y: auto;
}
.import-section {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}
.import-section .field-label {
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  min-width: 48px;
}
.import-file-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.import-filename {
  font-size: 13px;
  color: #666;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.import-preview {
  margin-top: 16px;
  border-top: 1px solid #ebedf0;
  padding-top: 12px;
}
.import-summary {
  font-size: 14px;
  margin-bottom: 8px;
}
.valid-count { color: #07c160; font-weight: 600; }
.invalid-count { color: #ee0a24; font-weight: 600; }
.import-row-list {
  max-height: 300px;
  overflow-y: auto;
  border: 1px solid #ebedf0;
  border-radius: 6px;
}
.import-row-item {
  padding: 8px 12px;
  border-bottom: 1px solid #f2f2f2;
}
.import-row-item:last-child { border-bottom: none; }
.import-row-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.import-row-num { color: #999; font-weight: 500; min-width: 32px; }
.import-row-name { font-weight: 500; min-width: 60px; }
.import-row-phone { color: #666; min-width: 100px; }
.import-row-errors {
  margin-top: 4px;
  padding-left: 4px;
}
.error-item {
  font-size: 12px;
  color: #ee0a24;
  line-height: 1.5;
}
.row-valid { background: #f0f9eb; }
.row-invalid { background: #fff5f5; }

</style>

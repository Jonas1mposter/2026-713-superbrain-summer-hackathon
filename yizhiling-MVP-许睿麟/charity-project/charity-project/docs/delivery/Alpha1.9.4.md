# 交付文档 · Alpha 1.9.4 — 白名单添加页 UI 调整：专精领域/区域改 picker、辅导人数改 stepper

> 生产环境：https://charity-frontend-9dx.pages.dev ｜ 版本：**Alpha 1.9.4**

## 改动清单
| 文件 | 改动 |
|---|---|
| `frontend/src/views/admin/AdminAccounts.vue` | 白名单添加/编辑弹窗中：① 红框「专精领域」「期望辅导区域」由普通输入框改为底部弹出 picker（与「所属行业」同交互）；② 绿框「可同时辅导人数」由 `type="number"` 输入框改为 `van-stepper`（支持加减，min=1，max=20） |
| `frontend/src/version.ts` | `Alpha 1.9.3 → 1.9.4` |

## 选项值
- **专精领域**：互联网/科技、产品/运营、人工智能/数据、金融/投资、医疗/健康、教育/心理、法律/公益、艺术/设计、职业/生涯规划、公共管理/社会创新、新能源/环保、制造业/供应链、其他。
- **期望辅导区域**：不限、北京、上海、广东、浙江、江苏、四川/西部、华中、东北、西北、西南、华南、华北、线上（不限区域）。

> 以上选项为当前默认值；如需增删，只需改 `AdminAccounts.vue` 中的 `SPECIALTIES` / `REGIONS` 数组即可。

## 验证
- `vue-tsc` 对 `AdminAccounts.vue` 无新增类型错误；`vite build` 通过。
- 部署后构建产物包含「专精领域」「期望辅导区域」「van-stepper」等标识；`/admin/accounts` 页面 HTTP 200。

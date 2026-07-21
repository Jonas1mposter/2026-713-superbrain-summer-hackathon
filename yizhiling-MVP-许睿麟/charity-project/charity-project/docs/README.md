# docs/ — 产品调研与决策文档

本目录**只放产品调研与决策文档，不含任何代码**。代码在 `frontend/` 与 `backend/`。

## 目录结构

| 目录 | 用途 |
|------|------|
| `prd/` | 产品需求文档（Product Requirements Document） |
| `adr/` | 架构 / 决策记录（Architecture Decision Records） |

## 约定
- 新增 PRD：`prd/` 下新建 `<主题>-prd.md`，可参考 `prd/_template.md`。
- 新增 ADR：`adr/` 下新建 `NNNN-<主题>.md`（序号递增，如 `0002-xxx.md`），可参考 `adr/_template.md`。
- 所有文档使用**中文**。
- 文档只描述"做什么 / 为什么"，不写实现代码。

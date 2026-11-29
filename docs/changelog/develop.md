# 开发日志（develop）

> 本仓为 Agent Canvas 前端（React/TS），只承担检索能力的编排与展示；索引构建与检索逻辑落在 `software-agent-sdk`。
> 维护：team leader 统筹验收后写入；未验收的改动不得登记。
> 流程：`main` 只读 → `feature/*` 从 `develop` 切出 → 门禁（`npm run lint` / `npm test` / `npm run build`）通过 → `git merge --no-ff` 进 `develop` → 在此登记。
> 注意：`CHANGELOG.md` 由 release-please 体系接管且已冻结，不要手工改它。

| 日期 | 任务 | 分支 | 改动摘要 | 验收结果 | 备注 |
|---|---|---|---|---|---|
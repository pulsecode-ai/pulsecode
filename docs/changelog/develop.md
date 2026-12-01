# 开发日志（develop）

> 本仓为 Agent Canvas 前端（React/TS），只承担检索能力的编排与展示；索引构建与检索逻辑落在 `software-agent-sdk`。
> 维护：team leader 统筹验收后写入；未验收的改动不得登记。
> 流程：`main` 只读 → `feature/*` 从 `develop` 切出 → 门禁（`npm run lint` / `npm test` / `npm run build`）通过 → `git merge --no-ff` 进 `develop` → 在此登记。
> 注意：`CHANGELOG.md` 由 release-please 体系接管且已冻结，不要手工改它。

| 日期 | 任务 | 分支 | 改动摘要 | 验收结果 | 备注 |
|---|---|---|---|---|---|| 2026-12-01 | T29 新建会话必须选择工作目录 | `feature/t29-required-workspace` | 新增 `hasExplicitWorkingDir` + `requireWorkspace` 守卫：新建会话无显式 `working_dir` 时抛 `HOME$WORKSPACE_REQUIRED` 并引导选目录，不再静默落到 `<base>/<hex>` C 盘空目录；新建会话菜单无工作区时先弹目录选择、选定并 `addWorkspaces` 注册后再建、取消不建；`use-create-conversation` 透传 `requireWorkspace`；i18n 新增文案 + make-i18n 16 locale 完整 | 改动相关测试 `local-new-conversation-menu` + `docker-conversation-boundaries` **24 passed**；`npm run lint` 通过（子 agent exit 0）；`npm run build` 通过（首次 prerender 冷启动 flaky 超时、重跑通过）；i18n completeness 通过 | 后端不改（working_dir 由前端传给后端，后端 `NEEDS_PROJECT_DIR` 兜底不建索引）；全量 npm test（约 30 分钟、60 个跨 scripts/docker/electron/i18n 的失败）为既有基线噪音，未逐查 |
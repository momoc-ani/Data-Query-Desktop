# QueryDesk 上下文交接

更新于 2026-12-15。项目在 `~/Desktop/my_project/querydesk`，使用 `main` 分支。

## 目标与工作方式

- 使用 Rust、Tauri 2、React 和 TypeScript，面向 Windows、macOS 和 Linux，首批支持简体中文和英语。长期目标是对齐 Navicat Premium 的界面、主题和完整操作流程。
- 排除 AI、软件账号与订阅、云工作区、云协作及数据库「用户」工具。已确认范围以 [任务表](../TASKS.md) 为准。
- 先操作用户指定的 Navicat 试用实例，核对入口、顺序、可用状态和实际结果，留下截图，再做界面和回归。新增 Rust 后端功能放在界面之后。每轮更新任务表并提交 Git。
- 所有连接测试使用隔离的本地样例库。禁止使用生产数据库配置进行直连。截图归档前确认只包含本次要记录的界面与样例数据。

## 当前基线

| 模块 | 接手时的状态 |
| --- | --- |
| 主工作台 | 已有连接树、对象列表、信息面板、表和查询标签。标签可关闭、滚动和拖动重排。 |
| macOS 窗口菜单 | 已实测主窗口与文档分组、单项勾选、菜单直达和关闭文档。拖动只改变标签栏顺序，菜单保留原有顺序。Windows 和 Linux 原生行为待实测。 |
| 数据库和查询 | SQLite 有内置本地示例，可用 `projects` 验证表、查询和标签。MySQL、PostgreSQL 和 SQLite 已有连接、目录读取和 SQL 执行的首版。 |
| 设置和连接配置 | 已有中英文、主题及多组设置。部分高级配置只完成了界面，各项接入状态见任务表和设置对照。 |

## 接手后的优先事项

1. 继续核对 macOS 原版 Window 菜单里的 `Select Previous Page In Tab` 和 `Select Next Page In Tab`。已在 Navicat Premium 18.0.6 试用实例看到 `⌘<` 和 `⌘>`，并归档空白查询和已有结果时的菜单截图。单结果标签上未观察到结果区切换。
2. 用独立的本地 SQLite 样例做复测。执行 `SELECT 1 AS first_result; SELECT 2 AS second_result;`，分别在编辑器和结果区获得焦点后测试两条菜单命令及快捷键。观察结果选择、首尾是否循环，以及空白查询时的可用状态。确认实际切换目标后再修改前端。
3. 按模块树继续验收主界面和原生菜单。Windows、Linux 和 macOS 的结果分别记入任务表。

## 项目入口与验证

- `src/main.tsx` 管理工作台及标签状态，`src/desktopMenu.ts` 管理原生菜单，`src/WorkTabs.tsx` 管理查询和表工作区，`src/i18n.ts` 管理界面翻译。
- `src-tauri/src/lib.rs` 注册桌面命令，`src-tauri/src/database.rs` 封装数据库操作。`.github/workflows/check.yml` 配置三个平台的构建检查。
- 本地环境依赖和步骤见 [README](../README.md)。常用命令如下。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
```

## 参考入口

- [任务表与验收记录](../TASKS.md)
- [界面与功能模块树](ui-feature-map.md)
- [主窗口对照和原版截图](reference/workbench/main-window-audit.md)
- [macOS 原生菜单对照](reference/macos-menus/README.md)
- [设置逐项对照](../memory/navicat-settings.md)

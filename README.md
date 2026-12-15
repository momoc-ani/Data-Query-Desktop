# QueryDesk

QueryDesk 是一个使用 Rust、Tauri 2、React 和 TypeScript 构建的数据库桌面客户端。目标平台是 Windows、macOS 和 Linux。版本目标、进度和验证记录见 [TASKS.md](TASKS.md)。

[上下文交接文档](docs/HANDOFF.md) 记录当前基线、代码入口和下一轮复测步骤。

## 本地运行

安装 Rust、Node.js 24、pnpm 11 和对应系统的 [Tauri 开发依赖](https://v2.tauri.app/start/prerequisites/)，然后在仓库根目录运行。

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

用 **打开 SQLite 示例** 创建本地示例库。打开 `projects` 查看结构和数据，双击普通字段可以修改数据。记录设置控制单元格自动提交，关闭自动提交后可批量暂存，点击 **提交更改** 预览并写入数据库。用 **新建查询** 打开 SQL 编辑器，在已连接的数据库中执行 SQL。`⌘+Enter` 或 `Ctrl+Enter` 会执行选中的 SQL，未选中时执行编辑器中的内容。在 macOS 打开 **QueryDesk → 设置** 或按 `⌘+,` 切换简体中文、英语和主题。Windows 和 Linux 的设置入口在 **文件 → 设置**。工具栏也提供设置按钮。

MySQL 和 PostgreSQL 的密码在当前进程内保留，重启后可以在连接设置中重新输入。SQLite 示例使用应用数据目录，连接设置和保存的查询也存放在这里。

## 验证与打包

```sh
pnpm build
cargo test --locked --manifest-path src-tauri/Cargo.toml
pnpm tauri build
```

GitHub Actions 配置覆盖三个操作系统的构建。各平台安装包的实测状态在任务表记录。

## 设置对照

设置包含常规、标签页、代码智能、编辑器、记录、AI、自动恢复、环境、日志、高级十组。各项接入情况见 [设置对照记录](memory/navicat-settings.md)。原版依赖功能尚未实现的选项标记为待实现。

编辑器设置页提供可编辑 SQL 实时预览，调整字体、字号、普通文本、关键字、注释、字符串、数字、背景和布局会同步影响查询编辑器。普通文本与背景默认跟随应用外观，手动选色后使用自定义值，恢复默认值后重新跟随外观。SQL 超过设置的大小阈值时关闭语言解析与补全，缩小文本后恢复。

AI 使用用户自行配置的兼容服务地址和模型，API key 在当前查询标签页内保留。日志默认写入应用数据目录的 `logs` 文件夹，可在日志设置中选择其他可写目录并通过文件管理器打开。历史与诊断日志分别设置数量、大小限制及开关，文件数包含当前文件。目录与限制对后续写入生效，单条事件超出大小限制时写入带标记的截断预览。日志查看读取当前文件末尾最多 64 KiB。外部编辑器功能会写出当前 SQL 快照，再将文件路径传给选中的可执行程序。

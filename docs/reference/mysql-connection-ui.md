# Navicat MySQL 连接界面截图索引

2026-12-11 记录，参考实例为 macOS Navicat Premium 18.0.6。下列图片均为窗口截图，保留标题、页签、连接示意图和底部操作。截图用于对照布局和控件状态，实际行为见 [F17 任务表](../../TASKS.md#f17-新建连接界面验收项)。Windows 和 Linux 外观仍需各平台核对。

## 默认状态

用户提供的七个页签截图已保存，可逐页查看。

| 页面 | 截图 |
| --- | --- |
| 常规 | [常规默认状态](navicat-mysql-general.png) |
| 高级 | [高级默认状态](navicat-mysql-advanced.png) |
| 数据库 | [数据库默认状态](navicat-mysql-databases.png) |
| SSL | [SSL默认状态](navicat-mysql-ssl.png) |
| SSH | [SSH默认状态](navicat-mysql-ssh.png) |
| HTTP | [HTTP默认状态](navicat-mysql-http.png) |
| 备注 | [备注默认状态](navicat-mysql-remarks.png) |

## 常规页保存密码

用户补充的中文截图标出了「保存密码」的位置。原版新建 MySQL 连接时，复选框位于密码输入框正下方，默认勾选。此前在第二实例读取常规页控件也确认了默认值。

[保存密码位置（用户提供）](navicat-mysql-save-password-zh.png)

在原版第二实例中，新建临时连接并勾选保存密码，重新打开编辑页时密码以掩码显示。取消勾选后，当前密码框变为禁用，掩码仍在。取消编辑再打开，原勾选状态和密码仍在。原版记录覆盖重开编辑；未重启原版。

QueryDesk 在 macOS 上实测了保存、重启回填、取消编辑和取消勾选后保存。取消勾选并保存后，钥匙串条目已移除，重启后密码框为空。QueryDesk 在取消勾选时仍可输入密码，以便测试连接或在本次运行期间使用。旧连接沿用会话内保存方式，直到用户主动勾选。Windows 与 Linux 凭据库待实机验收。

| 状态 | Navicat | QueryDesk |
| --- | --- | --- |
| 重新打开连接 | [原版勾选](navicat-mysql-password-reopened.png) | [重启后回填](../screenshots/querydesk-mysql-password-reopened.png) |
| 取消勾选 | [原版草稿](navicat-mysql-password-unchecked.png) | [保存并重启后](../screenshots/querydesk-mysql-password-unchecked.png) |

## 布局观察

- 本轮主配置窗口为 900 × 700，展开配置档侧栏后外框尺寸相同，右侧表单随之调整。
- 页签在上方横向排列，下面为直连或隧道示意图。配置内容在中间，底部操作条固定。
- SSH 认证方式切换会替换表单字段，连接示意图随隧道状态更新。
- URI 和初始查询以附属编辑窗口展示，截图中包含变暗的父窗口。
- 打开过兼容性页后，本轮后续页面顶部仍保留 Compatibility 页签。

## 展开及开启状态

### 兼容性开启

兼容模式与五项覆盖开关均开启，四个下拉框和 SQL 模式输入可编辑。

![兼容性开启](navicat-mysql-compatibility-enabled.png)

### QueryDesk Compatibility 界面预览

依据上方原版 Compatibility 开启状态截图制作前端预览。高级页的 Compatibility 按钮会打开独立页签，覆盖原来的高级表单。总开关默认关闭；五项覆盖默认均关闭，启用后分别解锁 lower_case_table_names、sql_mode、NDB、数据库列表和视图列表设置。关闭总开关时保留各覆盖勾选和值；切页后草稿仍在。兼容模式开启时禁用测试与保存，显示预览提示，避免把尚未接入的选项误当成运行时功能。

- [中文浅色默认状态](../screenshots/querydesk-mysql-compatibility-default-zh.png)
- [英文深色开启状态](../screenshots/querydesk-mysql-compatibility-enabled-en-dark.png)

### 初始查询编辑窗口

多行输入中填写 SELECT 1，窗口底部为取消和应用。

![初始查询编辑窗口](navicat-mysql-initial-queries.png)

### SSL 与认证开启

SSL、认证和 CA 校验均勾选，证书路径留空。此图记录控件布局和勾选状态。

![SSL 与认证开启](navicat-mysql-ssl-enabled.png)

### SSL 关闭后的值保留

在第二个实例中填写不存在的客户端密钥路径 `/tmp/querydesk-missing-client-key.pem`，然后关闭 `Use SSL`：认证开关、证书输入框和 CA 校验会全部禁用，但已填写的路径仍保留；重新打开 SSL 后，认证和证书字段恢复可编辑。该状态本轮通过原版窗口逐步操作核实。

点击 `Test Connection` 时，原版没有先对不存在的证书路径弹出单独的文件错误，而是继续执行连接，并在窗口底部显示 `Test Failed 2002 - Can't connect to server on '127.0.0.1' (36)`。这个结果只覆盖服务未连通的情况。实际握手结果见下一节。

### MySQL 8.4.13 本机 TLS 实测

2026-12-12 在 Navicat Premium 18.0.6 第二实例中使用 `127.0.0.1:43306` 的临时容器，服务器开启 `require_secure_transport`。测试只使用新建草稿，完成后取消。

| 原版操作 | 结果 | 窗口截图 |
| --- | --- | --- |
| SSL 开启，认证关闭 | Connection Successful，显示服务器版本 | [SSL 成功](navicat-mysql-ssl-local-success.png) |
| 关闭 SSL，重试 | Test Failed 3159，服务器拒绝明文 | [拒绝明文](navicat-mysql-ssl-local-required.png) |
| SSL 与认证开启，填写不存在的客户端密钥 | Test Failed 2026，No such file or directory | [密钥不存在](navicat-mysql-ssl-local-missing-key.png) |
| 清空密钥，勾选 CA 校验，CA 路径留空 | 连接成功。单凭成功无法判断证书是否经过验证 | [CA 为空](navicat-mysql-ssl-local-empty-ca.png) |

QueryDesk macOS 调试包在同一服务器实测，勾选 SSL 后连接成功，取消勾选后收到 3159。Rust 回归同时检查会话已协商加密。旧配置沿用已有传输策略，只有新建连接或手动切换 SSL 的配置才使用显式开关。启用尚未接入的证书选项会返回错误。原版成功横条还显示服务器版本，QueryDesk 当前显示「连接成功」。

- [QueryDesk SSL 连接成功](../screenshots/querydesk-mysql-ssl-native-success.png)
- [QueryDesk 明文连接失败](../screenshots/querydesk-mysql-ssl-native-required.png)

### 原版 CA 证书校验

2026-12-13 在 Navicat Premium 18.0.6 第二实例，使用新建草稿连接本机 `127.0.0.1:43306` 的隔离 MySQL 8.4.13。服务器要求 TLS。三个场景均开启 SSL 和认证，客户端密钥和证书留空。

| CA 文件 | 校验开关 | 原版结果 |
| --- | --- | --- |
| 签发服务器证书的 CA | 开启 | [连接成功](navicat-mysql-ca-valid.png) |
| 将服务器叶证书填入 CA 字段 | 开启 | [连接失败，返回 2026](navicat-mysql-ca-invalid.png) |
| 保留同一份服务器叶证书 | 关闭 | [连接成功](navicat-mysql-ca-unchecked.png) |

QueryDesk 尝试将该开关接到 SQLx 0.8.6 的 `VerifyCa`。同一台服务器和正确 CA 下，实库回归报证书名称与 `127.0.0.1` 不匹配。当前 SQLx 的 rustls 适配层只处理 `NotValidForName`，锁定的 rustls 0.23.48 还会返回携带详情的名称校验错误。试接代码已撤回，待验证兼容的依赖版本后重试。验收使用原有证书和原有地址复测正确 CA，并确认错误 CA 仍被拒绝。

2026-12-14，QueryDesk 使用 SQLx 0.9.0 在相同地址和同类 MySQL 自动生成证书上完成回归。正确 CA 成功，服务器叶证书作为 CA 时被拒绝，关闭校验后连接成功。全局证书验证开启时仍检查主机名。原版勾选校验且留空 CA 时曾连接成功，QueryDesk 在这一状态要求先选择 CA，确保所请求的校验实际执行。客户端证书和自定义密码套件仍待接入。

### 客户端证书认证

2026-12-14 在 Navicat 18.0.6 第二实例及 QueryDesk macOS 调试包上使用本机 MySQL 8.4.13，测试账号要求 `REQUIRE X509`。两边均使用新建草稿，测试后取消。

| 场景 | 结果 | Navicat | QueryDesk |
| --- | --- | --- | --- |
| 开启 SSL 和认证，客户端证书与私钥留空 | 返回 1045 | [原版失败](navicat-mysql-x509-empty.png) | [QueryDesk 失败](../screenshots/querydesk-x509-empty.png) |
| 填入配套 PEM 客户端证书和私钥，填入 CA 并启用 CA 校验 | 连接成功 | [原版成功](navicat-mysql-x509-valid.png) | [QueryDesk 成功](../screenshots/querydesk-x509-valid.png) |

QueryDesk 单独填写客户端证书时提示补齐私钥。关闭认证后保留路径，连接时跳过客户端证书，测试账号再次返回 1045。

### SSL URI 导入和导出

2026-12-14 使用 Navicat 18.0.6 第二实例和 QueryDesk macOS 调试包验证，测试使用新建草稿。原版导出的 URI 包含 `Conn.UseSSL`、`Conn.SSL.UseAuthentication`、`Conn.SSL.VerifyCAName` 和 `Conn.SSL.ClientKeyPassword=<PASSWORD>`。本次原版草稿中填写的证书路径没有出现在导出的 URI 中。将 URI 导入新草稿，三个开关均回填为开启。用只包含主机和 `Conn.UseSSL=false` 的 URI 编辑该草稿时，原版将认证和 CA 校验也恢复为默认关闭。

QueryDesk 导入时只更新 URI 明确给出的字段，保留编辑中省略的开关和本地证书路径。旧配置若仍使用原先的 TLS 策略，导出时省略 SSL 开关，避免编辑后重新应用改变连接方式。客户端密钥密码参数仅接受占位符。证书路径需要在 SSL 页填写，启用 CA 校验的草稿须提供 CA 文件才能连接。

| 场景 | Navicat | QueryDesk |
| --- | --- | --- |
| 导入后显示三个开关 | [原版导入](navicat-mysql-ssl-uri-import.png) | [QueryDesk 导入](../screenshots/querydesk-mysql-ssl-uri-import.png) |
| 生成 SSL URI | [原版导出](navicat-mysql-ssl-uri-editor.png) | [QueryDesk 导出](../screenshots/querydesk-mysql-ssl-uri-editor.png) |

### SSH 密码认证

SSH 开启，端口 22，密码认证，保存密码勾选。连接示意图显示 SSH Server。

![SSH 密码认证](navicat-mysql-ssh-password.png)

### SSH 认证方式菜单

展开下拉框，可见密码、公钥、密码与公钥三个选项。

![SSH 认证方式菜单](navicat-mysql-ssh-auth-menu.png)

### SSH 公钥认证

显示私钥路径、口令和保存口令。

![SSH 公钥认证](navicat-mysql-ssh-public-key.png)

### SSH 密码与公钥认证

同时显示密码、私钥路径、口令及各自保存选项。

![SSH 密码与公钥认证](navicat-mysql-ssh-combined.png)

### QueryDesk SSH 界面预览

在 Navicat Premium 18.0.6 第二实例用临时草稿复核。SSH 默认关闭，开启后端口为 22，密码认证默认勾选保存密码。切换到密码和公钥时，同时显示密码、私钥和口令，两个保存选项初始未勾选。操作只涉及表单，未发起 SSH 连接。[原版复核截图](navicat-mysql-ssh-combined-recheck.png)

QueryDesk 的 SSH 字段暂存在当前表单，切换页签或关闭再开启隧道时保留。启用 SSH 时禁用保存、测试连接、刷新数据库列表及 URI 入口，界面显示预览状态。私钥选择只回填路径。浏览器验收用模拟文件选择验证回填，通过桌面接口调用记录确认未发起连接或保存。macOS 调试包已构建，原生文件选择仍待验收。

| QueryDesk 状态 | 截图 |
| --- | --- |
| 隧道关闭 | [默认状态](../screenshots/querydesk-mysql-ssh-disabled.png) |
| 密码认证 | [密码表单](../screenshots/querydesk-mysql-ssh-password.png) |
| 公钥认证 | [公钥表单](../screenshots/querydesk-mysql-ssh-public-key.png) |
| 组合认证 | [英文深色界面](../screenshots/querydesk-mysql-ssh-combined-en-dark.png) |

### HTTP 隧道与认证开启

HTTP 隧道和认证均开启，用户名、密码、Base64 开关及代理入口可用。

![HTTP 隧道与认证开启](navicat-mysql-http-auth-enabled.png)

### 连接配置档侧栏

展开左侧配置档列表，主配置档标记 Active。

![连接配置档侧栏](navicat-mysql-profile-panel.png)

### URI 编辑窗口

显示当前草稿生成的 URI，提供复制、取消和应用。内容来自本地测试草稿。

![URI 编辑窗口](navicat-mysql-uri-editor.png)

## 高级页选项和错误状态

### 客户端驱动菜单

提供 Default 和 Legacy 两项。

![客户端驱动菜单](navicat-mysql-driver-menu.png)

### 字符集菜单

展开完整菜单，可见 None、UTF 系列及其他字符集。菜单超出父窗口范围。

![字符集菜单](navicat-mysql-charset-menu.png)

### 字符集 None

选择 None 后新增 Encoding 行，本轮显示 `65001 - [utf-8] Unicode (UTF-8)`，下面的保活、超时等控件整体下移。

![字符集 None](navicat-mysql-charset-none.png)

### 字符集 utf8mb4

继续改为 utf8mb4 后，Encoding 行仍显示 UTF-8。字符集与编码各自的连接语义待验证。

![字符集 utf8mb4](navicat-mysql-charset-utf8mb4.png)

### 连接测试失败

使用未监听的本机端口触发。连接示意图显示红色警告，底部操作条上方显示红色错误横条，左侧有错误图标、Test Failed 和错误详情，右侧有关闭入口。

![连接测试失败](navicat-mysql-test-failed.png)

## QueryDesk MySQL HTTP 隧道界面预览

原版复核使用本机地址的临时草稿。开启 HTTP 后，SSH 开关不可用并提示二选一。代理入口在空 URL 和填写回环 URL 时均未观察到窗口。未执行连接测试或脚本导出。[原版 HTTP 阻止 SSH](navicat-mysql-http-blocks-ssh.png)

QueryDesk 支持隧道 URL、认证、用户名、密码、保存密码开关和 Base64 开关的会话草稿。SSH 与 HTTP 的开关互斥，切换页签和关闭再开启会保留草稿。启用任一隧道时禁用测试、保存、刷新数据库和 URI。代理与脚本导出入口显示待接入。浏览器回归覆盖中英、深浅模式、两个方向的互斥、草稿保留，以及启用时未调用真实数据库接口。

- [默认关闭](../screenshots/querydesk-mysql-http-disabled.png)
- [认证开启](../screenshots/querydesk-mysql-http-auth.png)
- [英文深色 SSH 互斥状态](../screenshots/querydesk-mysql-http-blocks-ssh-en-dark.png)

## 高级页设置目录与驱动版本

在 Navicat Premium 18.0.6 试用实例的新建草稿中选中 Legacy，通过系统目录选择器选中已有目录。切到常规页再返回，两个值均保留。验收结束后取消草稿。

QueryDesk 支持手动输入目录或通过浏览按钮选择，并提供 Default 和 Legacy。目录初始为空，原版会显示自动生成的路径。目录和驱动版本保存在当前草稿中，填入目录或选择 Legacy 时暂停测试和保存。浏览器用模拟选择器验证回填，并覆盖切页保留与恢复默认后的按钮状态。原生选择器仍待验收。

- [原版 Legacy 选中](navicat-mysql-legacy-selected.png)
- [原版目录回填](navicat-mysql-settings-folder-selected.png)
- [QueryDesk 高级页预览](../screenshots/querydesk-mysql-advanced-drivers-zh.png)

## 高级页和初始查询

高级页布局与默认值见 [原版高级页](navicat-mysql-advanced.png)。本机第二实例还核对了 39 个菜单项（None 及 38 个字符集），页面另有 Auto 默认值。None 会显示 Encoding 行，本轮观察到 UTF-8 项。超时、保活开关关闭时禁用对应数字框，切页前后已输入值保留。Socket 开启时常规页主机输入框禁用；实际连接语义仍需隔离环境进一步验证。

初始查询按钮打开多行编辑窗口；Apply 保存到连接草稿，Cancel／Esc 放弃未应用修改。

在 Navicat Premium 18.0.6 第二实例连接 `127.0.0.1:43306` 的临时 MySQL 8.4.13。服务器日志确认「测试连接」会按顺序执行两条初始 SQL。保存后打开连接及数据库期间，也观察到初始查询在同一个物理会话内执行多遍，逐次触发点仍待确认。首条 SQL 返回 1054 时，测试显示失败，后续语句未到达服务器。

- [原版初始查询测试脚本](navicat-mysql-init-probe.png)
- [原版初始查询报错](navicat-mysql-init-error.png)

QueryDesk 在每条新物理连接上执行一次，包括测试连接和正式打开连接。已有池内连接复用时无须再执行。仅在配置页刷新数据库列表时跳过脚本。实库回归验证脚本顺序、字符串里的分号、会话变量生效和 1054 错误。服务器日志确认错误后没有发送后续语句，也没有重放失败的脚本。macOS 调试包已构建，原生窗口验证期间控制工具超时，新版结果截图待补。

## 数据库自定义列表

2026-12-11 在第二实例使用隔离服务器 `127.0.0.1:43306` 核对。手动新增条目默认启用，自动打开初始关闭。服务器读取出的条目默认未启用，自动打开控件随对应启用开关联动。

| 状态 | 截图 |
| --- | --- |
| 手动新增数据库 | [手动新增](navicat-mysql-databases-custom.png) |
| 手动条目勾选自动打开 | [自动打开开关](navicat-mysql-databases-auto-open.png) |
| 刷新保留手动名称并追加新发现的库 | [刷新成功](navicat-mysql-databases-refresh.png) |
| 两个本地库均启用并自动打开 | [多库自动打开配置](navicat-mysql-databases-auto-open-local.png) |

刷新保留已有条目的勾选状态，手工录入且服务器上不存在的名称也保留。新发现的 querydesk_extra 追加在列表末尾，初始未勾选。保存前关闭 manual_missing，只启用 querydesk 和 querydesk_extra 并勾选自动打开。保存后打开测试连接，导航树仅显示这两个数据库，两个库均展开到对象类别，连接信息显示两个会话。测试连接在核对后删除。

## 已有配置档参考

- [副配置档编辑](navicat-mysql-profiles.png)
- [保存时切换活动配置档确认](navicat-mysql-profile-confirm.png)

## QueryDesk 连接配置档侧栏

2026-12-14 以已留存的原版主档、选中副档和活动档切换确认截图为依据。用同一组本机示例端口 `43306` 和 `43307` 演示草稿切换。屏幕中的连接及密码均为浏览器测试数据。

- [中文浅色，主档与侧栏](../screenshots/querydesk-mysql-profile-panel-zh.png)
- [中文浅色，选中副档](../screenshots/querydesk-mysql-profile-draft-zh.png)
- [英文深色，选中副档](../screenshots/querydesk-mysql-profile-draft-en-dark.png)
- [中文浅色，活动档切换确认](../screenshots/querydesk-mysql-profile-confirm-zh.png)

打开侧栏前后窗口外框均为 900 × 700。新增时行内编辑名称。选择副档后连接名称只读，主档保留「活动」标记。副档预览支持常规字段和共享备注。密码框初始为空，原版是否继承密码待核对。确认窗口提供两个操作，当前均返回编辑界面，实际保存和切换待接入。

### 配置档右键菜单

2026-12-14 在 macOS 试用实例新建本机临时草稿，原版副档的右键菜单依次为 `Set As Active Profile`、`Duplicate Profile`、`Delete Profile` 和 `Rename`。主档处于活动状态时，仅复制可用。副档的 `Rename` 会选中行内名称，回车后同步更新表单上的配置档名称。复制主档会选中 `New Profile`，复制 `Standby` 会选中 `Standby 1`。副档的高级页可打开，设置目录一行只读。退出时取消了两轮临时草稿。

- [原版行内改名](navicat-mysql-profile-rename.png)
- [原版复制后的副档和高级页](navicat-mysql-profile-duplicate.png)
- [QueryDesk 中文右键菜单](../screenshots/querydesk-mysql-profile-menu-zh.png)
- [QueryDesk 英文深色行内改名](../screenshots/querydesk-mysql-profile-rename-en-dark.png)

QueryDesk 的复制预览使用常规页草稿值，密码框初始留空。浏览器实测复制件端口分别可编辑，改名和右键菜单可用键盘操作。删除和设为活动目前为禁用菜单项。副档高级页的字段归属待逐项验证。

### 副配置档高级页

2026-12-14 在原版试用实例的临时 MySQL 草稿中测试。主档把连接超时改成 41 秒，按 Tab 提交，并勾选压缩。新建副档后仍停留在高级页，副档继承 41 秒和压缩勾选。把副档改为 52 秒并关闭压缩后，来回切换可分别读到两档各自的值。设置目录在主档可编辑，在副档显示相同路径且只读。两轮草稿均已取消。

- [原版主档高级页，41 秒](navicat-mysql-profile-advanced-main.png)
- [原版副档高级页，52 秒](navicat-mysql-profile-advanced-secondary.png)
- [QueryDesk 副档高级页，中文浅色](../screenshots/querydesk-mysql-profile-advanced-zh.png)
- [QueryDesk 副档高级页，英文深色](../screenshots/querydesk-mysql-profile-advanced-en-dark.png)

QueryDesk 复用现有高级表单。新增或复制副档时，高级字段和驱动版本创建独立草稿，设置目录始终显示主档值。中英浏览器回归验证了超时、压缩、驱动值往返和目录禁用。原版的兼容性及其他高级字段的继承细节待逐项确认，副档兼容性入口暂不可用。

### 副配置档 SSL 页

2026-12-14 在原版试用实例中打开本机临时草稿。主档勾选 SSL、认证与 CA 校验后新建副档，窗口停留在 SSL 页并继承三个勾选项。关闭副档 SSL 后，认证与 CA 校验变为禁用，勾选状态保留。切回主档时三个选项保持开启，再回副档时 SSL 仍关闭。草稿已取消。

- [原版副档继承 SSL](navicat-mysql-profile-ssl-inherited.png)
- [原版副档关闭 SSL](navicat-mysql-profile-ssl-disabled.png)
- [QueryDesk 中文浅色继承预览](../screenshots/querydesk-mysql-profile-ssl-inherited-zh.png)
- [QueryDesk 英文深色关闭预览](../screenshots/querydesk-mysql-profile-ssl-disabled-en-dark.png)

QueryDesk 新建或复制副档时创建独立的 SSL 草稿。中英文浏览器验收覆盖三个开关、锁图标、模拟 CA 路径往返和复制件独立性。原版证书路径与密码套件的继承细节待核对。

## 待补截图

- HTTP 代理配置窗口，本轮点击入口后未观察到窗口打开。
- 本地 MySQL 连接测试成功提示，以及自动打开后的工作台窗口截图。数据库列表刷新成功及自动打开配置已在上方留图，实际打开行为已通过原生导航树和会话数核对。
- Windows、Linux 的对应窗口。

## QueryDesk macOS 原生高级页验收

- [QueryDesk 原生 Advanced 页](../screenshots/querydesk-mysql-advanced-native-macos.png)
- [QueryDesk 原生初始查询编辑窗口](../screenshots/querydesk-mysql-initial-queries-native-macos.png)

在 macOS 调试包中打开 MySQL 新建连接，验证页签切换、高级页默认值、多行初始查询编辑与 Apply。将草稿保存在本地临时测试连接中，读取应用数据目录中的连接配置确认 `mysqlAdvanced.initialQueries` 含两行 SQL，随后删除该临时连接。没有连接真实 MySQL、Navicat 连接或任何生产数据库。WebView 页面加载诊断记录 `readyState=complete`，`#root` 有 1 个子节点且 React 标记长度非零；此前“空白窗口”判断是原生窗口未能通过当时的捕获路径观察，不是页面空白。首次捕获受阻的具体原因未知。

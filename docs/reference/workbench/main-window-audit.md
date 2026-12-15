# Navicat 主窗口对照清单

2026-12-14 核对 macOS Navicat Premium 18.0.6 试用实例的「对象」页、主工具栏和数据库信息窗格。表数据及查询部分沿用本地样例截图。QueryDesk 的现状依据已归档的 macOS 截图和当前界面代码。

| 主窗口区域 | 原版所见 | QueryDesk 差异与验收项 | 模块 |
| --- | --- | --- | --- |
| 顶部工具栏 | 「函数」与「查询」之间有「其他」下拉入口。「查看」组包含信息窗格按钮。原版截图中工具采用不同颜色和图标 | MySQL「其他」入口已有表空间和事件的界面预览。其他驱动下拉项待核对。函数、备份、自动运行、模型和 BI 在 QueryDesk 有入口且暂不可用。工具位置、图标、间距与启用状态仍需对照 | 01、03、08、09 |
| 左侧导航树 | 「我的连接」下可展开连接、数据库及表、视图、函数、事件、查询、备份分类。底部搜索右边有四个小按钮 | 已有连接、数据库、模式和对象树。缺原版的分类层级。底栏已接入收藏切换和折叠连接。筛选面板与准星见下节 | 02、03、10 |
| 中间对象首页 | 表列表含名称、行数、数据长度、引擎、创建时间、修改时间、排序规则和备注，表头可排序。对象工具栏右端是「详细信息」与「ER 图表」 | 已有名称、模式、类型、结构入口和列表／卡片切换。「ER 图表」、列选择、对象组和隐藏项目仍有缺口。表和查询各自需要列定义，记录数和大小等应取真实值 | 03、04、05、09 |
| 工作区标签栏 | 「对象」页和打开的表、查询并排。标签含库和连接上下文，可见未保存圆点。窗口菜单可切换前后标签及动态工作区 | 已有对象页、表／查询标签、关闭、标签上下文与查询未保存圆点。标签溢出时可用双箭头滚动。「窗口」菜单的标签切换已通过 macOS 原生验收，表与查询标签的拖动重排及菜单同步已通过 macOS 原生验收 | 01、04、05 |
| 右侧信息窗格 | 本轮选中数据库时显示数据库名称、所属连接、字符集和排序规则。顶部工具栏可切换窗格 | 已有窗格开关和基础连接字段。缺数据库字符集及排序规则。按连接、数据库、表和视图分别核对其可展示的信息。左、右窗格在原版有分隔控件，拖动条件、范围及记忆规则待实测 | 01、03 |
| 底部状态栏 | 对象页显示表数量。表页显示当前页的记录数及刷新时间。查询页显示结果行数与编辑器行列 | 已有连接状态、错误和局部分页／执行信息。缺随所在工作区切换的统一状态提示。待验证选中、空结果、错误、无连接及窗口收窄时的状态 | 01、03、04、05 |
| 表数据和 SQL 工作区 | 表页可见筛选与排序、首末页／跳页和网格／表单切换。查询页可见查询构建、代码片段、执行计划、专注模式及结果摘要、固定、最大化／隐藏 | 基础开表、分页编辑、SQL、结果方向切换已接入。其余控件按表数据和查询分别核对及验收 | 04、05 |

已确认排除的 AI、用户管理及软件账号／云协作入口沿用全局范围记录。分组依据原版可见区域，跨区域功能沿用现有模块编号。

- 原版本轮截图 [顶部工具栏](navicat-main-toolbar.png) · [导航底栏](navicat-navigation-footer.png) · [数据库信息窗格](navicat-database-inspector.png)
- 已留原版样例截图 [对象列表](../navicat-workbench-objects.png) · [表数据](../navicat-workbench-table.png) · [查询](../navicat-workbench-query.png)
- 已留 QueryDesk 截图 [macOS 工作台](../../screenshots/querydesk-workbench-native-query-side.png)

## 导航栏底部按钮

2026-12-14 在 macOS 试用实例按从左到右的顺序核对了搜索框右侧的四个按钮。

| 按钮 | 原版观察 | QueryDesk 缺口 |
| --- | --- | --- |
| 筛选图标 | 弹出面板，可见 `Active Object`、`Connection Filter`、`Vendor Filter` 和 `Clear All`。截图可见九种数据库类型及五个供应商。尝试点击 SQLite 后，界面未显示勾选，导航树仍列出其他类型。筛选组合规则待复测。 | 现有导航搜索只匹配连接名称。待核对并补齐导航筛选面板及实际过滤行为。 |
| 星标 | 点击后只显示已有收藏及其下级节点。再点一次恢复连接列表。 | 底栏星标与原有菜单共用收藏筛选状态。浏览器验证了键盘操作与菜单联动。 |
| 准星 | 先后在已打开的本地表页和对象页点击，未观察到选中项、展开状态或滚动位置的变化。 | 按钮的触发条件和定位目标仍待确认。 |
| 双箭头 | 点击后，已展开的连接节点折叠，原有连接状态图标保留。再次点击时未观察到重新展开。 | 底栏双箭头已接入。QueryDesk 折叠后保留连接和下级展开状态，已用浏览器验证再次展开时复用会话。原版下级状态与分组行为待复测。 |

[筛选面板截图](navicat-navigation-filter.png) · [导航底栏截图](navicat-navigation-footer.png)

[QueryDesk 中文底栏截图](../../screenshots/querydesk-navigation-footer-zh.png)

## MySQL 的「其他」对象

2026-12-14 用本机 MySQL 样例库核对。原版「其他」弹出表空间和事件两个选项。选中后，中间对象区切成对应列表，工具栏按钮显示所选类别。事件列表含定义者、状态、上次执行时间等字段。表空间列表含引擎、路径、加密、文件大小等字段。

QueryDesk 已提供这两类对象的界面预览和对应列头。当前从已打开的 MySQL 数据库进入，页面提示对象读取待接入。前端构建与浏览器回归验证了打开菜单、切换类别、Esc 关闭和返回表列表。原版创建、编辑与更多数据库驱动的选项待核对。

[原版其他菜单](navicat-mysql-others.png) · [原版事件列表](navicat-mysql-events.png) · [原版表空间列表](navicat-mysql-tablespaces.png) · [QueryDesk 菜单](../../screenshots/querydesk-mysql-other-menu-zh.png)

## 工作区标签标题

原版的本地样例截图显示，表标签标题按「表名@数据库（连接名）」排列。空白查询使用 Untitled。写入 SQL 后，未命名查询显示 SQL 开头，并在图标前显示圆点。

QueryDesk 标签使用各自的数据库和连接上下文。未命名查询会显示首行 SQL，较长标题可通过悬停查看。圆点沿用现有查询关闭提示的判断规则。浏览器回归验证了空白查询、输入 SQL、切库、保存命名和再次编辑。标签溢出操作见下节。

[原版标签栏](navicat-workspace-tabs.png) · [QueryDesk 中文标签栏](../../screenshots/querydesk-workspace-tabs-zh.png)

## 标签栏溢出

2026-12-14 在 Navicat Premium 18.0.6 macOS 试用实例中，用本地样例连接打开多个空白查询。标签超出可视范围后，两侧可出现双箭头。点击箭头会滚动标签条，当前查询保持打开。「对象」标签固定在左侧。

QueryDesk 已接入双箭头、活动标签自动滚入视野，并固定「对象」标签和新建查询按钮。滚到边缘时，对应方向的按钮置灰。浏览器回归覆盖多标签、滚动、活动标签选择和窗口放宽后隐藏箭头。桌面原生滚动验收待补。

[原版标签溢出](navicat-workspace-tab-overflow.png) · [QueryDesk 标签溢出](../../screenshots/querydesk-workspace-tab-overflow.png)

## 窗口菜单切换标签

按用户提供的 macOS 截图，窗口菜单包含「选择上一个选项卡」「选择下一个选项卡」和带勾选的工作区列表。QueryDesk 已提供这两条命令，列表随当前标签变化，可直接选择「对象」、表或查询。前后切换按标签栏顺序循环。原版实测从「对象」按 `⇧⌘[` 跳到末尾查询，再按 `⇧⌘]` 回到「对象」。QueryDesk 的浏览器模拟回归覆盖两个方向及菜单勾选同步。

浏览器模拟验收覆盖打开多个标签、前后选择、菜单直达、查询改名及标签溢出。补充验证了切换后旧项取消勾选、新项勾选的菜单调用。

2026-12-14 在 macOS 调试包中通过原生「窗口」菜单直接切换「对象」和「无标题」，并用 `⇧⌘[`、`⇧⌘]` 验证上一个和下一个标签。截图工具在系统下拉菜单展开时无法抓图，保留菜单切换后的工作台。

[原版 macOS 窗口菜单](../macos-menus/window.png) · [QueryDesk 原生菜单切换后](../../screenshots/querydesk-window-menu-native-selected-tab.png)

[原版向前跳到末尾查询](navicat-tab-wrap-last.png) · [原版向后回到对象页](navicat-tab-wrap-objects.png)

## 拖动重排标签

在 Navicat Premium 18.0.6 macOS 试用实例中，把已打开的样例查询向右拖动。查询移到末尾并成为当前标签，「对象」仍固定在左侧。

QueryDesk 支持拖动表和查询标签。放到目标标签的左半或右半，可分别插到它前面或后面。浏览器和 macOS 原生调试包均验证了重排和选中状态。在本地 SQLite 示例库中，把「无标题」查询拖到 `projects` 左侧后，标签栏按「对象、无标题、projects」显示。初版还让「窗口」菜单跟随标签栏排序。点击菜单可以切换标签，关闭查询后对应条目消失。另行用 `⇧⌘[` 和 `⇧⌘]` 验证了原生快捷切换。Windows 和 Linux 原生验收待安排。

[原版拖动前](navicat-tabs-reorder-before.png) · [原版拖动后](navicat-tabs-reorder-after.png) · [QueryDesk 浏览器重排](../../screenshots/querydesk-workspace-tabs-reordered.png)

[macOS 拖动前](../../screenshots/querydesk-native-tabs-before.png) · [macOS 拖动后](../../screenshots/querydesk-native-tabs-after.png) · [macOS 重排后的窗口菜单](../../screenshots/querydesk-native-tabs-window-menu.png)

### macOS 窗口菜单顺序复测

在同一 Navicat Premium 18.0.6 试用实例中，将 `projects` 表拖到第一个 `Untitled` 查询右侧，标签栏顺序改变，但 Window 菜单仍把 `projects` 列在查询之前。此次截图中，主窗口以 `Navicat Premium` 单独列出。主窗口条目和分组的复测见下节。

QueryDesk 的 macOS 菜单现保留原有条目的顺序，新增标签追加到文档列表，关闭标签后移除对应条目。浏览器回归验证前后切换仍按标签栏顺序。macOS 调试包实测拖动后查询在标签栏排到表前，菜单中表仍排在查询前，且可点击菜单切换和关闭查询。Windows 和 Linux 的对应原版行为待实测。

[Navicat 拖动前](navicat-window-order-tabs-before.png) · [Navicat 拖动后](navicat-window-order-tabs-after.png) · [Navicat Window 菜单](navicat-window-order-after-drag.png)

[QueryDesk 拖动后](../../screenshots/querydesk-native-tabs-stable-window-order-strip.png) · [QueryDesk 窗口菜单](../../screenshots/querydesk-native-tabs-stable-window-order.png)

### macOS 主窗口条目与分组

在 Navicat Premium 18.0.6 试用实例里，从 `projects` 表切到 Window 菜单里的 `Navicat Premium`，焦点回到「对象」工作台。菜单依次显示标签切换命令、`Bring All to Front`、应用主窗口和文档列表，组间有分隔线。主窗口激活时只勾选应用名，激活 `projects` 时只勾选表条目。

QueryDesk 将「对象」工作台显示为单独的 `QueryDesk` 主窗口条目，在下方单独列出文档。菜单包含原生「全部置于前面」。macOS 调试包用本地 SQLite 示例验证了点击主窗口和表条目均可切换，菜单只勾选当前项，关闭最后一个文档后回到主窗口。Windows 和 Linux 的原版行为仍待实测。

[Navicat 主窗口勾选](navicat-window-main-selected.png) · [Navicat 表条目勾选](navicat-window-order-after-drag.png) · [QueryDesk 主窗口勾选](../../screenshots/querydesk-native-window-main-selected.png) · [QueryDesk 表条目勾选](../../screenshots/querydesk-native-window-bring-all.png)

### 查询标签内的上一页和下一页

2026-12-15 在 Navicat Premium 18.0.6 macOS 试用实例中，查询标签的 Window 菜单在前后标签命令下方另列 `Select Previous Page In Tab` 和 `Select Next Page In Tab`，界面显示 `⌘<` 和 `⌘>`。在空白查询中观察到命令呈灰色。在已有查询结果的样例标签中，命令可用。

在已有结果的标签上选中 `Summary` 或 `Result 1` 后，试用菜单命令和键盘操作，结果区选中项没有变化。本地 MySQL 样例连接无法重新连通，此轮未验证多结果集。后续用独立的本地 SQLite 样例复测多结果、焦点和首尾行为，确认实际切换目标后再接入 QueryDesk。

[原版已有结果的查询菜单](navicat-window-query-page-commands.png) · [原版空白查询菜单](navicat-window-empty-query-page-commands.png)

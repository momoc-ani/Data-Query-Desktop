import { CheckMenuItem, Menu, MenuItem, Submenu, type MenuItemOptions } from "@tauri-apps/api/menu";
import type { Locale } from "./i18n";

export type MenuAction =
  | "settings"
  | "connection"
  | "query"
  | "navigation"
  | "information"
  | "objects"
  | "refresh"
  | "tables"
  | "views"
  | "queries"
  | "select-favorite"
  | "toggle-favorite"
  | "history-log"
  | "detailed-info"
  | "status-bar"
  | "toolbar"
  | "previous-tab"
  | "next-tab"
  | { selectTab: string };

/** Current display state represented by the native View menu. */
export interface DesktopMenuState {
  navigationVisible: boolean;
  informationVisible: boolean;
  statusVisible: boolean;
  detailedInfoVisible: boolean;
  toolbarVisible: boolean;
  workspaceTabs: { id: string; title: string }[];
  activeTab: string;
}

/** Synchronize the native menu with the current workbench state. */
export interface DesktopMenuController {
  update(state: DesktopMenuState): Promise<void>;
}

/** Install localized native menus and return controls for live view-state updates. */
export async function installDesktopMenu(
  locale: Locale,
  dispatch: (action: MenuAction) => void,
  state: DesktopMenuState,
): Promise<DesktopMenuController> {
  const mac = /Mac/.test(navigator.platform);
  const linux = /Linux/.test(navigator.platform);
  const label = (english: string, chinese: string) =>
    locale === "zh-CN" ? chinese : english;
  const command = (
    id: Extract<MenuAction, string>,
    english: string,
    chinese: string,
    accelerator?: string,
  ): MenuItemOptions => ({
    id,
    text: label(english, chinese),
    accelerator,
    action: () => dispatch(id),
  });
  const settings = command("settings", "Settings…", "设置…", "CmdOrCtrl+,");
  /** Build a native check item that dispatches the same action as its workspace control. */
  const checked = (
    id: Extract<MenuAction, string>,
    english: string,
    chinese: string,
    isChecked: boolean,
  ) => CheckMenuItem.new({
    id,
    text: label(english, chinese),
    checked: isChecked,
    action: () => dispatch(id),
  });
  const navigationPane = await checked(
    "navigation", "Navigation Pane", "导航窗格", state.navigationVisible,
  );
  const informationPane = await checked(
    "information", "Information Pane", "信息窗格", state.informationVisible,
  );
  const detailedInfo = await checked(
    "detailed-info", "Detailed Info", "详细信息", state.detailedInfoVisible,
  );
  const statusBar = await checked(
    "status-bar", "Status Bar", "状态栏", state.statusVisible,
  );
  const objectGroups = {
    id: "object-groups",
    text: label("Hide Object Groups", "隐藏对象组"),
    enabled: false,
  };
  const toolbar = await MenuItem.new({
    id: "toolbar",
    text: label(
      state.toolbarVisible ? "Hide Toolbar" : "Show Toolbar",
      state.toolbarVisible ? "隐藏工具栏" : "显示工具栏",
    ),
    action: () => dispatch("toolbar"),
  });
  const about = {
    item: { About: null },
    text: label("About QueryDesk", "关于 QueryDesk"),
  } as const;
  const separator = { item: "Separator" } as const;
  const previousTab = await MenuItem.new({
    ...command("previous-tab", "Select Previous Tab", "选择上一个选项卡", "CmdOrCtrl+Shift+BracketLeft"),
    enabled: state.workspaceTabs.length > 1,
  });
  const nextTab = await MenuItem.new({
    ...command("next-tab", "Select Next Tab", "选择下一个选项卡", "CmdOrCtrl+Shift+BracketRight"),
    enabled: state.workspaceTabs.length > 1,
  });
  /** Build a Window submenu in order before macOS adds its own window entries. */
  function createWindowMenu(tabs: CheckMenuItem[] = []) {
    return Submenu.new({
      text: label("Window", "窗口"),
      items: [
        ...(!linux ? [
          { item: "Minimize", text: label("Minimize", "最小化") } as const,
          { item: "Maximize", text: label("Zoom", "缩放") } as const,
          { item: "CloseWindow", text: label("Close Window", "关闭窗口") } as const,
          separator,
        ] : []),
        previousTab,
        nextTab,
        separator,
        ...(mac ? [
          { item: "BringAllToFront", text: label("Bring All to Front", "全部置于前面") } as const,
          separator,
        ] : []),
        ...(mac && tabs.length > 1 ? [tabs[0], separator, ...tabs.slice(1)] : tabs),
      ],
    });
  }
  let windowMenu = await createWindowMenu();
  const windowTabs = new Map<string, { item: CheckMenuItem; title: string }>();

  /** Create a native check item that selects its associated workspace tab. */
  function createWindowTab(id: string, title: string, activeTab: string) {
    return CheckMenuItem.new({
      id: `workspace-tab:${id}`,
      text: mac && id === "" ? "QueryDesk" : title,
      checked: id === activeTab,
      ...(mac ? {} : { action: () => dispatch({ selectTab: id }) }),
    });
  }

  /** Preserve macOS menu entry order when tabs open, close or move. */
  async function replaceMacWindowMenu(menu: Menu, position: number, next: DesktopMenuState) {
    const desired = new Set(next.workspaceTabs.map(({ id }) => id));
    const ordered = new Map([...windowTabs].filter(([id]) => desired.has(id)));
    for (const { id, title } of next.workspaceTabs) {
      if (!ordered.has(id)) ordered.set(id, { item: await createWindowTab(id, title, next.activeTab), title });
    }
    // Assemble the submenu before AppKit inserts its system window entries.
    const replacement = await createWindowMenu([...ordered.values()].map(({ item }) => item));
    await menu.remove(windowMenu);
    await menu.insert(replacement, position);
    await replacement.setAsWindowsMenuForNSApp();
    await windowMenu.close();
    windowMenu = replacement;
    const removed = [...windowTabs].filter(([id]) => !ordered.has(id));
    windowTabs.clear();
    for (const [id, entry] of ordered) windowTabs.set(id, entry);
    await Promise.all(removed.map(([, entry]) => entry.item.close()));
  }

  /** Refresh Window entries and their check marks for the active workspace. */
  async function updateWindowTabs(next: DesktopMenuState) {
    const desired = new Set(next.workspaceTabs.map(({ id }) => id));
    for (const [id, entry] of windowTabs) {
      if (!desired.has(id)) {
        await windowMenu.remove(entry.item);
        windowTabs.delete(id);
        await entry.item.close();
      }
    }
    for (const { id, title } of next.workspaceTabs) {
      const checked = id === next.activeTab;
      const entry = windowTabs.get(id);
      if (!entry) {
        const item = await createWindowTab(id, title, next.activeTab);
        try {
          await windowMenu.append(item);
        } catch (error) {
          await item.close();
          throw error;
        }
        windowTabs.set(id, { item, title });
        continue;
      }
      if (entry.title !== title) {
        await entry.item.setText(mac && id === "" ? "QueryDesk" : title);
        entry.title = title;
      }
      await entry.item.setChecked(checked);
    }
    const currentOrder = [...windowTabs.keys()];
    if (!mac && next.workspaceTabs.some(({ id }, index) => currentOrder[index] !== id)) {
      // Reattach only workspace entries, leaving system-managed items in place.
      for (const { id } of next.workspaceTabs) {
        const entry = windowTabs.get(id);
        if (!entry) continue;
        await windowMenu.remove(entry.item);
        await windowMenu.append(entry.item);
        windowTabs.delete(id);
        windowTabs.set(id, entry);
      }
    }
    const enabled = next.workspaceTabs.length > 1;
    await previousTab.setEnabled(enabled);
    await nextTab.setEnabled(enabled);
  }
  if (mac) {
    const initialItems = [];
    for (const { id, title } of state.workspaceTabs) {
      const item = await createWindowTab(id, title, state.activeTab);
      windowTabs.set(id, { item, title });
      initialItems.push(item);
    }
    await windowMenu.close();
    windowMenu = await createWindowMenu(initialItems);
  } else {
    await updateWindowTabs(state);
  }
  const helpMenu = await Submenu.new({
    text: label("Help", "帮助"),
    items: [
      ...(!mac ? [about] : []),
      {
        id: "feedback",
        text: label("Provide QueryDesk Feedback…", "提供 QueryDesk 反馈…"),
        enabled: false,
      },
    ],
  });
  const menuItems: NonNullable<NonNullable<Parameters<typeof Menu.new>[0]>["items"]> = [
      ...(mac
        ? [
            {
              text: "QueryDesk",
              items: [
                about,
                separator,
                settings,
                separator,
                {
                  id: "updates",
                  text: label("Check for Updates…", "检查更新…"),
                  enabled: false,
                },
                separator,
                { item: "Services", text: label("Services", "服务") } as const,
                separator,
                {
                  item: "Hide",
                  text: label("Hide QueryDesk", "隐藏 QueryDesk"),
                } as const,
                {
                  item: "HideOthers",
                  text: label("Hide Others", "隐藏其他应用"),
                } as const,
                {
                  item: "ShowAll",
                  text: label("Show All", "全部显示"),
                } as const,
                separator,
                {
                  item: "Quit",
                  text: label("Quit QueryDesk", "退出 QueryDesk"),
                } as const,
              ],
            },
          ]
        : []),
      {
        text: label("File", "文件"),
        items: [
          command("connection", "New Connection…", "新建连接…"),
          command("query", "New Query", "新建查询", "CmdOrCtrl+N"),
          ...(!mac ? [separator, settings] : []),
        ],
      },
      {
        text: label("Edit", "编辑"),
        items: [
          ...(mac
            ? [
                { item: "Undo", text: label("Undo", "撤销") } as const,
                { item: "Redo", text: label("Redo", "重做") } as const,
                separator,
              ]
            : []),
          { item: "Cut", text: label("Cut", "剪切") },
          { item: "Copy", text: label("Copy", "复制") },
          { item: "Paste", text: label("Paste", "粘贴") },
          { item: "SelectAll", text: label("Select All", "全选") },
        ],
      },
      {
        text: label("View", "查看"),
        items: [
          {
            text: label("Navigation Pane", "导航窗格"),
            items: [navigationPane],
          },
          {
            text: label("Information Pane", "信息窗格"),
            items: [informationPane],
          },
          separator,
          detailedInfo,
          { id: "er-diagram", text: label("ER Diagram", "ER 图"), enabled: false },
          separator,
          objectGroups,
          { id: "select-columns", text: label("Select Columns…", "选择列…"), enabled: false },
          separator,
          { id: "show-hidden-items", text: label("Show Hidden Items", "显示隐藏的项目"), enabled: false },
          { id: "show-config-files", text: label("Show Configuration Files", "显示表配置文件"), enabled: false },
          separator,
          statusBar,
          toolbar,
          separator,
          ...(mac ? [{ item: "Fullscreen", text: label("Enter Full Screen", "进入全屏") } as const] : []),
        ],
      },
      {
        text: label("Table", "表"),
        items: [
          command("objects", "Show Objects", "显示对象"),
          command("refresh", "Refresh Objects", "刷新对象", "CmdOrCtrl+R"),
          separator,
          command("tables", "Tables", "表"),
          command("views", "Views", "视图"),
          command("queries", "Saved Queries", "已保存的查询"),
        ],
      },
      {
        text: label("Favorites", "收藏夹"),
        items: [
          command(
            "toggle-favorite",
            "Add or Remove Connection Favorite",
            "添加或移除连接收藏",
          ),
          command(
            "select-favorite",
            "Show or Hide Favorites Only",
            "切换仅显示收藏",
          ),
        ],
      },
      {
        text: label("Tools", "工具"),
        items: [
          { id: "data-transfer", text: label("Data Transfer…", "数据传输…"), enabled: false },
          { id: "data-generation", text: label("Data Generation…", "数据生成…"), enabled: false },
          { id: "data-dictionary", text: label("Data Dictionary…", "数据字典…"), enabled: false },
          { id: "data-sync", text: label("Data Synchronization…", "数据同步…"), enabled: false },
          { id: "structure-sync", text: label("Structure Synchronization…", "结构同步…"), enabled: false },
          { id: "command-line", text: label("Command Line Interface…", "命令列界面…"), enabled: false },
          {
            text: label("Server Monitoring", "服务器监控"),
            items: [
              { id: "server-monitor", text: label("Monitor…", "监控…"), enabled: false },
              { id: "server-processes", text: label("Processes…", "进程…"), enabled: false },
            ],
          },
          { id: "find-in-database", text: label("Find in Database or Schema…", "在数据库或模式中查找…"), enabled: false },
          separator,
          command("history-log", "History Log", "历史日志", "Shift+CmdOrCtrl+H"),
        ],
      },
  ];
  const windowMenuPosition = menuItems.length;
  const menu = await Menu.new({ items: [...menuItems, windowMenu, helpMenu] });
  const previous = linux
    ? await menu.setAsWindowMenu()
    : await menu.setAsAppMenu();
  if (mac) {
    await windowMenu.setAsWindowsMenuForNSApp();
    await helpMenu.setAsHelpMenuForNSApp();
  }
  await previous?.close();
  return {
    /** Refresh native check marks and toolbar wording after a display option changes. */
    async update(next: DesktopMenuState) {
      const macMembershipChanged = mac && (windowTabs.size !== next.workspaceTabs.length ||
        next.workspaceTabs.some(({ id }) => !windowTabs.has(id)));
      if (macMembershipChanged) await replaceMacWindowMenu(menu, windowMenuPosition, next);
      await updateWindowTabs(next);
      await Promise.all([
        navigationPane.setChecked(next.navigationVisible),
        informationPane.setChecked(next.informationVisible),
        detailedInfo.setChecked(next.detailedInfoVisible),
        statusBar.setChecked(next.statusVisible),
        toolbar.setText(
          label(
            next.toolbarVisible ? "Hide Toolbar" : "Show Toolbar",
            next.toolbarVisible ? "隐藏工具栏" : "显示工具栏",
          ),
        ),
      ]);
    },
  };
}

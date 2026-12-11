import { Menu, Submenu, type MenuItemOptions } from "@tauri-apps/api/menu";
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
  | "details"
  | "history-log"
  | "object-groups"
  | "status-bar"
  | "toolbar";

/** Install native menu operations in the same top-level order as the macOS reference. */
export async function installDesktopMenu(
  locale: Locale,
  dispatch: (action: MenuAction) => void,
) {
  const mac = /Mac/.test(navigator.platform);
  const linux = /Linux/.test(navigator.platform);
  const label = (english: string, chinese: string) =>
    locale === "zh-CN" ? chinese : english;
  const command = (
    id: MenuAction,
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
  const about = {
    item: { About: null },
    text: label("About QueryDesk", "关于 QueryDesk"),
  } as const;
  const separator = { item: "Separator" } as const;
  const windowMenu = await Submenu.new({
    text: label("Window", "窗口"),
    items: linux
      ? []
      : [
          { item: "Minimize", text: label("Minimize", "最小化") },
          { item: "Maximize", text: label("Zoom", "缩放") },
          { item: "CloseWindow", text: label("Close Window", "关闭窗口") },
        ],
  });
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
  const menu = await Menu.new({
    items: [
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
            items: [command("navigation", "Show or Hide Navigation Pane", "显示或隐藏导航窗格")],
          },
          {
            text: label("Information Pane", "信息窗格"),
            items: [command("information", "Show or Hide Information Pane", "显示或隐藏信息窗格")],
          },
          separator,
          command("details", "Detailed Info", "详细信息"),
          { id: "er-diagram", text: label("ER Diagram", "ER 图"), enabled: false },
          separator,
          command("object-groups", "Hide Object Groups", "隐藏对象组"),
          { id: "select-columns", text: label("Select Columns…", "选择列…"), enabled: false },
          separator,
          { id: "show-hidden-items", text: label("Show Hidden Items", "显示隐藏的项目"), enabled: false },
          { id: "show-config-files", text: label("Show Configuration Files", "显示表配置文件"), enabled: false },
          separator,
          command("status-bar", "Show Status Bar", "显示状态栏"),
          command("toolbar", "Hide Toolbar", "隐藏工具栏"),
          { id: "focus-mode", text: label("Enter Focus Mode", "进入专注模式"), enabled: false },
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
          { text: label("Server Monitoring…", "服务器监控…"), enabled: false, items: [] },
          { id: "find-in-database", text: label("Find in Database or Schema…", "在数据库或模式中查找…"), enabled: false },
          separator,
          command("history-log", "History Log", "历史日志", "Shift+CmdOrCtrl+H"),
        ],
      },
      windowMenu,
      helpMenu,
    ],
  });
  const previous = linux
    ? await menu.setAsWindowMenu()
    : await menu.setAsAppMenu();
  if (mac) {
    await windowMenu.setAsWindowsMenuForNSApp();
    await helpMenu.setAsHelpMenuForNSApp();
  }
  await previous?.close();
  return menu;
}

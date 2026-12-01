# Mark for Herdr

Mark 是 Herdr 桌面端的 Over9k 插件。选中 Agent 回复中的文字即可收藏或添加备注，之后可以从当前 workspace 的右栏找回。

## 安装

需要 Herdr 桌面端、Over9k 布局和 Python 3。本项目在 macOS 的 Herdr 0.1.18 上验证过。在仓库根目录运行：

```sh
python3 install.py
```

安装脚本会把 Mark 加到 Over9k 的工具栏和右侧面板。打开 Over9k 布局后，**Mark** 位于 **To-do** 和 **Timeline** 之间。Herdr 运行时会热加载改动。重复运行同一个命令可以更新插件；自定义配置目录可以通过 `--app-home` 指定。

macOS 上，脚本会尝试用系统编译工具构建剪贴板辅助程序，用于识别 Codex 连续复制同一段文字的情况。

## 使用

- 拖选 Agent 回复，点「保存」或「备注」。
- Mark 面板显示当前 workspace 的收藏。点会话标题回到来源，长摘录可以展开。
- 新收藏默认进入「未分组」。可从保存提示或条目的「⋯」菜单移入分组。
- 删除单条后可以短暂撤销。删除分组会将其中的条目移回「未分组」。
- 对本机 Codex 会话，Mark 在能唯一匹配到源回复时恢复原始 Markdown。常规段落和列表里的粗体使用 Codex 同款粉色。

收藏保存在 Herdr 本机数据中。仓库包含插件、Over9k 接入代码和 macOS 辅助程序的源码。

# Mark for Herdr

把 Agent 回复里的结论和备注存进 Herdr，回到同一个 workspace 时从 **Mark** 侧栏找回。

![Herdr 左侧的 Agent 回复和保存浮层，右侧按任务归档的 Mark 收藏及备注](assets/readme/preview.png)

## 使用

- **收藏。** 拖选回复，点「保存」或「备注」。如果 Agent 接管了鼠标，可以按住 `Shift` 拖选。
- **回看。** 点 **To-do** 右侧的 **Mark**。长摘录可以展开，点会话标题可回到来源。
- **归组。** 用「移到…」归整同一任务的收藏。删除分组会把收藏移回「未分组」。

本机 Codex 摘录能唯一匹配到源回复时，Mark 会还原源 Markdown。条目菜单里的「复制原文」可复制保存的内容。

## 安装

需要 Herdr 桌面端、Over9k 布局和 Python 3。

```sh
git clone https://github.com/oppenheimor/herdr-mark.git
cd herdr-mark
python3 install.py
```

更新时先运行 `git pull --ff-only`，再运行安装命令。自定义配置目录可用 `--app-home /path/to/herdr-app` 指定。

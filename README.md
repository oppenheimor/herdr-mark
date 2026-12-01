# Mark for Herdr

在 Herdr 里选中 Agent 回复中的一段话，把结论和自己的备注一起存下来。下次打开同一个 workspace，点 **Mark** 就能从右栏找回。

![Herdr 中选区旁的保存和备注按钮，以及右栏的 Mark 收藏、备注和分组](assets/readme/preview.png)

## 怎么用

1. **选中并保存。** 拖选 Agent 回复，点「保存」直接收藏，或点「备注」补一句提醒。比如把「先跑 pnpm test」存下来，备注「合并前复查登录回跳」。
2. **回到右栏找。** 点 **To-do** 右侧的 **Mark**，查看当前 workspace 的所有收藏。展开长摘录，或点条目下方的会话标题回到来源。
3. **把同一个任务的结论放在一起。** 收藏默认进入「未分组」。点「移到…」即可新建分组或移入现有分组。单条删除后可撤销，删除分组会把组内收藏移回「未分组」。

## 安装

先在 Herdr 桌面端装好 **Over9k** 布局，并确保可运行 Python 3。已在 **macOS · Herdr 0.1.18** 上验证。

```sh
git clone https://github.com/oppenheimor/herdr-mark.git
cd herdr-mark
python3 install.py
```

打开 Over9k 布局，顶部工具栏会出现 **Mark**。已经打开 Herdr 时，改动会热加载。

更新时在仓库内运行 `git pull --ff-only`，再运行 `python3 install.py`。使用自定义 Herdr 配置目录时，加上 `--app-home /path/to/herdr-app`。

## 使用细节

- **Markdown。** 对本机 Codex 会话，Mark 能唯一匹配到源回复时，会补回复制时丢失的粗体、代码块等标记。条目的「⋯ → 复制原文」可复制保存的内容。
- **选区。** 如果 Agent 把鼠标事件留给自己的界面，可按住 `Shift` 拖选，使用 Herdr 的终端选区。在 macOS 上，若要识别 Codex 连续复制同一段文字，安装时需要可用的 Clang。
- **收藏归属。** 收藏按 Herdr workspace 存在本机。切换 workspace 时，右栏显示该 workspace 的收藏。

# Codex 界面优化器

给 **Codex 桌面版**（macOS）的输入框底栏加几个常用按钮，并把技能列表自动翻译成中文。

![底栏效果](docs/toolbar.png)

## 功能

- **状态**：打开原生的「状态」卡片，再点一次关闭。卡片里的会话 ID 和聊天 ID 默认隐藏，只保留上下文用量和每周限额。
- **目标**：点一下进入目标模式，按钮变成蓝色高亮；再点一次退出（悬停时图标变成 ×）。每次切换都会弹出提示。
- **计划**：插入「计划」技能，效果和在 `/` 菜单里选「计划」一样。
- **技能 ▾**：可搜索的技能下拉菜单，中英文都能搜，支持上下键加回车选择。技能按「最近使用 / 我的技能 / 各插件 / 内置」分组，选中后插入原生的技能标签。
- **自动汉化**：技能名称和说明交给本机的 `codex` 命令行翻译成中文，结果缓存在本地，以后只翻译新出现的技能。
- **底栏设置**：点底栏最右边的 logo 打开设置面板，可以添加、删减按钮和调整顺序。`/` 菜单里的命令（压缩、侧边、重命名、新聊天、模型……）都能加到底栏上，「技能 ▾」也可以挪位置或去掉。按钮多到放不下时，会自动收成只显示图标。
- **自定义 logo**：在设置面板里点「更换图片…」，选一张 PNG、JPG、GIF、WebP 或 SVG，就会替换底栏上的 logo；点「恢复默认」换回来。
- **不会弄丢草稿**：输入框里有草稿时点按钮，会先保存草稿，执行完再原样放回。
- **自动生效**：登录后在后台运行。不管从哪里打开 Codex，都会自动带上所需的启动参数。

所有按钮都调用 Codex 原生的 `/` 和 `$` 菜单来完成操作，行为和手动操作完全一致，也会跟着 Codex 一起更新。

## 工作原理

Codex 官方插件可以提供技能、工具和侧边视图，但改不了输入框底栏；应用本身有代码签名和完整性校验，也不能直接修改。

本项目的做法是：

1. 让 Codex 带本机调试端口启动（`--remote-debugging-port`，只监听 127.0.0.1）。
2. 后台常驻一个 Node.js 小程序，通过 Chrome 调试协议连接 Codex 的每个窗口，把 `src/inject.js` 注入界面。
3. 注入的脚本在底栏加按钮。点击按钮时，脚本在隐藏状态下打开原生菜单，选中对应的项目。

整个过程**不修改任何应用文件**，Codex 自动更新不受影响。停掉后台程序，界面就恢复原样。

## 环境要求

- macOS，已安装 Codex 桌面版
- Node.js 22 或更高版本
- Codex 命令行（`codex`），用于翻译技能；没有也能用，只是技能保持英文

## 安装

```bash
git clone https://github.com/LUAJING/codex-ui-optimizer.git
cd codex-ui-optimizer
bin/codex-ui install
```

`install` 做了两件事：

- 把后台程序加入登录项，以后开机自动运行，异常退出也会自动重启。
- 生成一个可选的启动器 `~/Applications/Codex 界面优化器.app`。

安装完成后，**退出 Codex 再重新打开一次**就能看到底栏按钮。之后正常使用即可：Codex 每次刚启动时如果没带调试端口，后台程序会自动帮它带上端口重开（刚启动时还没有任务，不会打断工作）。开机后，后台程序也会自动打开 Codex。

第一次打开「技能 ▾」时会在后台翻译技能列表，大约一到两分钟完成，完成前先显示英文。

## 命令

```bash
bin/codex-ui start            # 带调试端口打开 Codex，并启动后台程序（不装登录项时用）
bin/codex-ui start --restart  # Codex 已经开着但没带端口时，先退出再重开（会中断正在进行的任务）
bin/codex-ui status           # 查看运行状态
bin/codex-ui log [行数]       # 查看日志
bin/codex-ui stop             # 停止并从界面移除
bin/codex-ui uninstall        # 取消开机自动运行，删除启动器
```

## 配置

### 在界面里设置

点底栏最右边的 logo：

![底栏设置面板](docs/settings.png)

- **已添加**：底栏上现有的按钮，从上到下就是从左到右的顺序。用 ˄ ˅ 调整位置，用 — 移除。
- **可添加**：点 ＋ 加到底栏最后。默认只列常用的几个，点「显示「/」菜单里的全部命令」会列出当前 Codex 的全部命令。「永久删除聊天」这类不可撤销的命令不会列出来。
- **Logo**：换成自己的图片。图片会裁成正方形、缩到 64×64 后保存。
- **恢复默认**：按钮恢复成「状态、目标、计划、技能 ▾」。

这些设置保存在 `~/.codex-ui-optimizer/ui.json`，所有 Codex 窗口同步生效，不用重启。

### 配置文件

其它选项在 `~/.codex-ui-optimizer/config.json` 里改（都是可选的），改完运行 `bin/codex-ui stop` 再 `bin/codex-ui install` 生效：

```json
{
  "buttons": ["status", "goal", "plan-mode"],
  "skillButton": true,
  "hideStatusIds": true,
  "translate": true,
  "autoRelaunch": true,
  "openAtLogin": true,
  "port": 9339
}
```

| 配置项 | 说明 |
| --- | --- |
| `buttons` | 默认的底栏按钮，例如 `compact`（压缩）、`side`（侧边）、`rename`（重命名）。也可以写成 `{"id": "compact", "label": "压缩上下文"}` 来自定义文字。在界面里改过设置后，以界面设置（`ui.json`）为准 |
| `skillButton` | 默认是否显示「技能 ▾」，同上 |
| `hideStatusIds` | 默认是否在状态卡片里隐藏会话 ID 和聊天 ID，同上 |
| `translate` | 是否自动翻译技能 |
| `model` / `reasoningEffort` | 翻译用的模型和推理强度，默认使用 Codex 默认模型、`low` |
| `autoRelaunch` | Codex 刚启动且没带端口时，是否自动带端口重开 |
| `autoRelaunchWindow` | 只对启动后多少秒内的 Codex 自动重开，默认 30 秒 |
| `openAtLogin` | 开机后是否自动打开 Codex |
| `port` | 调试端口 |
| `codexApp` | Codex 不在 `/Applications` 时，填 `.app` 的完整路径 |

**修改翻译**：对哪条翻译不满意，可以在 `~/.codex-ui-optimizer/overrides.json` 里按技能名覆盖：

```json
{ "tdd": { "n": "测试驱动开发", "d": "先写测试，再写实现" } }
```

## 注意事项

- **安全**：调试端口只监听本机，网页无法连接，但本机上的其它程序可以通过它控制 Codex。如果介意，运行 `bin/codex-ui uninstall` 后再正常重开 Codex，端口就关闭了。
- **翻译费用**：汉化通过 `codex exec` 调用模型，消耗你账号的额度。首次大约十次调用（视技能数量而定），之后只翻译新增的技能。设置 `"translate": false` 可以关闭。
- **兼容性**：在 Codex 桌面版 26.1215 上开发和测试。按钮依赖输入框上的 `data-composer-*` 等结构标记，如果某次 Codex 更新后按钮不见了或点了没反应，请用 `bin/codex-ui log` 查看日志并提 issue。
- 原生的 `/` 菜单保持不变，同样的命令在两个地方都能用。

## 目录结构

| 文件 | 作用 |
| --- | --- |
| `src/inject.js` | 注入界面的脚本：底栏按钮、技能面板、底栏设置面板、状态卡片处理、草稿保护 |
| `src/companion.mjs` | 后台程序：连接 Codex 窗口并注入脚本，处理翻译请求，保存界面设置，自动带端口启动 Codex |
| `src/translate.mjs` | 调用 `codex exec` 批量翻译，带本地缓存 |
| `bin/codex-ui` | 安装、启动、停止、卸载 |

本地数据（翻译缓存、日志、配置、界面设置）都在 `~/.codex-ui-optimizer/`，不会写进仓库。

## 许可证

[MIT](LICENSE)

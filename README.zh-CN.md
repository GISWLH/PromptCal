<p align="center">
  <img src=".github/assets/header.png" alt="PromptCal：放在桌面上的一张纸日历，你可以直接跟它说话。" width="100%">
</p>

<p align="center">
  <a href="https://github.com/GISWLH/PromptCal/releases/latest"><img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD-macOS%20%C2%B7%20Windows-1d1a17?style=for-the-badge&labelColor=ffc21a" alt="下载 macOS 和 Windows 版"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/v0.5-Skills-2b50ff?style=flat-square" alt="版本 0.5 技能">
  <img src="https://img.shields.io/badge/Tauri-2-ffc21a?style=flat-square&logo=tauri&logoColor=1d1a17" alt="Tauri 2">
  <img src="https://img.shields.io/badge/server-Node%2024%2C%20zero%20deps-00a88f?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 24 服务端，零依赖">
  <img src="https://img.shields.io/badge/AI-any%20OpenAI--compatible%20model-ff4f9a?style=flat-square" alt="支持任意 OpenAI 兼容模型">
  <a href="https://github.com/GISWLH/PromptCal/stargazers"><img src="https://img.shields.io/github/stars/GISWLH/PromptCal?style=flat-square&color=1d1a17&label=stars" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="#功能"><b>功能</b></a> &nbsp;·&nbsp;
  <a href="#安装"><b>安装</b></a> &nbsp;·&nbsp;
  <a href="#跟它说话"><b>AI 助手</b></a> &nbsp;·&nbsp;
  <a href="#技能读懂你分享的链接"><b>技能</b></a> &nbsp;·&nbsp;
  <a href="#自建服务端"><b>自建服务端</b></a> &nbsp;·&nbsp;
  <a href="#同步"><b>同步</b></a> &nbsp;·&nbsp;
  <a href="#快捷键"><b>快捷键</b></a> &nbsp;·&nbsp;
  <a href="README.md"><b>English</b></a>
</p>

<br>

PromptCal 是一个**长在桌面上**的日历：一张纸，边缘是撕开的毛边，描着两道手绘墨线，背后还探出一小轮太阳。想加日程时，像说话一样打字就行，比如 `明天下午3点和老王开会`，AI 助手会把它写到纸上。

你的日程、待办和随手记都存在**你自己的服务器**上，而不是别人的云里。它和 Google 日历双向同步，Inbox 还会和 Obsidian 仓库里的一篇笔记保持一致。

<p align="center">
  <img src=".github/assets/hero.webp" alt="PromptCal 周视图浮在桌面上：左边是 Inbox，右边是待办，底部的 AI 输入框刚确认了一个午饭" width="100%">
</p>

## 功能

<table>
  <tr>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-desk.png" width="84" alt=""><br>
      <b>长在桌面上</b><br>
      无边框的纸张小部件：可以沉在所有窗口后面、浮在最上层，或者当普通窗口用。有托盘图标，能开机自启，记得你上次把它放在哪。
    </td>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-talk.png" width="84" alt=""><br>
      <b>说一句就行</b><br>
      接入任何支持工具调用的 OpenAI 兼容模型。它能新建、移动、删除日程和待办，帮你找空闲时间；"下周五"这类说法按你的时区理解。
    </td>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-sync.png" width="84" alt=""><br>
      <b>Google 双向同步</b><br>
      增量同步，覆盖你所有的 Google 日历，包括重复日程；两边都改了时，保留较新的那次修改。另有只读 ICS 订阅，给其他日历 App 用。
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src=".github/assets/spot-inbox.png" width="84" alt=""><br>
      <b>Inbox ↔ Obsidian</b><br>
      随手记下想法和链接，Inbox 与仓库里的一篇笔记双向同步。把条目拖到日历上，它就变成一条待办。
    </td>
    <td valign="top">
      <img src=".github/assets/spot-inks.png" width="84" alt=""><br>
      <b>五种油墨，明暗两套</b><br>
      Riso、Bauhaus、Matisse、Pastel、Ink & seal。会呼吸的等高线、墨水涟漪、翻页撕纸动效。动效可调成"舒缓"或"关闭"，也会跟随系统的减弱动态效果设置。
    </td>
    <td valign="top">
      <img src=".github/assets/spot-keys.png" width="84" alt=""><br>
      <b>键盘优先</b><br>
      <kbd>⌘</kbd><kbd>K</kbd> 搜索日程、待办和 Inbox；还能跳到 <code>1/5</code>、<code>3月</code>、<code>明天</code>、<code>+10</code> 这样的日期，运行任意命令，或者把这句话交给 AI。
    </td>
  </tr>
</table>

### 五种油墨，明暗两套

<p align="center">
  <img src=".github/assets/palettes.webp" alt="同一个月份的五种配色：Riso、Bauhaus、Matisse、Pastel、Ink & seal" width="100%">
</p>

<p align="center">
  <img src=".github/assets/hero-dark.webp" alt="深色模式下的 PromptCal，放在暖色壁纸上" width="86%">
</p>

### 一个输入框搞定一切

<p align="center">
  <img src=".github/assets/command-palette.webp" alt="命令面板搜到了 Lunch with Mia，并提供交给 AI 的选项" width="72%">
</p>

<details>
<summary><b>全部功能细节</b></summary>
<br>

- **桌面小部件。** 无边框，有浅色和深色主题。窗口可以沉在桌面（所有窗口之后）、当普通窗口，或者置顶。纸张默认比较不透明，花哨的壁纸也透不过来（设置 → 外观 → *纸张浓度*）；也可以选 *薄纱*（半透明）或 *无底*（不要纸）。
- **日历。** 月、周、日、日程列表、年五种视图。点击或拖选一段时间新建日程，拖动可以移动，拉伸可以改时长。日程可以是全天或重复（每天、每周、每月、每年），可以上色，并归到不同的日历里。
- **待办。** 侧栏分为已逾期、今天、即将到来、无日期，可设优先级。把待办拖到日历上就排进了日程；有截止日期的待办会带着勾选框出现在日历上。
- **Inbox。** 放想法、文章和链接，留着以后处理。<kbd>Enter</kbd> 记下一行，双击编辑，链接在浏览器里打开。拖到日历上（或按 →）就变成待办。
- **Obsidian。** Inbox 与仓库里的一篇笔记（默认 `00 - Inbox.md`）双向同步。每条都是一行任务，末尾带一个隐藏的 `%%pc:id%%` 标记，所以在两边新增、修改、勾选、删除都可以。两边同时改时以笔记为准。同一时间只有一台设备写这篇笔记（服务端租约，2 分钟后自动切换）。仓库位置从 Obsidian 自己的配置里读取。
- **AI 助手。** 支持任何带工具调用的 OpenAI 兼容接口：DeepSeek、OpenAI、OpenRouter、NewAPI。可以列出、搜索、新建、修改、删除日程和待办，以及找空闲时间。API Key 只存在你的服务器上。
- **技能（读链接）。** AI 能读你分享的链接：微信公众号、知乎、小红书、X 推文和任意公开网页。每条链接都会以 `[简洁标题](链接) — 一句话摘要` 存进 Inbox，并在回复里列出要点。直接粘贴进 Inbox 或写进 Obsidian 笔记的裸链接，也会在后台同样总结；鼠标悬停可看要点。
- **美术。** 一张边缘毛糙、描着两道手绘墨线的纸；纸上叠着彼此套印的孔版（Riso）色块。衬线数字（Instrument Serif）、今天被笔圈起来、当前视图上有荧光笔痕迹，日程标签印得略微错位。
- **动效。** 随指针弯曲、点击会泛起涟漪的等高线（WebGL），漂浮的墨点，纸张层之间的视差，切换月份或周时的撕页翻页，勾掉待办时的纸屑。可选 *完整*、*舒缓*、*关闭*。使用时约 30 fps，空闲时降到偶尔一帧；空闲 3 分钟或窗口隐藏时完全停下。
- **小细节。** 悬停卡片显示日程的时间、地点、所属日历和备注。顶栏的 *now* 小圆环随一天过去慢慢填满，旁边写着现在和接下来的安排。专注模式，周一或周日作为一周开始，周数显示。*重新构图* 会换一种画面布局。

</details>

## 安装

PromptCal 分两部分：桌面 App，和它连接的一个小服务端。数据存在服务端，所以连上同一个服务端的设备看到的是同一份日历。先把服务端搭好（[见下文](#自建服务端)），它会生成一个 `connection.json`，在每台设备上导入即可。

### macOS（Apple 芯片）

1. 从 [Releases](https://github.com/GISWLH/PromptCal/releases/latest) 下载 `PromptCal_*_aarch64.dmg`，把 PromptCal 拖进"应用程序"。
2. App 是临时签名（ad-hoc），第一次打开需要**右键 → 打开**。或者运行：
   ```bash
   xattr -dr com.apple.quarantine /Applications/PromptCal.app
   ```
3. 打开**设置 → 服务器**，导入 `connection.json`；或者把文件复制到 `~/Library/Application Support/app.promptcal.desktop/connection.json`。

### Windows 10 / 11

从 [Releases](https://github.com/GISWLH/PromptCal/releases/latest) 下载并运行 `PromptCal_*_x64-setup.exe`，然后在**设置 → 服务器**导入 `connection.json`；或者把文件复制到 `%APPDATA%\app.promptcal.desktop\connection.json`。

### 从源码构建

```bash
cd desktop
npm install
npm run tauri dev      # 开发模式运行
npm run tauri build    # 为当前这台机器打包
```

正式版由 GitHub Actions（[`build.yml`](.github/workflows/build.yml)）构建：推送一个 `vX.Y.Z` 标签就会发布带 macOS `.dmg` 和 Windows 安装包的 Release；也可以手动运行这个工作流，从运行记录里下载文件。

## 跟它说话

打开**设置 → AI 助手**，填入 Base URL（例如 `https://api.deepseek.com`）、API Key 和模型（`deepseek-chat`、`deepseek-v4-flash` 等），点**测试**。Key 只保存在你的服务器上，不会存在设备里。然后直接打字：

| 你输入 | PromptCal 会 |
| --- | --- |
| `明天下午3点和老王开会一小时，在302会议室` | 明天 15:00 加一个一小时的会，地点 302 会议室 |
| `把下周的健身全部推迟一小时` | 把下周所有健身往后挪一小时 |
| `添加待办：周五前提交报告` | 新建一条周五截止的待办 |
| `https://mp.weixin.qq.com/s/… 加一下inbox` | 读完文章，把 *[简洁标题](链接) — 一句话摘要* 存进 Inbox，并在回复里列出要点 |
| *（粘贴一篇文章或帖子）* `总结一下` | 起标题、写摘要，并存进 Inbox |
| `lunch w/ Mia fri 1pm` | 本周五 13:00–14:00 加上 *Lunch with Mia* |
| `What's on Friday? Find me two free hours next week.` | 读你的日历，给出空闲时段 |

## 技能：读懂你分享的链接

在 AI 输入框里发一个链接、粘贴到 Inbox，或写进 Obsidian 笔记都行。你的服务器会用对应的*技能*读取页面，然后 AI 写一个说清"这到底是什么"的标题（而不是原来的标题党）、一句话摘要和 3–5 条要点。在**设置 → 技能**里可以开关各个技能、填登录 cookie，还能试读任意链接。

| 技能 | 能读 | 登录 |
| --- | --- | --- |
| 微信公众号 | `mp.weixin.qq.com` 文章 | 不需要 |
| 知乎 | 专栏、回答、问题、想法 | 想法公开可读，其余需要你的 cookie |
| 小红书 | `xhslink.com` / `xiaohongshu.com` 分享链接里的笔记 | 多数笔记需要你的 cookie |
| X（推特） | 推文、引用和 X 长文（Articles），经公开的 [FxTwitter](https://github.com/FixTweet/FxTwitter) API 读取（X 的嵌入接口兜底） | 不需要 |
| 网页 | 其他公开网页：博客、新闻、文档、GitHub、arXiv（PDF 链接会转到摘要页） | 不需要 |

- **Cookie。** 知乎和小红书会拦截未登录的访问。在浏览器里登录网站，按 F12 打开**网络 (Network)**，刷新；点该网站的第一个请求，把完整的 `Cookie` 请求头复制到对应技能的输入框。cookie 只存在你的服务器上，不会回传到任何设备，也只发给对应网站。它等同于登录状态，请像密码一样保管。
- **自动总结。** 新加入 Inbox 的裸链接会先显示*阅读中…*，然后变成带标题的一行，语言跟随应用。读不了的页面会显示 ⚠ 说明原因，点一下重试；任何链接上的 ✦ 按钮都可以重新总结。自动总结可以关闭。
- **安全。** 页面由你的服务器抓取，不会访问内网或本机地址。AI 只把页面内容当作待总结的材料，不会执行其中的指令。

## 自建服务端

```
desktop/   Tauri 2 App（Rust + TypeScript + FullCalendar）：纸张小部件
server/    Node 24 服务，零 npm 依赖（node:sqlite）：REST API、AI 助手、Google 同步、ICS 订阅
```

服务端跑在装有 Node 24 或更高版本的 Ubuntu 机器上；部署脚本通过 SSH 安装，需要那台机器的 root 权限。在你的电脑上运行：

```bash
bash server/deploy/deploy.sh <ssh-host> <public-ip> 8790   # 可重复执行，更新也用它
```

想不带参数运行的话，把 `SSH_HOST` 和 `PUBLIC_HOST` 写进 `server/deploy/.env`。这个文件已被 git 忽略。

安装脚本会：

- 创建 `promptcal` 系统用户，以及一个带沙箱、会自动重启的 systemd 服务 `promptcal.service`。
- 代码放在 `/opt/promptcal`，数据放在 `/var/lib/promptcal`：SQLite，每天备份一次，保留 14 天。密钥放在 `/etc/promptcal/env`。
- 在 8790 端口提供 HTTPS，证书来自服务器上生成的**私有 CA**。桌面 App 只信任这个 CA，不信任任何公共 CA；每个请求还需要 Bearer Token。
- 添加一条放行 `8790/tcp` 的 UFW 规则。

部署脚本会生成 `deploy-out/connection.json`，里面有服务器地址、Token 和 CA。它已被 git 忽略：请妥善保管，并在每台设备上导入同一个文件。查看日志：`ssh <ssh-host> journalctl -u promptcal -f`。

**本地开发：** 在 `server/.env` 里写上 `API_TOKEN=...`（可选 `LLM_*`），然后运行 `npm run dev`，会在 8790 端口启动普通 HTTP。`npm test` 运行测试，其中同步引擎是对着模拟的 Google API 测的。

## 同步

### Google 日历

一次性设置：

1. 在 [Google Cloud 控制台](https://console.cloud.google.com/) 新建项目，启用 **Google Calendar API**。
2. 在 **APIs & Services → OAuth consent screen** 选择 *External*，把自己加为**测试用户**。把应用发布为"In production"后，刷新令牌就不会在 7 天后过期。
3. 在 **Credentials → Create credentials → OAuth client ID** 选择 **Desktop app**。
4. 在 PromptCal 打开**设置 → 同步**，粘贴 Client ID 和 Secret，保存后点**连接 Google 账号**，在浏览器里授权。

第一次连接时，本地日历会关联到你的 Google 主日历，并把已有日程上传。你的其他 Google 日历会自动加进来；只读日历（比如节假日）能看不能改。每 2 分钟同步一次，任何改动后几秒钟也会同步。

### Obsidian

打开**设置 → Obsidian**，选择你的仓库。之后 Inbox 会镜像其中一篇笔记（默认 `00 - Inbox.md`），两边的修改会互相同步。

<details>
<summary><b>手机和其他日历 App</b></summary>
<br>

三星日历原生支持 Google 日历并可双向编辑。在手机上打开**设置 → 账户**，添加 Google 账号并开启日历同步；然后在三星日历里打开 **☰ → 管理日历**，打开 Google 日历。在手机上做的修改会同步到 Google，PromptCal 下次同步时就能看到。

如果不想用 Google，**设置 → 同步**里有一个只读 ICS 订阅地址，任何日历 App 都能订阅。

</details>

## 快捷键

| 按键 | 作用 | 按键 | 作用 |
| --- | --- | --- | --- |
| <kbd>N</kbd> | 新建日程 | <kbd>⌘/Ctrl</kbd> <kbd>K</kbd> 或 <kbd>K</kbd> | 搜索和命令 |
| <kbd>T</kbd> | 回到今天 | <kbd>I</kbd> | 显示 / 隐藏 Inbox |
| <kbd>←</kbd> <kbd>→</kbd> | 上一页 / 下一页 | <kbd>L</kbd> | 显示 / 隐藏待办 |
| <kbd>1</kbd>–<kbd>5</kbd> | 月、周、日、日程列表、年 | <kbd>F</kbd> | 专注模式 |
| <kbd>/</kbd> | 和 AI 说话 | <kbd>?</kbd> | 全部快捷键 |

<br>

<p align="center">
  <img src=".github/assets/logo.svg" width="76" alt="PromptCal 标志"><br>
  <sub>用几种油墨，印在桌面上的一张纸。<br>如果 PromptCal 让你的日子安静了一点，点个 ⭐ 能让更多人看到它。</sub>
</p>

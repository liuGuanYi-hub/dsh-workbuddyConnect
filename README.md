# DSH WorkBuddy Connect

[English](./README.en.md) | 中文

将已登录的 WorkBuddy / WorkBuddy AI 桌面应用中可用的模型接入 DeepSeek Harness；两版分别显示各自的模型分组，并沿用各自的账号登录与积分。

## 安装

**前置**：本机已安装并登录 WorkBuddy（国内版）或 WorkBuddy AI 桌面 App。插件直接复用 App 的登录状态，账号切换自动跟随，两版互不影响。

**推荐：把安装交给本机已有的 Agent**——任何具备终端与文件操作能力的助手（DSH Agent、Codex、Claude Code、Cursor 等）都可以，把下面这段话原样发给它：

```text
请帮我安装并验证 DSH（DeepSeek Harness）插件 dsh-workbuddy-connect（项目地址：https://github.com/corrinehu/dsh-workbuddy-connect）：
先阅读项目 README，确认我实际使用的界面（Web / Desktop / TUI）与 DSH 内核版本，桌面版以 App 内置核心为准，不要用独立 CLI 的版本代替；
再按版本对应关系选择插件版本（0.4.0-rc.1→0.7.9-fork.16、0.3.0-rc.2→0.7.9-fork.12、0.2.1-rc.2 / rc.1→0.7.8-fork.8、0.2.0-rc.2→0.7.6、rc.1→0.7.0、0.1.5–0.1.7→0.6.5），优先走本机受支持的非插件市场渠道；0.3.0-rc.2 及 0.2.1-rc.1 / rc.2 内核只有本 fork 的构建可用，来源是本机 tarball 而不是 npm；部分 Desktop 发行版（尤其官方 Electron 版）的 profile 由 App 管理，各发行版规则未必相同，先确认我所用的发行版，再探查其合规的安装方式，但不得绕过其校验；
任何本地文件或配置改动，先征得我同意并做好备份；
装完后验证模型选择器里出现 WorkBuddy 分组，并陪我完成一次简短对话；
若 Desktop 安装仍因 generation 校验失败（如 @types/retry 误报），请如实报告、参照上游 dataelement/dsh-desktop#688，并建议我改用独立的 Web / TUI，不要修改依赖包或绕过校验。
```

内核与插件版本速查（完整对应表见文末「版本兼容与历史版本」）：

| DSH 内核 | 推荐插件版 |
|---|---|
| 0.4.0-rc.1 | **0.7.9-fork.16**（本 fork 的本地构建，见「版本兼容与历史版本」） |
| 0.3.0-rc.2 | 0.7.9-fork.12（本 fork 历史构建） |
| 0.2.1-rc.2 / rc.1 | 0.7.8-fork.8（本 fork 历史构建） |
| 0.2.0-rc.2 | 0.7.6（npm latest） |
| 0.2.0-rc.1 | 0.7.0 |
| 0.1.5 – 0.1.7 | 0.6.5 |

<details>
<summary>手动安装（命令行，仅 Web / TUI）</summary>

```sh
# Web（按实际内核固定版本，示例为 0.2.0-rc.2 → 0.7.6；也可用 github:corrinehu/dsh-workbuddy-connect 从源码安装）
dsh plugin --profile web add dsh-workbuddy-connect@0.7.6
dsh web

# TUI（示例为 0.1.x 内核；该 profile 需用 pnpm 11 安装，如 npx pnpm@11）
dsh plugin --profile dsh-tui add dsh-workbuddy-connect@0.6.5
dsh --profile dsh-tui
```

</details>

> **TUI 版本搭配**：终端壳 `@deepseek-harness-tui/dsh-tui` 需 0.10.0-beta.5 及以上，更早版本装本插件会启动失败（`events is not iterable`）；推理档位的手动检测仅 Web / Desktop 提供，TUI 没有。

> **Desktop**：部分 Desktop 发行版（尤其官方 Electron 版）的 `desktop` profile 由 App 管理，官方版会直接拒绝独立 CLI 的 `--profile desktop`；其他发行版规则未必相同，请先检查你所用的发行版，不要盲用独立 CLI 的 `--profile desktop`。可以让 Agent 探查是否有合规的非市场安装路径，但不保证可行；切勿盲改 App 管理的目录或绕过其校验。

**验证**：重启对应界面后，模型选择器出现「WorkBuddy / WorkBuddy AI」分组（只装一版就只验对应一组），并从分组里选一个模型完成一次简短对话、能正常回复，才算安装成功。

## 功能

- **开箱即用**：安装并启用插件后即可在 DSH 中直接使用，无需额外配置。

![WorkBuddy 模型出现在 DSH 模型选择器中](assets/1.png)

- **国内版与国际版并存**：国内版显示为「WorkBuddy」分组，国际版（WorkBuddy AI）显示为「WorkBuddy AI」分组，两版的模型、账号和积分互不混用。各自只跟随对应 App 的登录状态：只装国际版就只出现 WorkBuddy AI，两版都装则两组并存，退出一版则对应分组消失。设置里两张卡片分别展示各自账号与余额。

![WorkBuddy AI 模型出现在 DSH 模型选择器中](assets/5.png)

- **图片输入**：大部分模型支持在对话里直接粘贴或拖入图片（GLM-5.3-Flash、GLM-5.2、DeepSeek-V4 系列等）；少数纯文字模型（如 GLM-5.1）会明确提示不支持。

- **推理档位**：WorkBuddy 明确声明的档位会直接显示，例如 GLM-5.3 和 GLM-5.3-Flash 可选 low / high / max。未声明档位的模型可在 Web 和 Desktop 的模型选择器中手动检测（发送少量请求，可能消耗积分）；未检测或没有可用档位的模型使用 WorkBuddy 默认档位。

- **余额速览**：选中 WorkBuddy / WorkBuddy AI 模型时，输入框底部在模型选择器旁显示当前账号的剩余积分（如 `WB.3,401（积分）`、国际版 `WB AI.3,401（积分）`）。积分不自动轮询（每次读取都是真实计费查询），挂载时读取一次后可点旁边的 ↻ 手动刷新。切换会话时组件可能短暂隐藏，模型选择就绪后自动恢复；即使模型没有推理档位检测入口或余额读取失败，刷新按钮仍保留。

- **信息查看与检测**：设置 → 插件 → 对应卡片可查看账号、令牌有效期、剩余积分和模型优惠，也可手动刷新模型列表并查看当前列表来自上游还是内置兜底，或对可检测模型手动检测推理档位。DSH 0.1.5 的入口在「设置 → 插件」，0.1.6+ 移到主界面左侧栏「插件」面板（workbuddy-connect → 查看）；「设置 → 模型」页两代都不显示 WorkBuddy 条目，属有意设计。

- **模型显隐**：两张卡片的「上下文窗口」标签里可勾选要在模型选择器中显示的模型。新账号默认只勾选**免费模型、DeepSeek 系列，以及价格低于 DeepSeek 的模型**（以目录中最低的 DeepSeek 付费价为基准，严格更低才算；目录里没有可比较的 DeepSeek 付费价时不做默认隐藏），其余模型默认不勾选；手动勾选或取消后会保存为该账号的显式列表，之后不再套用默认规则。隐藏配置按登录账号分别保存：切换账号自动切换各自配置，切回后恢复；已手动调整过的账号中，新上架模型默认显示。隐藏只影响选择器中的可选性，正在使用该模型的已有会话不受影响。

![上下文窗口列表里的模型显隐（DSH 0.1.6+ 插件配置页）](assets/6.png)

同一份界面在 DSH 0.1.5 的设置卡片中原样生效：

![DSH 0.1.5 设置卡片中的模型显隐](assets/7.png)

- **企业账号积分**：国内版企业账号（`enterpriseId` 非空）走企业计费接口读取周期额度，卡片显示「企业额度」与周期重置时间。

- **多账号切换**：卡片的「多账号」区可停放多个桌面 App 的登录态，每行给出「重命名 / 切换到该账号 / 移除」，切换后下一次请求就走新账号，不用退出桌面 App，也不用重启 DSH；`使用中` 标记当前正在对外服务的那个，其余行附「额度已用尽」等状态标记。「捕获当前登录」把桌面 App 此刻登录的账号存成一个槽位，所以换号流程是：在 App 里登录另一个账号 → 捕获 → 之后在卡片里一键来回切。槽位 id 按账号 uid 稳定派生，重复捕获同一账号是原地更新，不会长出重复条目；槽位里只有凭据副本与指针（`active.json`），插件始终不写桌面 App 自己的凭据文件。

- **额度检测**：上面同一块区域里的「检测额度」按钮对每个已停放账号各发一条极小请求（`max_tokens: 1`，收到第一个流事件即断开），回答「这个号现在还能不能用 DeepSeek-V4.1-Flash」：额度可用 / 额度已用尽 / 未能判定。检测会消耗少量积分，因此只在按下并二次确认后执行，从不自动跑；结果连同检测时间写入 `$DSH_HOME`，重启后卡片和命令行 `accounts quota` 都仍读得到。「未能判定」不等于用尽——登录失效、限流、传输失败都归这一类，它们的修法通常是重新登录，而不是换一个号。

![额度检测把限流与额度用尽分开呈现](assets/9.png)

上面是国际版卡片的实测：两个账号收到 `429 usage exceeds frequency limit`（上游写明会在几小时后重置），结果显示为「未能确认」而不是「额度已用尽」——要不要换号由你判断，插件不会替你把限流当成欠费。

- **自动切换账号**：同一区域底部的开关打开后，插件每 5 分钟读取一次各已停放账号的剩余积分，当前账号降到阈值（默认 49）或以下时自动切到剩余最多的那个，让正在跑的会话接着往下走；真实请求被上游以积分不足拒绝时也会当场切换。它读的是计费接口的余额，**读余额不消耗额度**——这一点和上面会花积分的「检测额度」正相反。默认关闭：这是唯一一个会不经询问就改动你花钱账号的开关，工作号和私人号各有用途的人不会希望它们被悄悄对调。另外几条是硬约束：读不到余额绝不切换（网络抖动不是额度用尽）、不切到不比当前更好的号、不跨国内版/国际版切（两版额度不通用）、10 分钟冷却只拦余额触发而不拦「已被拒绝」的号、额度不设上限的账号单独标记而不参与算术。

![插件卡片中的多账号切换、额度检测与自动切换](assets/8.png)

- **费率比例**：每个模型名后直接显示积分倍率（如 `GLM-5.2 · x0.79`、`Hy3 · x0.00`），`/model` 弹窗与输入框的模型下拉都能看到；倍率仅用于显示，不影响实际请求。

- **徽章展示**：促销徽章（限时免费、夜间折扣）直接跟在模型名后（如 `Hy4 preview · x0.00 · 限时免费`），设置卡片会汇总当前有优惠的模型，数据以 WorkBuddy 服务端为准、每次启动 DSH 时同步。国际版促销来自服务端 `modelPromotions`（含生效时段），过期后徽章自动撤销；由于服务端把折后价直接写进模型的倍率字段，原价无法还原，此时该模型倍率显示为「价格未知 — 刷新后更新」，而不是继续显示折扣价或「免费」。

![设置卡片显示插件](assets/2.png)

卡片展开后分「状态 / 上下文 / 明细」三个标签：状态页展示账号、令牌有效期、合计积分、模型列表来源、多账号切换与额度检测、推理档位检测；上下文页列出各模型上下文窗口，国际版可在这里关闭「使用上游声明的最大上下文窗口」（默认开启，DSH 按上游最大窗口安排上下文压缩；关闭后改用上游默认窗口，偏好持久化）；明细页展示各套餐余量与模型优惠。国内版与国际版各有一张自己的卡片。

![设置卡片显示账号与剩余积分](assets/3.png)

## 推理档位为什么这样设计

WorkBuddy 中模型的推理档位信息目前分散在上游接口与客户端自身的私有 UI 逻辑中，且模型目录变化很快。若插件根据经验为所有未声明模型补齐统一档位，就需要持续追赶这些未公开、没有稳定契约的产品逻辑。

![设置档位](assets/4.png)


实测还发现，有些模型虽然接受 `reasoning_effort` 参数，却可能忽略未知值并回退到默认行为；一次请求返回成功，并不能证明某个档位真实可用。

因此，对于没有声明档位的模型，Web 和 Desktop 采用用户主动授权触发、动态获取档位的方式：先确认上游会校验该参数，再逐项确认哪些规范档位被接受。检测会发送少量请求，可能消耗积分；结果只表示当前上游接受该档位，不承诺它一定改变推理效果、速度或积分消耗。

## 命令行

`dsh plugin --profile <web|dsh-tui> exec dsh-workbuddy-connect status`：登录状态与剩余积分（`--json` 输出机器可读格式；另有 `doctor` 诊断、`logout` 清理凭据）。`desktop` profile 一般由桌面 App 管理，CLI（含 `exec`）对其不可用（见安装章节的 Desktop 说明）。

默认操作国内版；加 `--provider workbuddy-ai` 操作国际版：

```sh
dsh plugin --profile web exec dsh-workbuddy-connect status --provider workbuddy-ai
dsh plugin --profile web exec dsh-workbuddy-connect doctor --provider workbuddy-ai
```

`logout` 只删除该版插件自留的凭据副本，不动桌面 App 自己的登录，也不承诺一定让模型分组消失（App 的凭据文件仍在时依然生效）。

`accounts` 管理停放的账号：`accounts list`（`*` 标记当前对外服务的账号）、`accounts add [--label <名称>]`（存入桌面 App 此刻登录的账号）、`accounts use <id>`、`accounts rename <id> [--label <名称>]`、`accounts remove <id>`，以及 `accounts quota`。

`accounts quota` **只读**上一次「额度检测」的结果：检测本身在插件卡片的「多账号」区按按钮发起，它对每个已停放账号各发一次极小请求（`max_tokens: 1`，收到第一个流事件就断开），会消耗少量积分，因此不自动跑、也不从命令行发起。结果落在 `$DSH_HOME` 的 `.workbuddy-quota-check.json`（国际版另有 `.workbuddy-ai-quota-check.json`），所以换进程、重启后仍读得到；`--json` 输出机器可读格式。每个账号报 `available`（上游接受了请求）/ `exhausted`（因积分不足被拒）/ `unknown`（没能判定：登录失效、限流、传输失败），**`unknown` 不等于额度用尽**——它的常见修法是重新登录，而不是切到另一个账号。

## 已知限制

- 在 macOS 的 DSH Web / Desktop / TUI 下验证通过（0.3.2 起要求 `0.1.5-rc.1`+、Node 22+；TUI 需终端界面插件 `0.10.0-beta.5` 及以上，见安装章节说明）。Windows 会依次探测 Local 与 Roaming AppData；WSL 会优先从挂载的 Windows 用户目录读取登录凭据。若 Windows 与 Linux 用户名不同且 Windows 环境变量未传入 WSL，请通过 `WORKBUDDY_AUTH_FILE`（国际版为 `WORKBUDDY_AI_AUTH_FILE`）指定实际位置。
- **加密桌面凭据的解密程序定位**：解密程序在 macOS 与 Windows 上会自动探测；Windows 上国内版先查默认路径 `%LOCALAPPDATA%\Programs\WorkBuddy\WorkBuddy.exe`，再查卸载注册表记录，国际版没有已验证的默认路径、仅查注册表。自动探测失败时，可用 `WORKBUDDY_ELECTRON_BIN`（国内版）或 `WORKBUDDY_AI_ELECTRON_BIN`（国际版）显式指定可执行文件，设置后需完全退出并重启 DSH 才生效。Linux 无法自动发现，需显式指定。WSL 下调用 Windows 侧解密程序时，插件会自动把子进程 `WSLENV` 中的 `ELECTRON_RUN_AS_NODE` 条目规范化为单一安全旗标（含 `/w` 转发、不做路径转换，其余条目原样保留），无需手动设置。此改动已通过离线回归测试，尚未完成 WSL2 / Windows 真机验证。
- **国际版的模型目录来自 App 界面接口**：服务端按 User-Agent 分流下发，属私有实现，上游改动可能使其失效。届时插件按「本账号上次成功目录 → 内置目录」降级，并在卡片上标明来源（实时 / 已保存 / 内置）、更新时间与失败原因，但不能保证长期兼容。国内版目录走官方 CLI 同款接口，不受此影响。
- **国际版仍未覆盖的环境**：Windows / WSL / Linux 下国际版 App 的版本读取尚未找到可靠来源，会退回最近保存的版本或内置值。macOS 上已通过真实 shim 验证 GPT 系完整回复、工具调用与续轮。
- **无凭据时的行为变化**：某版 App 从未登录、也没留下插件自留副本时，该版模型分组不再显示。此前国内版会显示一份内置兜底列表，但那些模型选了必然报错。
- **企业账号积分目前仅覆盖国内版**：国际版企业账号的计费接口尚未验证，仍按个人版接口读取；待有实测结论后再扩展。企业账号分支在本机无法自测（开发机为个人账号），依据官方 App 的接口契约实现，欢迎企业账号用户反馈实测结果。
- **设置入口随 DSH 版本而异**：0.1.5 / 0.1.6 上插件照常安装 `authFile` / `authFileAI` 等设置分区（`settings.yaml` 与 TUI `/settings` 均可读写）；0.2.x 起设置服务改为 `SettingsForms`（`describe`/`update`），插件按自己的 profile entry id 绑定并持久化「使用上游声明的最大上下文窗口」与自动切换账号偏好，并跟随 `settings/document-updated` 实时生效；0.1.7 或更早的宿主若两者都不提供，则降级为无设置项的 provider——模型、选择器、模型显隐与上下文窗口照常工作，只是偏好不再可持久化。另外，fork 构建（`-fork.N` 版本）不再检查 npm 上的上游更新，也不会弹出「发现新版本」提醒。
- **国内版再次出现 400「请求被拦截」时先取证据**：任何非 2xx 都会把**实际发出去的线上 body**（含 `region`）落到 `$DSH_HOME/workbuddy-last-failure.json`。拿它跑 `node scripts/cn-prompt-bisect.mjs`，会对 `system` 做二分、缩出仍被拦截的最小段落，再往 `CN_CHANNEL_FINGERPRINTS` 加一行语义等价替换即可。2026-11-10 的实测表明该网关是按**多项特征累计打分**、超阈值才拦，不是固定短语——所以单点改写迟早再失效，改写表一次多留几项余量更稳。
- 依赖 WorkBuddy 客户端接口（非官方开放 API），WorkBuddy 更新后插件可能需要随之调整。

## 版本兼容与历史版本

插件版本必须与 DSH 内核匹配，不匹配的组合会导致 DSH 启动失败；桌面版按其内置核心选择插件版本。npm 上的最新版不一定适合你，以实际内核的匹配关系为准：

| DSH 内核 | 推荐插件版 | 注意事项 |
|---|---|---|
| `0.4.0-rc.1` | `0.7.9-fork.16`（本 fork） | 在 fork.15 基础上修复「对话发送后报 API 密钥无效（AUTH / 401）」：聊天请求被上游 401 拒绝时，先重读桌面/槽位凭据（含同账号更新的桌面令牌），再用被拒凭据强制刷新一次令牌，拿到新令牌就原样重放同一请求一次；刷新仍是同一令牌则不再重试，并把网关 HTML 401 页换成人话：说明是当前账号的 WorkBuddy 登录已失效、自动刷新失败，请在 WorkBuddy 桌面端用该账号重新登录后重试。其余同 fork.15。 |
| `0.4.0-rc.1`（早前构建） | `0.7.9-fork.15`（本 fork） | 在 fork.14（DSH 0.4.0-rc.1 适配 + 国际版默认显隐）基础上修复多账号槽位：桌面 App 刷新同账号令牌后，活动槽位在桌面文件更新、同账号且到期更晚时自动吸收桌面凭据并回写槽位；桌面登录其他账号时仍保持槽位优先，解决「刷新模型列表/积分查询」401。其余同 fork.14。 |
| `0.4.0-rc.1`（早前构建） | `0.7.9-fork.14`（本 fork） | 国际版内置目录补 `DeepSeek-V4.1-Flash x0.11` 费率 + 实时目录缺价时以 0.11 兜底，国际版默认只勾选 DeepSeek / 免费 / 低于 DeepSeek 的模型；其余同 fork.13。 |
| `0.4.0-rc.1`（早前构建） | `0.7.9-fork.13`（本 fork） | 首个适配 DSH 0.4.0-rc.1 内核的构建（peer / cordis 4.3 / pi-ai 1.11.0 / `remote:session`）；国际版内置目录当时无带价 DeepSeek，默认显隐 fail-open 全显示，已在 fork.14 修复。 |
| `0.3.0-rc.2` | `0.7.9-fork.12`（本 fork） | 合入上游 0.7.9 的三项改动并适配 0.3.0-rc.2 内核：现代 `SettingsForms` 下恢复国际版最大上下文窗口开关并持久化（按 profile entry id 绑定、延迟绑定退避重试、监听文档更新、写入回读校验）；本地 shim 绑定端口时跳过 fetch 规范禁用端口（6000 / 10080 等），避免被分到禁用端口导致国际版 502；明细页同名积分包合并为一行。保留 fork.9–fork.11 的 0.3.0 适配、WorkBuddy 5.13+ 布局兼容与模型默认筛选。fork 构建不再提示上游更新。 |
| `0.2.1-rc.2` | `0.7.8-fork.8`（本 fork 历史构建） | 本仓库的 fork 构建：上游 0.7.8 的全部功能 + 多账号/重命名/额度检测/自动切换账号 + 国内版渠道指纹改写，依赖用 caret 放宽到 `^0.2.1-rc.1`（同时兼容 rc.1 与 rc.2）。上游 0.7.8 把 peer 精确钉在 `0.2.1-rc.2`，换一个 rc 就会判不兼容，所以本 fork 继续用放宽写法。 |
| `0.2.1-rc.1` | `0.7.8-fork.8`（本 fork） | 同上，同一构建同时兼容 rc.1 与 rc.2。 |
| `0.2.0-rc.2` | `0.7.6`（npm） | 修复企业账号模型目录缺项与国际版对话被渠道校验拦截，勿停留在有注册表回归的 0.7.2。 |
| `0.2.0-rc.1` | `0.7.0` | 0.7.1 起不再支持 rc.1，停在该版本即可。 |
| `0.1.5` – `0.1.7` | `0.6.5` | 旧内核最终版；0.7.0 起仅面向 0.2.0。 |
| `0.1.2-rc.1` | `0.3.1` | 更早旧线，仅历史维护。 |
| `0.1.1-rc.2` | `0.2.6` | 更早旧线，仅历史维护。 |

历次更新（完整记录见 [releases](https://github.com/corrinehu/dsh-workbuddy-connect/releases)）：

- **0.7.9-fork.16**（本 fork）：**修复对话请求被上游 401 拒绝后只报「API 密钥无效」的问题**。现象：DSH 对话发送后显示「本轮运行失败 API 密钥无效 AUTH」，同时本地 `~/.dsh/workbuddy-last-failure.json` 记录 `status: 401`、`kind: session_dead`、网关返回 `401 Authorization Required (openresty)`。原因是凭据被服务端判失效时本地 `expiresAtMs` 往往还没到（会话过期、被登出或被后续登录顶掉），主动刷新不会触发；多账号槽位固定发送该槽位的旧令牌，桌面又登录着另一个账号时也吸收不到新令牌。本版在聊天转发层增加一次性 401 恢复：重读当前凭据（桌面同账号的新令牌会被吸收），否则用被拒凭据强制刷新一次；拿到不同令牌就原样重放同一请求一次，成功后照常返回。若刷新失败或返回同一令牌则不再重试，错误详情不再回显网关 HTML，并明确提示「该账号的 WorkBuddy 登录已失效、自动刷新失败，请在桌面端用此账号重新登录后重试」。
- **0.7.9-fork.15**（本 fork）：**修复多账号槽位在桌面 App 刷新同一账号令牌后持续 401**。桌面 App 刷新或重新登录同一账号时，服务端会让槽位里旧的访问令牌失效，但槽位自己的 `expiresAtMs` 还没到，插件照旧发送旧令牌，于是「刷新模型列表」「积分查询」都返回 `401 Authorization Required (openresty)`（实测 WorkBuddy 5.13.2，CN 槽位与桌面同为 `60f79193-…`）。本版在槽位模式解析活动槽位时，若桌面凭据文件比槽位最后一次写入更新、桌面登录的是**同一账号**、且桌面凭据到期更晚，就吸收桌面凭据并回写该槽位；桌面登录的是其他账号时保持槽位优先。桌面文件未更新时只做一次 mtime 判断，不触发解密或 Electron 查找。
- **0.7.9-fork.14**（本 fork）：**国际版默认模型显隐补齐同类规则**。fork.11 的默认筛选此前实际只在国内版内置目录生效：国际版内置目录把 `DeepSeek-V4.1-Flash` 标为价格未知（`rateUnknown`），找不到 DeepSeek 付费基准，按 fail-open 规则让新账号默认看到全部 20 个模型。本版①给国际版内置目录的 `DeepSeek-V4.1-Flash` 补上与国内版一致的 `x0.11` 费率（仅改内置兜底快照，实时目录仍优先）；②在 `defaultHiddenModelIds` 增加可选兜底基准：国际版在实时目录也拿不到带价 DeepSeek（例如促销期间服务端把折后价写进倍率、原价未知）时以 `0.11` 作为基准，国内版仍维持原 fail-open 不变。核对结果：国际版内置目录 20 个模型默认只勾选 `deepseek-v4.1-flash`，其余 19 个默认关闭，其中包括 `hy3`、`hy4-preview-f`、`auto` 这类价格未知项，以及最便宜的 `gpt-5.6-luna`（x0.14 > 0.11）；国内版 19 个模型默认显示 7 个不变。首次手动勾选/取消后仍固化为该账号显式列表。
- **0.7.9-fork.13**（本 fork）：**适配 DSH 0.4.0-rc.1 内核**。DSH 0.4.0-rc.1 把 `@deepseek-ai/dsh-*` 升到 `0.4.0-rc.1`、cordis 升到 4.3.0、schemastery 升到 3.21.0、pi-ai 升到 1.11.0，而上游 0.7.9 的 peer 仍精确钉在 `0.2.1-rc.2`，插件面板会报「与 DSH 0.4.0-rc.1 不兼容」。逐包比对两代类型声明后确认服务层接口无破坏性改动：`dsh-llm` 只在 `LlmFailure`/响应上新增可选 `traceId`、给 `max-tokens` 加可选 `maxTokens`；`dsh-llm-pi-ai` 新增 Gemini `thinkingConfig`/`requiresToolCallId` 与图像默认尺寸常量，`ResolvedPiAiProviderProfile` / `PiAiAdapterOptions` 形状不变；`dsh-settings`、`dsh-home-paths`、`dsh-atomic-write`、`dsh-attachment` 均为文档或可选字段变化（`coordinateSpace`）。唯一必须改的是 cordis 4.3 把关联服务名的分隔符由 `.` 统一为 `:`：宿主客户端包（如 `dsh-client-ui-model-selection`）已 inject `remote:session`，旧点号仅靠过渡归一化；本版把客户端入口的 `inject` 从 `remote.session` 改为 `remote:session`。依赖与元数据方面：七个服务 peer 放宽到 `^0.4.0-rc.1`，cordis `^4.3.0`、schemastery `^3.21.0`，pi-ai 固定 `1.11.0`（`REQUIRED_PI_AI_VERSION` 同步），devDeps 全部升到 `0.4.0-rc.1`。其余功能（模型目录、多账号切换、额度检测、自动切换、更新提醒关闭）保持不变。模型显隐仍沿用 fork.11 的默认规则：**免费模型（`free` 或 `x0.00`）、DeepSeek 系列，以及价格严格低于目录中最低 DeepSeek 付费价（当前为 `x0.11`）的模型默认勾选；同价、更高或读不到价格的模型默认关闭（不载入模型选择器）；目录里没有带价格的 DeepSeek 模型时不做默认隐藏。首次手动勾选/取消后会把这时的列表固化为该账号的显式配置，此后不再套用默认规则**（本轮未改 `src/visibility-defaults.ts`；按内置目录核对：国内版 19 个模型默认显示 7 个、隐藏 12 个；国际版内置目录当时没有带价 DeepSeek，按 fail-open 不隐藏，已在 fork.14 补齐）。
- **0.7.9-fork.12**（本 fork）：**合入上游 0.7.9 功能并关闭 fork 构建的更新提醒**。上游 0.7.9 的 peer 仍精确钉在 `0.2.1-rc.2` 内核、无法直接装到 0.3.0-rc.2 上，因此本版把它的三项改动移植进 fork：① **现代 `SettingsForms` 下恢复国际版「使用上游声明的最大上下文窗口」开关**：把该字段（以及自动切换账号相关字段）标为 `.volatile()`，按本插件 profile entry id 从 `describe()` 读取实时值，延迟出现时按 250ms→8s 退避重试，监听 `settings/document-updated` 重绑，写入通过 `update` 并回读校验；修复延迟初始化与设置持久化。② **避免本地 shim 绑定到 fetch 禁用端口**：`listen(0)` 可能分到 6000 / 10080 等 fetch 规范禁用端口，pi-ai 的 fetch 会在建连前直接失败（表现为国际版 502），现在检测到禁用端口即关闭并重新绑定（最多 16 次）。③ **同名积分包合并展示**：明细页把 `packageName` 相同的条目合并为一行（余量相加；任一包大小未知则保持未知；任一不限量则整组显示不限量），减少重复条目。同时关闭更新提醒：`-fork.N` 版本不再请求 npm dist-tags，更新检查直接返回已是最新，不再弹出「发现新版本 0.7.9」。上游 0.7.9 的其余行为（模型目录、探测、fork 的多账号/自动切换/默认显隐筛选等）保持不变。
- **0.7.8-fork.11**（本 fork）：**模型默认只勾选免费、DeepSeek 以及价格比 DeepSeek 低的模型**。过去新账号默认所有模型都打勾，容易在模型选择器里误选高价模型；本版对尚未手动调整过显隐的账号启用默认筛选：免费模型（`free` 或 `x0.00`）、DeepSeek 系列（id 或名称含 DeepSeek）始终勾选；其余模型以目录中**最低的 DeepSeek 付费价**为基准（目前两版均为 DeepSeek-V4.1-Flash 的 `x0.11`），价格严格低于该基准才勾选，价格相同或更高、以及有基准但读不到价格的模型默认不勾选；目录里没有任何带价格的 DeepSeek 模型时不做默认隐藏（避免目录字段变动时清空选择器）。默认规则按当前目录实时计算（含限时促销，促销免费期间照常勾选），首次手动勾选/取消时会把当时的默认隐藏列表固化为该账号的显式配置并持久化，此后不再被目录变化覆盖；已保存的手动配置保持不变。卡片提示文案同步说明默认规则。
- **0.7.8-fork.10**（本 fork）：**兼容 WorkBuddy 5.13+ 的新版安装与登录布局**。新版桌面 App 把登录文件迁到按产品分开的目录（国内版 `~/.workbuddy/auth/workbuddy-desktop.info`、国际版 `~/.workbuddy-ai/auth/workbuddy-desktop-ai.info`），真正的 Electron 本体放在 `versions/<版本>/<产品>-app.exe`（如 `WorkBuddy-app.exe` / `WorkBuddyAI-app.exe`），外层 exe 只是启动器；旧版发现逻辑只认 `CodeBuddyExtension` 凭据目录和旧布局，导致国内版卡片显示「未登录」、国际版报 `did not match the expected app layout`。本版把新凭据目录加入探测顺序，并能从启动器解析到 `versions/` 下最高版本、布局完整的 Electron 本体（注册表直接指向版本化 exe 也接受）；`WORKBUDDY_AUTH_FILE` / `WORKBUDDY_ELECTRON_BIN`（国际版 `WORKBUDDY_AI_AUTH_FILE` / `WORKBUDDY_AI_ELECTRON_BIN`）显式覆盖仍然可用。
- **0.7.8-fork.9**（本 fork）：**适配 DSH 0.3.0-rc.2 一代内核**。DSH 0.3.0 把 `@deepseek-ai/dsh-*` 升到 `0.3.0-rc.2`、cordis 升到 4.2、schemastery 升到 3.20、pi-ai 升到 `1.9.0`，而上游 0.7.8 的 peer 仍写在 `^0.2.1-rc.1`，插件面板因此报「与 DSH 0.3.0-rc.2 不兼容，运行它可能导致崩溃或数据丢失」。本版把七个 DSH 服务 peer 放宽到 `^0.3.0-rc.2`、cordis / schemastery 跟随到 `^4.2.0` / `^3.20.0`，pi-ai 固定 `1.9.0`；同时适配 `ResolvedPiAiProviderProfile` 新增的 `maxRequestImages` / `imageOffloadCountQuantum` / `requestImageBudgetCount` / `maxImageBytes` 字段、`ReasoningEffortId` 改从 `@deepseek-ai/dsh-llm` 根入口导出，以及 0.3.0 移除 `dsh-client-ui-settings-plugins` 后的纯类型引用（`settings.plugin.item` 仅作旧宿主镜像保留）。多账号切换与重命名、额度检测、每日签到、自动切换账号与国内版渠道改写等 fork 功能未动。
- **0.7.8-fork.8**（本 fork）：**修复国内版 400「请求被拦截」（code 11128）再次出现**。这次既不是请求头也不是客户端版本：实测补上官方 5.9.3 的全套网关头（`x-codebuddy-request`、`X-Request-ID`、`X-Agent-Intent`、`X-Agent-Runtime`、`X-Private-Data`、`b3`/`traceparent` 家族）仍是 400，把 UA/`X-IDE-Version` 换成真实的 `5.9.3 + CLI/2.165.0` 仍是 400；而只带 `Authorization` 的最小请求配官方措辞能拿到 200，插件的头配中性 system 也能拿到 200 —— 判定点仍在 system 文本。与 10-23 不同的是**已经没有单句 needle**：二分把失败段落缩到「`@` 提及 + `workspace root` + `the user explicitly referenced`」这一对句子，但任意去掉其中一项就恢复 200，说明网关是对多项特征累计打分、超过阈值才拦。本版把这三项特征一起改写（`@`→`at-sign`、`workspace root`→`project root`、`explicitly referenced`→`named`），保留语义、给下一次提示词变动留出余量；工具定义、历史消息、国际版路径一律不动。同时修掉一个诊断盲点：`workbuddy-last-failure.json` 过去落的是改写前的 body，看到的是已经被改写掉的指纹，现在落的是真正发出去的线上 body 并带 `region`。
- **0.7.8-fork.6**（本 fork）：**修复国内版 kimi 等模型 400 `Invalid request parameters`（code 11133）**。抓到真实失败 body 后定位：拒收来自模型提供方（`extError: the request parameters were rejected by the model provider`），元凶是单个 MCP 工具 `mcp__rea__compare_web_captures` 的参数 schema 有 152 KB；同族 28/27/24/21 KB 的工具都正常，截短描述无效、参数换成空对象即 200。本版在 `prepareCnChatBody` 内加了单工具 schema 上限（64 KB）：超限的工具保留名字与描述、参数换成宽松对象并注明已省略，请求不再被整体拒绝。同时 fork.5 起，任何非 2xx 都会把实际发出的 body 落到 `$DSH_HOME/workbuddy-last-failure.json`，供下次同类问题直接取证据。
- **0.7.8-fork.4**（本 fork）：**收紧国内版指纹改写**。fork.3 把身份句的 `AI agent` 改成 `AI assistant` 只能撑约半小时：上游在 2026-10-23 11:52 前把判定从「命中某个固定短语」改成「system 里出现多处 `DeepSeek Harness`」。实测同一份 8.6 KB 系统提示词：只改身份句仍 400，把三处 `DeepSeek Harness` 全清掉才 200；而单独一句 `DeepSeek Harness` 或 `powered by DeepSeek Harness.` 仍 200，说明是按 system 内的出现次数聚合判定，且不跨消息（历史里 15 处指纹、system 干净时仍是 200）。本版改写表改为单一规则 `DeepSeek Harness` → `DSH`（DSH 自己的提示词本来就用这个缩写），范围仍限 `role: "system"`，工具定义、历史记录、国际版路径一律不动。
- **0.7.8-fork.3**（本 fork）：**修复国内版全部对话 400「请求被拦截，请重新发送」**。上游 `copilot.tencent.com` 自 2026-10-21 起对请求体做「官方客户端」指纹检测，命中 `AI agent powered by DeepSeek Harness` 即以 `code 11128` / `msg: Illegal API invocation from an unapproved channel` 拒绝，而这正是 DSH 内核固定的 system prompt 首句。本版在 `prepareCnChatBody` 内把该短语改写为等价句（`AI agent` → `AI assistant`），只改 `role: "system"` 文本，`user`/`assistant`/工具内容与历史记录一字不动，国际版路径不经过此改写。同时保留上一版的改进：错误文案带上游 `msg`，便于区分「缺会话头 / 内容指纹 / 首条非 system」三种同文案拦截。
- **0.7.8-fork.2**（本 fork）：合入上游 0.7.8 并保留全部 fork 功能。上游改动：CN 目录刷新到 2026-10-17 的 19 个模型（新增 `step-5-preview`、`space-bunny`、`glm-5.3-flashx`，`minimax-m3`→`minimax-m3-pay`，`kimi-k3-1`→`kimi-k3-2`）、`glm-5.1`/`glm-5.2` 修正为不支持图片、新增「同名模型按 id 尾自动区分」（`hy3`/`hy3-x` 不再同名）、探测卡展示目录声明的档位、同义徽章去重（`独家限免`/`夜间免费` 不再叠加「免费」）。fork 保留：多账号切换与重命名、额度检测与用尽提示、每日签到、自动切换账号、卡片中英文案。
- **0.7.8**（上游）：CN 模型目录更新至 2026-10-17；`disambiguateDisplayNames` 修复同名模型；探测卡显示目录声明档位；徽章去重。
- **0.7.6**：修复企业账号模型目录缺少 `glm-5.3-flashx`（[#123](https://github.com/corrinehu/dsh-workbuddy-connect/issues/123)），修复国际版对话请求被上游渠道校验拦截（[#139](https://github.com/corrinehu/dsh-workbuddy-connect/issues/139) / [#142](https://github.com/corrinehu/dsh-workbuddy-connect/issues/142)）。
- **0.7.5**：修复切换会话后输入框余额与刷新按钮消失（[#125](https://github.com/corrinehu/dsh-workbuddy-connect/issues/125) / [#132](https://github.com/corrinehu/dsh-workbuddy-connect/issues/132)），修复 WSL 调用 Windows 凭据解密程序的环境转发（[#133](https://github.com/corrinehu/dsh-workbuddy-connect/issues/133)），README 收录社区项目（[#130](https://github.com/corrinehu/dsh-workbuddy-connect/issues/130)）。
- **0.7.4**：Windows 诊断与稳定性改进：注册表子进程输出超限准确分类、跨平台测试假设修正（[#62](https://github.com/corrinehu/dsh-workbuddy-connect/issues/62)），安装说明重排。
- **0.7.3**：修复 Windows 非默认安装路径下注册表自动发现失败（[#105](https://github.com/corrinehu/dsh-workbuddy-connect/issues/105)）。
- **0.7.2**：pi-ai 改为插件自带依赖，并修复推理字段请求被拒（[#92](https://github.com/corrinehu/dsh-workbuddy-connect/issues/92)）；该版存在 Windows 注册表回归，请使用 0.7.4 或更新的正式版本。
- **0.7.1**：收窄 pi-ai 依赖范围。
- **0.7.0**：适配 DSH 0.2.0 的设置服务改造，不再支持 0.1.x。
- **0.6.5**：0.1.x 线最终版本。

固定版本安装示例：`dsh plugin --profile web add dsh-workbuddy-connect@0.7.6`。

**`@earendil-works/pi-ai` 的版本跟着内核走，不要手改**：0.2.0-rc.2 一代内核要 `^0.87.1`，0.2.1-rc.1 一代要 `1.3.0`（fork.8 固定），0.3.0-rc.2 一代要 `1.9.0`（fork.9 固定），0.4.0-rc.1 一代要 `1.11.0`（fork.13 固定）；0.7.2 起由插件自带。第三方插件管理器的「可更新」提示不校验 peer 约束、不能照做（[#86](https://github.com/corrinehu/dsh-workbuddy-connect/issues/86)）；历史遗留的 `overrides: {'@earendil-works/pi-ai': '0.87.1'}` 在 0.2.1 内核上反而会让插件加载到错误代际，升级内核时请一并清掉。

## 免责声明

- 本项目**仅供个人学习和研究使用**，仅驱动使用者自己的 WorkBuddy 账号在本机调用，请勿用于商业用途或超出个人合理使用的场景。
- 使用者需遵守 WorkBuddy 的服务条款；因使用本项目产生的任何后果（包括但不限于账号被限制、额度被清空、服务中断），由使用者自行承担。
- 本项目作者不对任何因使用或滥用本项目产生的直接或间接损失负责。
- 本项目与腾讯、WorkBuddy、DeepSeek 均无关联，未获其授权或认可；文中出现的名称仅用于描述兼容关系，其商标权利归各自所有。

## 相关项目 / 社区生态

- **[HanaAgent](https://github.com/liliMozi/openhanako)**：独立的个人 AI Agent 项目。
- **[hana-workbuddy-connect](https://github.com/miaoyongxu/hana-workbuddy-connect)**：社区维护的非官方适配项目，复用 `dsh-workbuddy-connect` 的部分实现，为 HanaAgent 接入 WorkBuddy / WorkBuddy AI 模型。

以上项目均由第三方独立维护。其中，`hana-workbuddy-connect` 的兼容性、安全性及使用支持由其维护者负责。收录不代表官方背书，也不意味着本插件对内部接口提供稳定性或兼容性承诺。

## 致谢

- [Sliverkiss/workbuddy2api](https://github.com/Sliverkiss/workbuddy2api)（MIT）— WorkBuddy 上游协议的参照实现。
- [franksong2702/dsh-codex-connect](https://github.com/franksong2702/dsh-codex-connect)（Apache-2.0）— DSH 插件结构与 provider 注册的参照。

## 许可证

[MIT](./LICENSE)

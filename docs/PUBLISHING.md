# 《盖世小鸡 · 珍植保卫战》v2.3.0 全平台发布记录（PUBLISHING）

> 记录时间：2026-12-27（北京时间）。冻结候选包 `release/gaishi-xiaoji-v2.3.0-web.zip`（3,020,198 B，SHA-256 `c81d0aeed9f9b34dd43b08d88b42dfdd307c37feb1de07a16cdc0ac8e5ec3dad`）与 `release/gaishi-xiaoji-v2.3.0-source.zip`（4,232,273 B，SHA-256 `cf56eb1f05683a44f34239a804033371abd75022f6a8ccc2897c2db3806bd4f4`）发布前已与 `release/manifest.json` 核对一致，全程未修改。
> 各平台适配产物由 `tools/` 脚本生成到 `publish/`（不入 Git）；主版本源码、玩法、数值与已验收内容未改动，平台专用包仅做打包、资源压缩与容器适配。
> 发布账号：GitHub `FunkyGod`、TapTap 开发者平台 `588792`「猫咪不吃愚的taptap工作室」、TapTap Play「古妞妞」、小红书（redapp `thirdAgent`）、抖音小站 CLI、Cloudflare `funkygod.vip`。
> 按用户 2026-12-27 明确要求：**B站 Toy 本次不发布、不适配、不登录、不授权、不提审**。

## 状态总览

| 平台 | 状态 | 作品 ID / 版本 | 线上链接 / 审核回执 | 产物与备注 |
| --- | --- | --- | --- | --- |
| TapTap Play（社区版） | ✅ 已上线 | game id `u-e868s2j3y3`，code `w2fjgf`，快照 `22c1f84606cd291905d6` | https://play.taptap.com/p/w2fjgf-gaishi-xiaoji （浏览器实测页面加载、标题正确） | `publish/taptap-play/`（23 文件，1,018,301 B）；`check_game` 0 block、2 warn（`config.no_demo`、`code.local_storage`，桥接层已提供 feedStore shim）；首屏预下载估算 458,568 B；无头 390×844 / 320×568 全流程通过 |
| TapTap 开发者平台 | 🚧 可选激励视频已接入，草稿已更新，提审仍被平台额度拒绝 | app_id `1222025`，资料版本 `V-20261227`（version_id / audit 基线 `1611033`）；H5 version `1055659`、H5 package `418663`、artifact `474032`（广告接入版） | 资料页 https://developer.taptap.cn/v3/588792/app/1222025/store/update ；`miniapp_ad_enabled=true`、广告位 `selected_space_id=1065042`（active）；`precheck-review` passed、blockers=[]；`submit-review` 返回 422：「发布额度不足：滚动 168 小时最多首次发布 10 款，请调整发布安排」（log_id `d7849dcd-355f-407c-8c52-8003b9b97acc`） | H5 包 `publish/taptap-platform/gaishi-xiaoji-h5.zip`（349,996 B，7 条目，根目录 `gaishi-xiaoji/index.html`，sha256 `006573443e142c4a001a588301a39be6f7a13bc7994dc43f69f3b287d80aaaf4`；含 `taptap-ad.js` 可选激励视频入口）；素材：图标 asset `1837171`、横版宣传图 asset `1837174`、方图 asset `1837176`、6 张 780×1688 实机截图 asset `1837178/1837181/1837182/1837183/1837186/1837189`、25.8s 780×1688 实机录屏 videoId `6370653`；隐私声明 audit `49972` 审核中；AI 接入声明 audit `544876` 审核中；适龄 8+ audit `544873` 自动通过；未上线、无线上收益 |
| 小红书小工具 | ✅ 已发布 | appId `6b31278afae1a5001592cc7b`，version `1.0.0`，status `2`「已发布」，rejectReason 为空；预览 appId `6b312789f739ae0015d533e0` | 预览二维码 `publish/xiaohongshu-publish/preview-qr.png`；预览链接 `xhsdiscover://miniTool/6b312789f739ae0015d533e0_develop?xhsMpScreenMode=full` | `publish/gaishi-xiaoji-xhs-1.0.0.zip`（345,659 B，6 文件，根目录 `index.html`，md5 `189d6d2e4725396a4a47efad5103de0c`，sha256 `da2aa43d650d188d0486d963bc0a88fc885f4a8d5b08307cb859d3c0f9b96eb1`）；`audit_artifact.py` PASS（6 文件，0 warning）；无头 390×844 / 320×568 全流程通过；已按用户授权直接 `submit --confirm` 送审（不再等待扫码确认） |
| 抖音小站 | ✅ 已投稿·审核中 | task_id `7723983035657440063`，app_id `ttd542a3ff4a6ad4a221`，版本 `0.0.1` | 作品页 https://creator.douyin.com/doubridge/?task_id=7723983035657440063 ；CLI `status` 回读 `publish_status=2`「已投稿」，`published_at=2026-12-27T15:36:18.563Z` | 适配工程 `publish/douyin/`；最终 ZIP 523,126 B，sha256 `66533a72782189fe636ddf455fad413cff1584a065fc5941f9ae09bb68106455`；封面 `publish/materials/cover-900x1200.jpg`；首屏 `publish/douyin-verify/final-actions/dpr-1-feed-first-screen.png`；`check` 0 error / 10 warn；最终 ZIP 双 DPR 操作自检（5 步）与 Feed↔详情往返、详情冷启动全部 passed；首屏样式校验 stage 3 通过；门户确认协议并点击「发布到抖音」 |
| Cloudflare Pages | ✅ 已部署 | 项目 `gaishi-xiaoji`，部署 `21717a42-a579-4299-8fb0-9fffb47ff1e5`（short `21717a42`）；发布记录提交 `f60b342` 自动重建部署 `6a5bd01b-bb1f-4e65-a236-70a3a7933206`（short `6a5bd01b`，success） | https://gaishixiaoji.funkygod.vip/ ＋ https://gaishi-xiaoji.pages.dev/ （浏览器实测标题《盖世小鸡 · 珍植保卫战》与开始界面正常） | 连接 GitHub `FunkyGod/gaishi-xiaoji` `main` 自动构建（`npm run build` → `dist`，`NODE_VERSION=22`）；clone/build/deploy 各阶段 success；CNAME `gaishixiaoji` → `gaishi-xiaoji.pages.dev`（proxied，record `3fcd9be32d7d265b490ee0e4af899577`）；自定义域 `gaishixiaoji.funkygod.vip` 已生效 |
| GitHub | ✅ 已开源 | https://github.com/FunkyGod/gaishi-xiaoji （MIT） | `main` 分支首个提交 `0c90dbe`、发布记录提交 `f60b342`（及后续文档提交） | 已脱敏（文档中的本机路径改为相对/项目根目录；无邮箱、凭据、用户目录）；`.gitignore` 排除 `node_modules/`、`dist/`、`publish/`、`.tmp/`、`release/`、`tools/out/`、日志与失败截图；含源码、素材、第三方许可、docs、测试、发布工具、适配源码与发布记录 |
| B站 Toy | ⏭️ 按用户要求不发布 | - | - | 2026-12-27 用户明确「B站 Toy 暂不发布任何游戏」；本次未适配、未登录、未授权、未提审 |

## 发布素材（`publish/materials/`，不入 Git）

| 素材 | 规格 / 说明 |
| --- | --- |
| `icon-512.png` | 512×512 PNG，393,859 B，直接使用 `public/art/app-icon.png` |
| `cover-600x800.webp` / `.jpg` | 600×800（3:4），TapTap Play 主视觉无文字 |
| `cover-600x800-xhs.jpg` | 600×800（3:4），小红书封面，含标题「盖世小鸡 / 珍植保卫战」 |
| `cover-900x1200.jpg` | 900×1200（3:4），抖音封面，含标题 |
| `banner-1920x1080.jpg` / `.png` | 1920×1080，主视觉 16:9 全幅构图 + 标题，无多余文案；422,741 B / 2,248,505 B |
| `square-1440x1440.jpg` / `.png` | 1440×1440，主视觉方形全幅构图 + 标题；501,181 B |
| `shots/shot-01-menu.png` … `shot-06-result.png` | 6 张 780×1688 真实游戏截图：开始界面、开局游玩、珍植生长、混合受创形态、金翅旋风、结算 |
| `gameplay-demo.mp4` | 780×1688，30fps，H.264，25.8s，3,653,511 B；真实 Chrome 连续对局操作录制（拖动啄虫 + 满槽旋风），无菜单/结算/字幕/配音 |

素材生成脚本：`python tools/make_materials.py`（图标/封面/宣传图）、`node tools/capture_media.mjs`（真实截图、录屏与宣传底图）；`python tools/compress_art.py` 生成各平台复用压缩 WebP。

## 平台适配明细

### 1. TapTap Play（社区版）

- 构建：`node tools/build_taptap_play.mjs` → `publish/taptap-play/`（23 文件，1,018,301 B）。
- 入口 `index.html` 注入 `tap-host-bridge.js`（localStorage→feedStore 兼容层、`--tap-t/b/r/l` 安全区映射、ready/state 心跳）与安全区 CSS；`game.json`：标题「盖世小鸡 · 珍植保卫战」、slug `gaishi-xiaoji`、category `casual`、orientation portrait、inputs `drag/tap/mouse/keyboard`、`ai:false`、`devModel:"undisclosed"`；14 语言 `locales/*.json`。
- 资源：`art/key-art.png`（2.4 MB）与 `art/app-icon.png`（0.39 MB）转压缩 WebP（132 KB / 11 KB），HTML/CSS 引用同步替换；首屏预下载估算从 3.0 MB 降到 458,568 B。
- `check_game`：`ok:true`、0 block、2 warn（`config.no_demo`、`code.local_storage`，运行时由桥接层 feedStore shim 兜底）。
- 验收：`node tools/verify_adapter.mjs publish/taptap-play taptap-play` 在 390×844 与 320×568 通过开始→触摸拖动→暂停/继续→功夫旋风→结算→重开，0 控制台错误、0 外部请求、无溢出。
- 发布：`publish_game({public:true})` 成功，`status=live`，快照 `22c1f84606cd291905d6`，公开页 https://play.taptap.com/p/w2fjgf-gaishi-xiaoji 。

### 2. TapTap 开发者平台

- 新游戏：`app create` → app_id `1222025`（category `casual`，package_type `h5`，is_level=false，适龄 8，author_name `FunkyGod`）。
- H5 包（2026-12-29 广告接入版）：`publish/taptap-platform/gaishi-xiaoji-h5.zip`（349,996 B，7 条目，根目录唯一 `gaishi-xiaoji/`，入口 `gaishi-xiaoji/index.html`，预检 violations=[] warnings=[]，`screen_orientation=1`）；使用压缩 WebP 资源并保留 `THIRD_PARTY_NOTICES.txt`；上传回执 `h5VersionId=1055659`、`h5PackageId=418663`、`artifactId=474032`；`select-package` 绑定 main 槽位成功（revision/version_id `1611033`）。旧版 `h5VersionId=1016573`、`h5PackageId=397348`、`artifactId=451009`（345,051 B，6 条目，sha256 `f5f5e1951ac8af0635be3b08e5a07fd8fa2c34d7641e8fa00152d96879a25b64`）保留在包体列表，不再绑定 main。
- 素材上传与回填（`app save-changes` 四批共 13 字段，`stale=[]`）：
  - 图标 asset `1837171`；横版宣传图 asset `1837174`；方图宣传图 asset `1837176`；
  - 实机截图 6 张 asset `1837178 / 1837181 / 1837182 / 1837183 / 1837186 / 1837189`；
  - 实机录屏 videoId `6370653`（`gameplay_demo_video`）。
- 资料：简介（60 秒竖屏 3D 农场守护、五株珍植、功夫旋风、本地最高分）；开发者的话（玩法与边界，无引导评价/评论表述；2026-12-29 因接入可选激励视频，将「无广告」更新为「含玩家自愿观看的激励视频（每日免费护盾，不影响正常游玩与免费内容）」）；首页推荐素材 `BANNER_4`；推荐语「拖动功夫小鸡，守住五株珍植！」；Android/iOS 发布状态均为「正式上线」；`miniapp_ad_enabled=true`（2026-12-29 开启，回读确认）。
- 资质：
  - 隐私声明：游戏无联网、无第三方 SDK、无账号，仅 `localStorage` 保存最高分与音效设置，按实际声明「不处理个人信息」；`save-mini-app-no-processing-draft` 保存 audit `49972`；`prepare-privacy-scan`（version_id `1016573`）返回 `state_partial`（limitation `alias_limit`）、report_key `3648e21b8e7f6b6ba2053c7b8bc0e35399add7e5747b6af2895f1200dcaff730`，人工复核确认包内无网络请求；`submit-privacy-review` 成功，状态 `reviewing`。
  - AI 接入声明：`provide_aigc_service=false`（游戏内未接入生成式 AI 服务；主视觉/美术素材在开发阶段由 AI 辅助生成并逐张目检，按平台口径仅开发期使用 AI 制作素材/代码不算接入）；保存并提交 audit `544876`，状态 `reviewing`。
  - 适龄分级：8+；保存并提交 audit `544873`，`review_outcome=auto_approved`，已生效。
  - 资质判断事实：`is_internet_required=false`、`has_in_app_purchase=false`、`has_ip_authorization=false`、`release_intent=launch`、`package_types=["h5"]`。
- 预检与提审：`prepare-review-snapshot` → `status=ready`；`precheck-review` → `preaudit_status=passed`、`preaudit_passed=true`、`blockers=[]`（仅提醒资质审核中/事实未确认）；`submit-review --yes`（release_schedule immediate）被平台拒绝：『当前状态不允许本次操作（发布额度不足：滚动 168 小时最多首次发布 10 款，请调整发布安排）』（2026-12-29 最新 log_id `d7849dcd-355f-407c-8c52-8003b9b97acc`）。**该阻塞为账号级首次发布额度，不是资料或素材问题；资料、包体、素材、适龄已就绪，隐私与 AI 声明审核中，待额度恢复后重提即可。**
- 资料页：https://developer.taptap.cn/v3/588792/app/1222025/store/update

#### 2.1 可选激励视频（仅 TapTap 开发者平台 H5，2026-12-29）

- 官方依据：`taptap-cli development docs ads`、`taptap-cli development docs /dev/api/ad/tap.createRewardedVideoAd/`、`taptap-cli development docs /dev/engine/h5-adaptation/`、`taptap-cli development integrate ads --check --app-id 1222025 --dev-id 588792`、`taptap-cli development template ad-manager`。H5 宿主自动注入 `window.tap`，无需引入外部 SDK；激励视频必须玩家主动点击，仅 `onClose` 回调 `res.isEnded === true` 发奖。
- 广告配置：`game-service ad-config get` 与 `development integrate ads --check` 均返回 `active`、`selected_space_id=1065042`、`ad_spaces=1065044(横屏)/1065042(竖屏)`；`app_publish_status=unpublished`、草稿 `V-20261227` `review_status=draft`。
- 入口与奖励：H5 包 `taptap-ad.js` 仅在检测到 `window.tap.createRewardedVideoAd` 时在开始界面渲染「看视频领今日护盾（自愿）」按钮；每日 1 次，完整观看后获得下一局一次护盾（抵挡一次虫咬），失败/取消/无填充/无 SDK 不展示入口或静默降级，不自动弹广告、不阻断游玩；主版本与其它平台包不含该脚本与广告调用。
- 真实广告代码进包：`gaishi-xiaoji/taptap-ad.js`（12,668 B）已进入新 H5 zip，代码调用 `tap.createRewardedVideoAd({adUnitId:'1065042',orientation:'portrait'})`，经 `load()->show()->onClose/isEnded` 发奖并处理 `onError`；`gaishi-xiaoji/index.html` 引入 `./taptap-ad.js`；主 bundle 含奖励桥接与护盾逻辑。
- 平台开关：`get-module package` 读取 `miniapp_ad_enabled` 当前值 `false`，`save-changes` 以 expected `false` 写入 `true`（`updated_fields=[miniapp_ad_enabled, developer_message]`、`stale=[]`、revision/version_id `1611033`），回读 `current_value=true`。
- 本地验证：无 SDK 时无广告入口且 390×844 / 320×568 全流程 PASS；模拟 SDK 验证提前退出不发奖、完整观看发奖并进入下一局、护盾抵挡一次虫咬后消耗、load 报错降级且游戏仍可开始；`taptap-play`、小红书、抖音包与冻结 `release/` 包 sha256 均未变化。

### 3. 小红书小工具

- 构建：`node tools/build_xiaohongshu.mjs --build` → `publish/xiaohongshu/`（6 文件）与 `publish/gaishi-xiaoji-xhs-1.0.0.zip`（345,659 B，根目录 `index.html`）。
- 关键改动：Vite 以经典 IIFE 打包（`vite.xhs.config.js`，无 `type=module`、无 import/export、无内联脚本）；清理 Three.js 内部 `fetch`/`XMLHttpRequest` 引用为离线桩；无外部网络请求；CSS 展开 `inset` 并补充 Chrome 61 回退、压缩主视觉/图标为 WebP；入口含静态首屏 `#boot-splash`（JS 执行前可见标题与玩法提示），启动后淡出；保留原 DOM 玩法界面与 Three.js WebGL 场景。
- 审计：`python <minitool-zip-builder>/scripts/audit_artifact.py publish/xiaohongshu` 与 zip 均 `PASS: 6 file(s), 0 warning(s)`。
- 无头验收：`node tools/verify_adapter.mjs publish/xiaohongshu xiaohongshu` 在 390×844 与 320×568 通过开始→触摸拖动→暂停/继续→功夫旋风→结算→重开，0 控制台错误、0 外部请求、无溢出。
- 上传：zip fileId `red_app/UiH2sIktsELzAFRbwqNEPrW4j1-q3_prp0B5LQIO9j2hvb4.zip`（md5 `189d6d2e4725396a4a47efad5103de0c`）；图标 fileId `red_skill_tool_image/JBuwz8en-azUWI5ggqkOQYLD6W3uC1jXCDdYKR0T3paDMu4.png`；封面 fileId `red_skill_tool_image/V6An7GFJGGiazx5-Ad0qlVwMnaGOyuHL4tlcrcirr0NjluI.jpg`。
- 预览：appId `6b312789f739ae0015d533e0`，二维码 `publish/xiaohongshu-publish/preview-qr.png`，预览链接 `xhsdiscover://miniTool/6b312789f739ae0015d533e0_develop?xhsMpScreenMode=full`。
- 送审：用户已授权「小红书小工具送审无需再请用户扫码确认，可直接 submit --confirm」；已执行 `redapp submit --confirm` 成功，回执 `status: submitted`、appId `6b31278afae1a5001592cc7b`、version `1.0.0`、status `1`「审核中」；`redapp status` 回查 `status=1`、`rejectReason=""`。类目 `casual_game`，名称「盖世小鸡·珍植保卫战」，简介「60秒拖动小鸡护珍植」，无额外权限。

### 4. 抖音小站

- 适配工程 `publish/douyin/`（由 `src/douyin/` + `node tools/build_douyin.mjs --build` 生成）：
  - 入口 `index.html`（仅 `canvas#game` + SDK + module `main.js`）、`openplay.json`（`detailEntry:"scenes/detail.js"`、`customDetailEntryButton:true`、竖屏）。
  - `scenes/feed.js`：Feed 沉浸流，复用原 Three.js 农场待机场景 + 自绘标题/玩法说明/主入口「开始守护」，仅支持独立单击，按 `safeArea`/`avoidAreas` 对称收窄按钮避让右侧互动列；`dy.deferFeedReady()` 首帧可交互后上报；背景单击有涟漪反馈。
  - `scenes/detail.js`：完整详情玩法（开始界面 → 60 秒对局 → 暂停/继续/重开/返回首页 → 结算界面），HUD 全部改画到独立离屏 2D Canvas 再以 CanvasTexture + 正交相机叠加（不对主 WebGL 画布取 2D 上下文）：倒计时、分数、连击、五株珍植血条（跟随 3D 投影 + 避让）、功夫旋风按钮与就绪提示、虫王来袭、Toast/浮字/阶段提示、暂停卡、结算卡（评级/分数/五株最终形态/统计/成长成果/再来一局/返回首页）。
  - 玩法逻辑复用原 `src/game/simulation.js` 与 `src/game/world.js`（数值、虫潮、五株植物、根脉守护、评级均未改动）；Three.js 固定 r160（`vendor/three160`）兼容构建；中文字体子集 `NotoSansSC-Subset.ttf`（OFL，634 字符，359,836 B）。
  - 生命周期：`dy.watchSafeArea`、`dy.onLifecycleChange` 处理 Feed/详情切换与前后台暂停恢复；切回 Feed 时若在对局中自动暂停并保留进度；`pagehide` 释放资源；WebGL context lost 处理。
  - 音频：抖音版未接入音频（原程序化 WebAudio 音效未移植，运行静音）；最高分与设置沿用 `localStorage`（未接云存档，CLI 仅提示 warning）。
- 静态校验：`douyin-interact-bridge-cli check publish/douyin --json` → `ok:true`、`errors:0`、10 warnings（localStorage、CanvasGradient 透明端点、离屏 Canvas 初始化数量、Three 内部同步 compile 扫描、API 静态追踪提示等，均不影响运行）。
- 打包：`pack` 产出 `publish/douyin/.douyin-interact-bridge-cli/douyin-interact-content.zip`（523,126 B，sha256 `66533a72782189fe636ddf455fad413cff1584a065fc5941f9ae09bb68106455`）。
- 无头自检（最终产物）：
  - `preview publish/douyin --actions publish/douyin-verify/actions.json --dpr both --evidence publish/douyin-verify/final-actions`：DPR1 与 DPR2 的 `startup/round_trip/actions` 全部 passed；5 步用例：Feed 点击自绘入口进入详情 → 点击「开始守护」进入对局（区域变化 0.90）→ 真实触摸拖动小鸡（区域变化 0.19）→ 点击暂停（区域变化 0.97）→ 点击继续守护（区域变化 0.97）；所有阶段非黑/非纯色门禁通过。
  - `preview publish/douyin --scene detail --dpr 1 --evidence publish/douyin-verify/final-detail`：独立详情冷启动 `startup=passed`。
  - 模拟器预览失败提示「预览 2 分钟内未显示互动内容画面」出现在门户 iframe（浏览器预览环境），CLI 自检与首屏样式校验均通过；模拟器通过不等于真机通过，真机安全区、手势、性能与平台审核以实际为准。
- 上传与投稿：标题「盖世小鸡 · 珍植保卫战」，封面 `publish/materials/cover-900x1200.jpg`，首屏 `publish/douyin-verify/final-actions/dpr-1-feed-first-screen.png`；`upload` 返回 task_id `7723983035657440063`、app_id `ttd542a3ff4a6ad4a221`、版本 `0.0.1`、平台处理「处理成功」、首屏样式校验 stage 3 通过；门户确认协议并点击「发布到抖音」，CLI `status` 回读 `publish_status=2`「已投稿」、`published_at=2026-12-27T15:36:18.563Z`。审核结果请在创作者中心「内容管理」查看，不以 published 字段推断审核通过。

### 5. Cloudflare Pages

- 项目 `gaishi-xiaoji`（id `08371665-9f98-4ee8-b5db-f63bf7fb790f`，账户 `10be1d93655424fcd323ee3b7b65da2c`），连接 GitHub `FunkyGod/gaishi-xiaoji` 的 `main` 分支自动构建：构建命令 `npm run build`，输出目录 `dist`，`NODE_VERSION=22`。
- 首次部署 `21717a42-a579-4299-8fb0-9fffb47ff1e5`（short `21717a42`）：queued/initialize/clone_repo/build/deploy 全部 success。
- 发布记录提交 `f60b342` 触发第二次部署 `6a5bd01b-bb1f-4e65-a236-70a3a7933206`（short `6a5bd01b`）：各阶段 success，产物含 `THIRD_PARTY_NOTICES.txt`、`art/`、`assets/`、`index.html`。
- 自定义域 `gaishixiaoji.funkygod.vip`：Pages 域名状态已生效；DNS CNAME `gaishixiaoji` → `gaishi-xiaoji.pages.dev`（proxied，record `3fcd9be32d7d265b490ee0e4af899577`）；默认域 https://gaishi-xiaoji.pages.dev 也可访问。
- 线上验证：浏览器打开 https://gaishixiaoji.funkygod.vip/ 返回标题《盖世小鸡 · 珍植保卫战》并显示开始界面（标题、玩法提示、历史最高分、开始守护按钮），静态资源从同源子路径加载正常；主版本相对资源路径已在此前发布检查中通过子目录 `/release-test/` 验证。

### 6. GitHub 开源

- 仓库：https://github.com/FunkyGod/gaishi-xiaoji （public，MIT，作者 FunkyGod）；主分支 `main`，首个提交 `0c90dbe`（feat: 盖世小鸡 · 珍植保卫战 v2.3.0），发布记录提交见 `git log`。
- 内容：`src/`（主版本与 `src/douyin/` 抖音适配源码）、`public/`（主视觉、图标、第三方许可）、`docs/`（设计、美术、测试、发布交接、发布记录）、`tests/`（E2E、模拟、截图与结果）、`tools/`（素材/打包/适配构建/验收/发布脚本）、`vendor/three160/`、`vendor/douyin/`（SDK、安全区布局、OFL 字体子集）、`index.html`、`package.json`、`package-lock.json`、`vite.config.js`、`vite.xhs.config.js`、`vite.douyin.config.js`、`README.md`、`LICENSE`。
- 脱敏：已扫描确认无本机用户目录路径、邮箱或凭据；`docs/BRIEF.md`、`docs/PUBLISH-HANDOFF.md`、`docs/UPGRADE-BRIEF.md`、`tests/README.md` 中的本机绝对路径已改为「项目根目录」等相对表述；`.gitignore` 排除 `node_modules/`、`dist/`、`publish/`、`.tmp/`、`release/`、`tools/out/`、日志与失败截图；不包含 `release/*.zip` 与本机发布产物。

### 7. B站 Toy

- 按用户 2026-12-27 明确要求「B站 Toy 暂不发布任何游戏」，本次未做适配、未登录、未授权、未提审，未查询/打扰白名单。

## 基线复核

- 冻结包 SHA-256 与 `release/manifest.json` 一致；`release/` 目录未修改（manifest 中 `projectRoot` 保持原值，未进入 Git）。
- 主版本源码、玩法数值、已验收内容未改动；`dist/` 生产构建与冻结 web 包内容一致（仅平台适配包另做压缩与容器适配）。
- 发布前基线（来源任务已验收）：浏览器回归 154/154、逻辑 96/96、固定种子完整对局 96 局、四视口及混合形态/触摸/自然 60 秒、10 轮、5 组发布检查、补充 46/46、42/42、4×CPU 降速检查；详见 `docs/RELEASE-REVIEW.md` 与 `docs/v2.3-balance-review.md`。
- 本轮平台适配包无头验收：TapTap Play 与小红书 390×844 / 320×568 全流程通过；抖音最终 ZIP 双 DPR 5 步用例 + Feed↔详情往返 + 独立详情冷启动通过。

## 已知限制与阻塞

1. **TapTap 开发者平台首次发布额度阻塞**：app `1222025` 资料、包体、素材、适龄 8+ 已就绪，隐私声明 audit `49972` 与 AI 声明 audit `544876` 审核中；`precheck-review` passed、blockers=[]；`submit-review` 被平台以「滚动 168 小时最多首次发布 10 款」拒绝（非资料/素材问题）。待额度恢复后重提即可，无需修改资料。
2. **审核等待中**：小红书 appId `6b31278afae1a5001592cc7b` v1.0.0 status=1「审核中」；抖音小站 task `7723983035657440063` 已投稿（v0.0.1），审核结果在创作者中心「内容管理」查看；TapTap 开发者平台隐私/AI 声明审核中。
3. **抖音适配差异**：抖音版无音频（原程序化 WebAudio 音效未移植）；最高分使用 localStorage 而非云存档；Feed 使用实时 3D 农场待机场景而非主视觉 PNG；门户 iframe 浏览器预览提示 2 分钟内未显示画面，但 CLI 无头自检与首屏样式校验均通过；模拟器通过不等于真机通过，真机安全区、手势、性能仍需真机验证。
4. **小红书/抖音 WebGL 性能**：小红书保留原 Three.js WebGL 场景与 DOM UI；抖音为 Three.js r160 单 WebGL 画布 + 离屏 2D HUD 叠加；未在真实 Android/iOS 手机逐项验证温度、帧率、音频与容器差异。
5. **B站 Toy**：按用户要求不发布，无需操作。
6. **TapTap Play 草稿/推荐**：社区版已上线；推荐位未申请（`ai:false` 无自动演示），不影响公开发布与游玩。

## 用户需操作 / 下一步

1. 等待 TapTap 开发者平台首次发布额度恢复后重提 app `1222025`（当前资料/包体/素材/资质已就绪，无需用户另行修改；如平台要求补充，按后台提示处理）。
2. 等待小红书小工具与抖音小站审核结果（分别用 `redapp status`、抖音创作者中心「内容管理」查看）。
3. B站 Toy 按用户要求本次不发布，无需操作。

### 2026-12-28 00:00（北京时间）回查

- 小红书小工具：appId `6b31278afae1a5001592cc7b` v1.0.0 status=1「审核中」，rejectReason 为空。
- 抖音小站：task `7723983035657440063` 仍处理成功/已投稿（0.0.1），无新增驳回或异常。
- TapTap Play、Cloudflare Pages（gaishixiaoji.funkygod.vip）、GitHub 均 HTTP 200。
- TapTap 开发者平台：app `1222025` 版本 `V-20261227` 仍 `draft`「未发布」（商店页 404），先前因账号级首次发布额度（滚动 168 小时最多首次发布 10 款）被拒，待额度恢复后重提。

### 2026-12-28 07:30（北京时间）回查

- 小红书小工具：appId `6b31278afae1a5001592cc7b` v1.0.0 `status=1`「审核中」，`rejectReason` 为空。
- 抖音小站：task `7723983035657440063`（app `ttd542a3ff4a6ad4a221`）仍处理成功/已投稿（`publish_status=2`）。
- TapTap 开发者平台：app `1222025` 版本 `V-20261227`（version_id `1611033`）仍 `draft`「未发布」；再次 `submit-review --yes` 被拒 422「发布额度不足：滚动 168 小时最多首次发布 10 款」，`log_id=f1bb0487-405e-4b29-84ba-9d8244df4d4e`（预检 `precheck passed`、`blockers=[]`，仅余额度限制；未修改资料）。待额度恢复后重提。
- https://gaishixiaoji.funkygod.vip/ 、https://play.taptap.com/p/w2fjgf-gaishi-xiaoji 、https://github.com/FunkyGod/gaishi-xiaoji 均 HTTP 200。
- 现有调度（周末 ee784eb5… / 工作日夜间 14bd16c0…）已包含《盖世小鸡》条目，继续跟踪。


### 2026-12-28 18:00（北京时间）回查：小红书小工具已发布

- 小红书小工具：appId `6b31278afae1a5001592cc7b` v1.0.0 `status=2`「已发布」，`rejectReason` 为空。
- 抖音小站：task `7723983035657440063` 仍处理成功/已投稿（0.0.1）。
- TapTap 开发者平台：app `1222025` `V-20261227` 仍 `draft`「未发布」，18:00 再次 `submit-review` 仍被拒 422「发布额度不足：滚动 168 小时最多首次发布 10 款」`log_id=38d641d3-7069-4fd5-b2af-74203b76f204`（预检 passed、blockers=[]）。
- TapTap Play、Cloudflare Pages（gaishixiaoji.funkygod.vip）、GitHub 均 HTTP 200。

### 2026-12-29 21:57（北京时间）TapTap 开发者平台可选激励视频接入

- 构建：新增独立构建 `node tools/build_taptap_platform.mjs`（`vite.taptap.config.js` + `tools/package_taptap_h5.py`），仅 TapTap 平台 H5 包注入 `src/taptap-ad.js` 与护盾奖励；其它平台包未重建。
- 包体：`publish/taptap-platform/gaishi-xiaoji-h5.zip` 349,996 B，7 条目，sha256 `006573443e142c4a001a588301a39be6f7a13bc7994dc43f69f3b287d80aaaf4`；上传得到 `h5VersionId=1055659`、`h5PackageId=418663`、`artifactId=474032`，`select-package` 绑定 main 成功并回读 `current_bindings=[{package_id:'1055659',slot:'main'}]`。
- 开关：`miniapp_ad_enabled` 从 `false` 改为 `true`（expected `false`，`stale=[]`，回读 `true`）；开发者的话同步去除「无广告」旧表述，改为说明自愿激励视频。
- 广告位与状态：`ad-config` 返回 `selected_space_id=1065042`、`status=active`、`ad_spaces=1065044/1065042`；`development integrate ads --check` `check_status=completed`；应用仍 `unpublished`，草稿 `V-20261227` `draft`（未上线，无线上收益）。
- 预检：`precheck-review` `preaudit_status=passed`、`preaudit_passed=true`、`blockers=[]`，仅 1 条 `QUALIFICATION_FACTS_UNCONFIRMED(has_ai_content)` 提醒。
- 提审：`submit-review --yes` 仍被平台 422 拒绝（发布额度不足：滚动 168 小时最多首次发布 10 款，log_id `d7849dcd-355f-407c-8c52-8003b9b97acc`）；草稿保留，待额度恢复后重提。
- 线上现状：未发布上线，广告不产生线上收益，不宣称已生效或已有收益。


### 2026-12-30 07:35（北京时间）回查

- 《盖世小鸡·珍植保卫战》TapTap 开发者平台 app 1222025 草稿 V-20261227（1611033，广告开关 true、代码入包、预检 passed）07:35 再次 submit-review 仍被额度 422 拒（log_id 6194ee15-b286-4ab9-9642-140044490a6c）；其它平台无变化。

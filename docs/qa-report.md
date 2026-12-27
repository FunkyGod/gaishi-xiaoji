> **当前版本 v2.3**：五株分布、上下半屏落虫、分散转火、降低伤害与根脉守护已落地。最新结果与证据见 [v2.3 竖屏与难度报告](v2.3-balance-review.md)；以下为历次版本记录，当前结构化回归结果位于 `tests/last-run.json`。

# 《盖世小鸡 · 珍植保卫战》v2.0 QA 验收报告

- 测试时间：2026-12-27（UTC+8 12:14 完成最终通过轮次）
- 被测版本：`http://127.0.0.1:5180/?debug=1`（Vite 开发服务已监听，脚本直接复用；未触碰 5173/4174/4180）
- 测试环境：本机 Chrome（`C:/Program Files/Google/Chrome/Application/chrome.exe`）headless + 项目已安装 `playwright-core`；桌面上下文 `deviceScaleFactor=1`，移动上下文 `deviceScaleFactor=2, hasTouch=true, isMobile=true`
- 测试脚本：`tests/e2e.mjs`（说明见 `tests/README.md`）
- 运行命令：`node tests/e2e.mjs`
- 结构化结果：`tests/last-run.json`；完整输出：`tests/run.log`
- 被测源码状态：`src/main.js`、`src/game/simulation.js`、`src/game/config.js` 于 2026-12-27 12:09:17 更新（Lead 修正 `getState().plants[].hp` 为 `Math.round(hp*10)/10`）后未再变动

> **Lead 生产构建复测（2026-12-27 12:24）**：最终 `dist/` 运行在 `http://127.0.0.1:4180/` 上复测——`tests/e2e.mjs` **154/154**、`tools/e2e-v2.mjs` **38/38**、`tools/e2e-lead.mjs` **46/46**、`tools/sim-test.mjs` **96/96** 全部通过（`tests/last-run.json` 与 `tests/run.log` 为生产预览复测结果）。P1-1（S 副评语）、P1-2（非目标植物避让 1.35）、P2-1（360 血条间距）、P2-2/P2-3 已按 `docs/growth-review.md` 修复并包含在本次构建中。

> **Lead v2.1 精修复测（2026-12-27 17:00，最终构建）**：落地 `docs/art-review-v2.md` 全部 P0/P1/P2 中的高价值项——DOM 预警告警徽标 + 生长点胶囊底板、`bloomOpen` 延后开瓣/含苞收拢与转色、盛放侧花/侧果/第三滴露外移、落点环 1.25u 间距 + 深色描边/饱和主题色、虫王经过时血条自动上移避让、死亡血条显示 `0`、A 级有受创时动态副评语、结算字号提升、小鸡虹膜与腰带飘带微调、完美守护 `bloom` 音效。重建 `dist/` 后在 `http://127.0.0.1:4180/` 复测：`tests/e2e.mjs` **154/154**（已同步死亡血量文本断言）、`tools/e2e-v2.mjs` **38/38**、`tools/e2e-lead.mjs` **46/46**、`tools/sim-test.mjs` **96/96** 全部通过；`tools/mobile-stress.mjs` 验证 320×568 菜单/游戏/结算无溢出且按钮可见，4× CPU 降速下自适应清晰度生效、拖动正常、无 console error（`tests/last-run.json` / `tests/run.log` 为本次生产预览复测结果）。

> **Lead v2.2 动作与状态可读性精修复测（2026-12-27 17:15，最终构建）**：小鸡体型放大并重做三段式啄击/移动/满槽展翼与羽光；开发精修五种虫模型（体积放大、三态姿态、反光/眼斑/折腿/描边）；新增已落地虫地面状态环（爬行=目标植物色、啃咬=红脉冲）、全虫种下落拖尾、受击冲击光、虫王 5 格生命状态条（DOM，跟随/掉格/隐藏）与植物盆底光环降亮。重建 `dist/` 后在 `http://127.0.0.1:4180/` 复测：`tests/e2e.mjs` **154/154**、`tools/e2e-v2.mjs` **42/42**（新增虫王状态条 4 项）、`tools/e2e-lead.mjs` **46/46**、`tools/sim-test.mjs` **96/96** 全部通过；`tools/mobile-stress.mjs` 320×568 无溢出且按钮可见、4× CPU 降速自适应生效、无 console error。

## 结论

**通过：154 / 154 项检查全部通过（390×844：79 项；360×800：61 项；360×640：14 项），0 失败，0 console error，0 pageerror，0 4xx/5xx，0 失败请求。**

v2.0 核心机制全部在真实浏览器中验证通过：
- 虫子从任意开放空地降落（100 次采样全部合规、四象限均衡、避开植物/小鸡/其它落虫），落地后 `seek` 爬向目标植物攻击位再 `bite` 啃咬掉血；下落 `fall` 阶段不可被啄。
- 植物随时间生长：`growth=elapsed/40`、8/22/38s 阶段切换、血条 4 格与主标签同步、每株独立阶段轻提示（3 条、不占 toast、约 0.9s 消失、跳阶段不刷屏）。
- 四形态阈值按严格不等式正确切换（80.2/81/80/50.1/50/0.1/0 全部符合 `formForHp`），不串株、不提前降级。
- 结算新增每株最终形态名、成长成果四项计数与「完美守护」显示/隐藏均正确，评级逻辑不受成长影响。
- 真实鼠标与真实触摸（CDP touchStart/Move/End + z−0.46 补偿）都能追上并啄杀落地虫。
- 390×844、360×800、360×640 布局无溢出，血条 96px 不重叠、不被顶栏/功夫按钮遮挡；360×640 结算按钮完整可见无需滚动，四角最远落点触摸可达。
- v1 旧功能（连击/功夫/旋风/暂停冻结/音效开关/最高分/结算/重开）回归全部通过。

**最终通过轮次未发现功能性缺陷。**

## v2 新增检查项与实测证据

### 1. 开局与血条（三视口）

| 检查项 | 结果 | 实测证据 |
| --- | --- | --- |
| 开局植物状态：growth≈0 / stage=0 / 幼苗 / radiant / 盛放 / hp=100 | PASS ×3 视口 | 390: growth 0.0046、stage 0、stageName 幼苗、form radiant、formName 盛放 |
| 血条 `data-stage=0/data-form=radiant/data-label=幼苗`、`plant-form-i` 文本、4 个 `.pip` 仅 1 格亮、`data-filled=1`、aria「生长阶段 1/4：幼苗」、血条 aria 含名称/阶段/形态/生命 | PASS ×3 视口 | 三株均为 `[幼苗, 0, radiant, 1 格, 生长阶段 1/4：幼苗]` |
| 血条宽 96px、三株不重叠、不被顶栏/功夫按钮遮挡、在视口内 | PASS ×3 视口 | 390/360×800/360×640 宽度均 `[96,96,96]`，overlap=false，furyOverlap=false，inViewport=true，belowTopbar=true |

### 2. 生长阶段 8 / 22 / 38s（390×844、360×800 均执行）

| 时刻（实测 elapsed） | stage / stageName | growth 实测 | 血条标签 / 点亮格 | 轻提示 | 结果 |
| --- | --- | --- | --- | --- | --- |
| 7.17s | 0 / 幼苗 | 0.1792（=elapsed/40） | 幼苗 / 1 格 | — | PASS |
| 8.24s | 1 / 抽芽 | 0.2059（=elapsed/40） | 抽芽 / 2 格 / data-stage=1 | 3 条「植物名 · 抽芽」，不占 toast，908ms 消失 | PASS |
| 21.32s | 1 / 抽芽 | 0.5329 | 抽芽 / 2 格 | — | PASS |
| 22.15s | 2 / 含苞 | 0.5537 | 含苞 / 3 格 / data-stage=2 | 3 条「植物名 · 含苞」，不占 toast | PASS |
| 37.32s | 2 / 含苞 | 0.9329 | 含苞 / 3 格 | — | PASS |
| 38.10s | 3 / 成熟 | 0.9525 | 盛放（满血 radiant）/ 4 格 / data-form=radiant | 3 条「植物名 · 成熟」，不占 toast | PASS |
| 直接跳到 38.1s（完美局） | 3 / 成熟 | — | — | 仅 3 条「成熟」，无抽芽/含苞补发 | PASS |

- 阶段轻提示元素位于 `#float-layer`，`closest('#toast') === null`；`#toast` 未显示且文本不含阶段名。
- 360×800 实测同一组检查全部通过（8s 提示 993ms 消失、38s growth 0.9537）。

### 3. 四形态阈值（`setPlantHp`，390×844 与 360×800 均执行）

| 输入 hp | 期望 form / 主标签 | 实测（390） | 结果 |
| --- | --- | --- | --- |
| 80.2 | radiant / 盛放（显示 81） | form=radiant、hp=80.2、hpText=81、label=盛放、pips=4；其余两株仍 radiant/盛放 | PASS |
| 81 | radiant / 盛放 | radiant | PASS |
| 80 | healthy / 茁壮（显示 80） | form=healthy、hp=80、hpText=80、label=茁壮 | PASS |
| 50.1 | healthy / 茁壮（显示 51） | form=healthy、hp=50.1、hpText=51、label=茁壮 | PASS |
| 50 | stressed / 受创（显示 50，4 格保留） | form=stressed、hp=50、hpText=50、label=受创、pips=4 | PASS |
| 0.1 | stressed / 受创（显示 1） | form=stressed、hp=0.1、hpText=1 | PASS |
| 0 | withered / 枯萎（alive=false、血条「枯萎」、aria 已枯萎、4 格置灰保留） | form=withered、alive=false、finalFormName=枯萎了、barDead=true、growthDead=true、pips=4、aria「月露藤，已枯萎，形态：枯萎」 | PASS |
| 90 / 60 / 0 组合 | 盛放 / 茁壮 / 枯萎 | 标签 `盛放/茁壮/枯萎`、data-form `radiant/healthy/withered`、均 4 格亮 | PASS |

> 说明：按 Lead 校对后的口径与源码 `formForHp`（hp>80 radiant / hp>50 healthy / hp>0 stressed / else withered），80.2 属 radiant，测试已按此断言。

### 4. 空地落点分布（390×844，100 次采样 = 5 批 × 20 只，5 类虫各 20 只）

| 检查项 | 结果 | 实测证据 |
| --- | --- | --- |
| 全部在 `x∈[-2.8,2.8]`、`z∈[-1.75,3.1]`，字段完整（landX/landZ/startX/startZ/attackX/attackZ/facing/maxHp/hp/state=fall/targetPlant） | PASS | count=100，inBounds=true，fieldsOk=true；maxHp 与虫种一致（1/2/1/1/5） |
| 下落水平漂移 ≤0.4（start→land） | PASS | maxDrift=0.267 |
| 避开植物排除区（目标株 ≥ landingMin：普通 1.35、飞蝗 1.6、虫王 1.65；其余株 ≥1.2） | PASS | 100/100 合规 |
| 避开小鸡排除区（普通 ≥1.15、虫王 ≥1.5，小鸡移至 (-2.53,3.26) 附近） | PASS | 100/100 合规 |
| 四象限覆盖均衡（每象限 ≥6）且三株目标均被锁定 | PASS | quad `{lb:23, rb:22, lf:21, rf:34}`，targetCounts `[33,33,34]` |
| 100 个落点投影在屏幕内、不被顶栏/功夫按钮遮挡 | PASS | 100/100 投影合规 |
| 落点预警环截图 | PASS | `tests/screenshots/landing-390x844.png`（主题色虚线环+中心图标+下落虫） |

### 5. 下落不可啄 / 爬向植物 / 啃咬掉血（390×844）

| 检查项 | 结果 | 实测证据 |
| --- | --- | --- |
| `state=fall` 不可被啄：小鸡赶到落点下方仍不掉血，落地后可被啄杀 | PASS | fallHpOk=true、sawCloseDuringFall=true、落地状态 seek、随后击杀加分成功 |
| 落地后沿直线爬向目标植物攻击位（fall→seek→bite） | PASS | 飞蝗 land→attack 距离 2.03；seek 时距攻击位 1.934 → 递减；bite 时 dAttack=0、距目标植物 0.7944（≈0.78+体型修正） |
| 到达后啃咬对应植物掉血，其它两株不掉血 | PASS | 目标株 1：hp 100→98.8；株 0、2 保持 100 |

### 6. 结算与成长汇总（390×844 与 360×800 混合形态；390 另有完美/枯萎）

| 场景 | 结果 | 实测证据 |
| --- | --- | --- |
| 混合 radiant/healthy/stressed（HP 90/60/30，评级 A） | PASS | 每株形态名 `华彩盛放/茁壮成长/带伤坚持`；`lastResult.plants` 各 `growth=1, stage=3`；`growthSummary={radiant:1,healthy:1,stressed:1,withered:0,perfect:false}`；计数 `1,1,1,0`（和=3）；完美守护 hidden 且不可见；growth-hint「再少受点伤，让三株都盛放，就能解锁「完美守护」！」；rank-hint「还差 1345 分就能冲上 S！」 |
| 完美守护（HP 95/90/85，三株全 radiant，评级 A） | PASS | `growthSummary={radiant:3,healthy:0,stressed:0,withered:0,perfect:true}`；计数 `3,0,0,0`；`perfect-guard` 可见且文本「完美守护」；三株「华彩盛放」；rank A（不受成长影响）；rank-hint「还差 1400 分就能冲上 S！」；growth-hint「三株已全部盛放，再拿 1400 分就是双喜临门！」；无溢出 |
| 枯萎（HP 90/40/0，2 株存活，评级 B） | PASS | 形态名 `华彩盛放/带伤坚持/枯萎了`；计数 `1,0,1,1`（和=3）；`summary.withered=1, perfect=false`；完美守护 hidden 且不可见；枯萎卡片 `.dead`；rank B；rank-hint「三株全活 + 1400 分即可获得 S，下次一株都别丢！」；growth-hint「少受伤才能长得盛放，下局把三株都养到最好看！」 |
| 完美局重开 | PASS | 结算层隐藏、完美徽标不可见、血条回到幼苗/1 格/100 血 |
| 结算「返回首页」 | PASS | 回到菜单、结算层隐藏、最高分保留（menu-best=55，localStorage=55） |
| 结算层几何（混合/完美/枯萎/360×640） | PASS | 无横向/纵向溢出，关键元素与按钮在视口内；360×640 卡片 top 75.9 / bottom 564.7，按钮 bottom≈550.8 ≤ 640，overlay 无需滚动 |

### 7. 真实鼠标 / 真实触摸（390×844）

| 检查项 | 结果 | 实测证据 |
| --- | --- | --- |
| 真实鼠标拖动移动小鸡 | PASS | (-0.85,2.35)→(1.53,3.60)，位移 2.69；落点命中 `CANVAS#scene` |
| 键盘方向键移动 | PASS | ArrowRight：x 1.57→2.75（dx=1.19） |
| 鼠标拖到落地虫位置啄杀 | PASS | aphid land(-1.14,1.74)→bite 后投影 (264.7,429.5)，拖过去 kills 0→1、score 0→10、fury 0→10 |
| 真实触摸（CDP touchStart/Move/End）拖向落地虫 | PASS | 触摸目标 `project(bug.x, bug.z+0.46)`=(218.4,455.5)，`chicken.tx/tz` 与虫坐标误差 compErr=0.001；小鸡追上并啄杀：kills 0→1、score 0→20、chickenToBug=0 |
| 360×640 四角最远落点触摸可达 | PASS | (±2.8,3.1) 投影 (319,409)/(41,409)，(±2.8,-1.75) 投影 (292,283)/(68,283)，均命中 `#scene`，触摸后 tx/tz 精确等于目标坐标 |

### 8. 旧功能回归（390×844 与 360×800）

| 检查项 | 结果 | 实测证据 |
| --- | --- | --- |
| 点击 start-button 进入 playing、HUD 可见、无溢出 | PASS | app.dataset.state=playing，overflowX/Y=0 |
| 音效按钮 aria-pressed 切换并恢复 | PASS | `false -> true -> false` |
| 功夫满槽 ready（`aria-disabled=false`、`aria-valuenow=100`、文案正确） | PASS | 两视口一致 |
| 旋风清场：bugs 3→0、score 10→55、fury=0、furyActive>0 | PASS | 390/360×800 均通过 |
| 暂停：暂停层可见、按钮定位唯一、无溢出；1.2s 内 timeLeft 与 growth/stage 完全冻结 | PASS | 390: 54.380→54.380，growth 0.1405→0.1405；360×800: 54.690→54.690，growth 0.1327→0.1327 |
| 继续后恢复 playing 且计时继续减少 | PASS | 390: 54.38→54.31；360×800: 54.69→54.62 |
| 结算分数与局内一致、timeLeft=0、按钮「再守一局」「返回首页」 | PASS | 390/360×800 score=55；restart/home 仅结算层可见各 1 个 |
| 重开（按钮/调试）状态与血条重置 | PASS | timeLeft≈59.9、score=0、kills=0、fury=0、plants 100/radiant/stage0、DOM timer=60、score=0、血条 幼苗/1 格 |
| 360×640 菜单/游戏/结算布局、重开 | PASS | 无溢出；按钮完整可见；重开重置成功 |

## 截图证据（最终通过轮次，共 24 张）

目录：`tests/screenshots/`

| 视口 | 文件 | 说明 |
| --- | --- | --- |
| 390×844 | `menu-390x844.png` | 开始界面（v2 文案、主视觉） |
| 390×844 | `stage1-note-390x844.png` | 8s 三株「· 抽芽」轻提示（不占顶部 toast） |
| 390×844 | `radiant-390x844.png` | 38s 成熟满血「盛放」、4 格全亮 |
| 390×844 | `forms-390x844.png` | 盛放/茁壮/枯萎 三形态同屏 |
| 390×844 | `gameplay-390x844.png` | 自动啄食后的战斗画面 |
| 390×844 | `fury-390x844.png` | 功夫 100/100 ready |
| 390×844 | `fury-active-390x844.png` | 旋风释放清场 |
| 390×844 | `landing-390x844.png` | 空地落点预警环（主题色虚线环+图标）+ 下落虫 |
| 390×844 | `crawling-390x844.png` | 落虫爬向植物攻击位 |
| 390×844 | `result-390x844.png` | 混合形态结算（华彩盛放/茁壮成长/带伤坚持，计数 1/1/1/0） |
| 390×844 | `result-perfect-390x844.png` | 完美守护结算（3/0/0/0，金色「完美守护」） |
| 390×844 | `result-withered-390x844.png` | 枯萎结算（华彩盛放/带伤坚持/枯萎了，计数 1/0/1/1） |
| 390×844 | `touch-kill-390x844.png` | 真实触摸追杀死落地虫后的画面 |
| 360×800 | `menu-360x800.png`、`stage1-note-360x800.png`、`radiant-360x800.png`、`forms-360x800.png`、`gameplay-360x800.png`、`fury-360x800.png`、`fury-active-360x800.png`、`result-360x800.png` | 360×800 全流程与布局证据 |
| 360×640 | `menu-360x640.png`、`gameplay-360x640.png`、`result-360x640.png` | 短屏菜单/游戏/结算布局证据 |

人工抽查：`forms-390x844.png` 可见三株形态差异（盛放花/茁壮果/枯萎灰暗）与血条 3 行（名称+标签+血量、血条、4 格）；`landing-390x844.png` 可见三色虚线落点环、中心植物图标与空中落虫；`stage1-note-390x844.png` 可见三条独立轻提示；`result-perfect-390x844.png` 可见金色「完美守护」、成长成果与双提示且无溢出；`touch-kill-390x844.png` 可见触摸后小鸡在植物旁啄杀。

## Console 摘要

- `console.error`：0（三个视口）
- `pageerror`：0
- 4xx/5xx 响应：0；失败请求：0
- `console.warn`：390×844 出现 4 条 Chromium headless 软渲染的 WebGL 驱动性能提示 `GPU stall due to ReadPixels`（截图读回像素导致，非应用错误）；360×800、360×640 为 0 条。
- 普通 log：每页面 2 条常规信息。

## 性能参考

Headless SwiftShader 软渲染下约 23 fps（390×844 约 23 fps，360×800 约 23 fps），仅作低帧率环境稳定性参考；真实手机/GPU 环境未测量。低帧率下 `dt` 上限 0.12 追赶正常，所有状态轮询均未超时。

## 发现的问题 / 观察

1. **最终通过轮次未发现功能性缺陷**：154 项全部通过，无需开发者修复的问题。
2. **测试过程中出现的非缺陷失败（已排除）**：
   - `setPlantHp(0, 80.2)` 曾按旧文档笔误期望 healthy；按严格不等式应为 radiant，Lead 已修正文档，测试已改为断言 80.2→radiant、80→healthy、50.1→healthy、50→stressed。
   - 一次运行中 Lead 正在更新 `src/game/simulation.js`，Vite HMR 重载页面导致该轮测试中断；源码稳定后复测全绿。
   - headless 下 rAF 间隔不均，阶段边界测试已改为在边界内采样并用同帧 `elapsed` 校验 `growth` 公式、等待 DOM 同步后再断言。
3. **低优先级观察（非缺陷）**：
   - 390×844 的 WebGL `ReadPixels` 性能 warn 来自 headless 截图，不影响页面逻辑。
   - 阶段轻提示（`.stage-note`）出现时位于植物血条上方附近，截图中与血条区域接近但仍可读；不阻塞操作。
   - 重开后结算层被隐藏、完美徽标不可见；下一局结算会全量覆盖形态名/计数/完美状态（已用完美→重开→枯萎流程验证不残留可见内容）。

## 未覆盖 / 建议后续补测

- 真实音频输出听感（仅验证 `sound-button` 的 `aria-pressed` 切换；`grow` 音效每阶段最多一次未通过音频抓取验证）。
- 完整 60 秒自然倒计时到点（本轮用 `setTime(0.05)` 加速结算；计时递减/暂停冻结/严格归零已测）。
- 分数达到 S 阈值（≥1400）的结算路径（无调试加分接口，未构造 S 局；已验证 S 提示文案与完美+非 S 组合）。
- 五种虫子的逐项数值（甲虫 2 血、虫王 5 血与击杀分数、金翅蛾 +1 秒/额外功夫值、连击倍率公式、旋风对虫王伤害）未逐一断言；本轮验证了 5 类虫落点字段/maxHp、青蚜虫击杀 +10、旋风清场与混合/完美/枯萎结算。
- 3D 形态过渡动画（0.25–0.3s 淡出）与真实设备 60fps 性能（仅截图层面的形态/阶段可辨与 headless ~23fps 参考）。
- `npm run build` 与生产预览（属构建验收，本脚本只测开发服务 5180）。

# 端到端验收测试（tests/）

真实浏览器（本机 Chrome headless + 项目已安装的 `playwright-core`）对《盖世小鸡 · 珍植保卫战》v2.3 做全流程验收。

当前生产预览为本项目的 4180 端口。PowerShell 中可用 `$env:BASE_URL='http://127.0.0.1:4180'; node tests/e2e.mjs` 复用已启动的生产服务。脚本保留禁止自动占用 4180 的保护；它不会因此拒绝复用正常响应的服务。

补充检查：`npm run test:balance`、`npm run test:portrait`、`node tools/release-check.mjs`；后两项默认复用 4180。发布前记录保存在 `tests/results/`。

## 运行方式

在项目根目录 `项目根目录` 下执行：

```bash
node tests/e2e.mjs
```

可选环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `BASE_URL` | `http://127.0.0.1:5180` | 被测地址（v2 开发服务）。**默认 5180**；5173（风铃马场）、4174、4180 属于其它项目/端口，脚本拒绝自动启动或访问，也不会关闭已有服务。 |
| `CHROME_PATH` | `C:/Program Files/Google/Chrome/Application/chrome.exe` | 本机 Chrome 可执行文件路径。 |

脚本特性：

- 若 `BASE_URL` 未监听，会自动后台执行 `npx vite --host 127.0.0.1 --port 5180 --strictPort`，日志写到 `tests/vite-5180.log`，测试结束后关闭自己启动的进程；若 5180 已有服务则直接复用，不会重复启动。
- 不执行 `npm install`（依赖 `playwright-core` 已随项目安装）。
- 所有等待都基于 `waitForFunction` 轮询 `window.__GAISHI_DEBUG__.getState()` / DOM，并带宽裕超时；页面加载阶段最多等待约 3 分钟，仍不满足就截图并输出阻塞原因，不会无限挂起。
- 阶段/形态/血量断言均以“同一帧状态快照”校验（`growth = min(1, elapsed/40)`，形态按 `formForHp` 严格不等式），并等待 DOM 同步刷新，避免 headless 帧间隔不均导致的竞态。
- 退出码：`0` 全部通过；`1` 存在失败项；`2` 环境/服务器/Chrome 不可用。

## 覆盖内容

### A. 390×844（全量 v2，79 项）

1. **加载与菜单**：HTTP 200；无 `console error`、`pageerror`、4xx/5xx、失败请求；`key-art.png` 真实加载（1080×1920，无裂图）；v2 文案（第 2 条提示「守护珍植 / 少受伤，更盛放」、按钮副文案「60 秒 · 少受伤，养出三株盛放」、底部「少伤盛放」）；DOM 几何无溢出；`sound-button` 切换 `aria-pressed` 并恢复。
2. **开局植物**：`getState().plants[]` 为 `growth≈0 / stage=0 / stageName=幼苗 / form=radiant / formName=盛放 / hp=100`；血条 `data-stage=0 / data-form=radiant / data-label=幼苗`、`plant-form-i` 文本「幼苗」、`plant-growth-i` 4 个 `.pip` 仅 1 格亮、`data-filled=1`、aria「生长阶段 1/4：幼苗」；血条宽 96px、三株不重叠、在视口内且不被顶栏/功夫按钮遮挡。
3. **生长阶段 8/22/38s**：在 7.0s / 8.05s / 21.2s / 22.05s / 37.2s / 38.05s 验证 `growth = elapsed/40`、`stage/stageName`、血条主标签（幼苗→抽芽→含苞→盛放）、4 格点亮数（1→2→3→4）与 aria；每个阶段时刻出现 3 条 `.stage-note`（`星辉兰/虹彩果/月露藤 · 抽芽/含苞/成熟`），位于 `#float-layer`、不占 `#toast`，约 0.9s 后自动消失；直接跳到 38s 只触发 3 条「成熟」提示，不补发/刷屏。
4. **四形态阈值**（原始 hp 严格不等式，`setPlantHp`）：80.2→radiant/盛放（显示 81）、81→radiant、80→healthy/茁壮（显示 80）、50.1→healthy（显示 51）、50→stressed/受创（显示 50）、0.1→stressed（显示 1）、0→withered/枯萎（alive=false、血条形态标签「枯萎」且生命值显示「0」、aria 已枯萎、4 格保留置灰）；单株掉血不串株；`hp 90/60/0` 组合标签为 盛放/茁壮/枯萎。
5. **v1 回归**：点击开始进入 playing；真实鼠标拖动位移 >0.25；键盘 ArrowRight 位移 >0.18；`spawnBug('aphid')` 带 v2 字段（landX/landZ/start/attack/maxHp/facing），等其落地到 bite 后用 `project(bug.x,bug.z)` 定位并真实鼠标拖动啄杀（kills/score 增长）；`forceFury()` 后按钮 ready、点击旋风清场且加分、fury 清零；暂停冻结计时与 `growth/stage`，暂停层按钮唯一，继续恢复计时；结算（`setTime(0.05)`）显示分数/评级/按钮；结算层按钮定位唯一；重开后状态与血条/生长全部重置。
6. **结算与成长汇总**：
   - 混合（radiant/healthy/stressed）：`lastResult.plants[]` 含 `form/formName/finalFormName/growth=1/stage=3`；每株卡片 `result-plant-form-0..2` 为 华彩盛放/茁壮成长/带伤坚持；成长成果四项计数 1/1/1/0（和=3）；`growthSummary={radiant:1,healthy:1,stressed:1,withered:0,perfect:false}`；完美守护隐藏；成长提示与冲 S 提示正确；评级 A 不受成长影响。
   - 完美（三株 HP>80）：`perfect=true`、计数 3/0/0/0、`perfect-guard` 可见且文本「完美守护」、三株「华彩盛放」；非 S 时评级仍为 A、双提示「还差 1400 分…」「三株已全部盛放…双喜临门」；重开后结算层隐藏、完美徽标不可见、血条回幼苗/1 格。
   - 枯萎（90/40/0）：形态名 华彩盛放/带伤坚持/枯萎了，计数 1/0/1/1，完美隐藏，枯萎卡片 `.dead`，评级 B，提示文案正确，无 NaN/undefined；结算「返回首页」回菜单并保留最高分。
7. **空地落点分布**：冻结刷怪后连续 5 批 × 20 = 100 次采样（青蚜虫/赤壳甲虫/飞蝗/金翅蛾/独角虫王各 20 只），验证：全部在 `x∈[-2.8,2.8]`、`z∈[-1.75,3.1]`；`start→land` 水平漂移 ≤0.4；避开植物排除区（目标株 ≥ landingMin 1.35/1.6/1.65，其余株 ≥1.2）与小鸡排除区（普通 ≥1.15、虫王 ≥1.5）；四象限覆盖均衡（每象限 ≥6）且三株目标均被锁定；`landX/landZ/startX/startZ/attackX/attackZ/facing/maxHp` 字段完整；100 个落点投影均在屏幕内且不被顶栏/功夫按钮遮挡；落点预警环截图。
8. **下落不可啄 + 爬向植物**：小鸡赶到落点正下方时 `state=fall` 的甲虫不掉血，落地后转 `seek/bite` 被啄杀；飞蝗 `fall→seek→bite`，沿直线爬近 `attackX/attackZ`（距离递减），到达攻击位后 `dAttack=0`、距目标植物约 0.79，啃咬使对应植物掉血且其它两株不受影响。
9. **真实触摸**：独立移动端上下文（`hasTouch/isMobile`），通过 CDP `Input.dispatchTouchEvent`（touchStart/Move/End）在 390×844 下拖向落地虫的 `project(bug.x, bug.z+0.46)`（补偿触摸上移 0.46），验证 `chicken.tx/tz` 命中目标坐标（误差 0.001）、小鸡追上并啄杀。

### B. 360×800（v1 全流程 + v2 布局，61 项）

与 A 共享：菜单/v2 文案/音效/开始/开局血条/阶段 8-22-38s 与轻提示/四形态阈值/重开重置/鼠标+键盘/啄食/旋风/暂停冻结/结算混合形态与成长汇总/重开重置/console 检查；并验证 360×800 下血条 96px 不重叠、不被顶栏/功夫按钮遮挡、结算层无溢出。

### C. 360×640（短屏布局 + 触摸可达，14 项）

- 菜单 v2 文案完整、无溢出、开始按钮完整在视口内；
- 游戏内 `hp 90/60/0` 时三株血条仍 96px、互不重叠、不被顶栏/功夫按钮遮挡、无溢出，标签 盛放/茁壮/枯萎、4 格亮；
- 四角最远落点 `(±2.8, 3.1)` 与 `(±2.8, -1.75)` 用 `project(x, z+0.46)` 触摸后均精确到达（屏幕内且命中 `#scene`）；
- 结算：成长成果/形态名/计数正确；「再守一局」「返回首页」完整在视口内、无横向/纵向溢出、无需滚动；
- 重开按钮可用且状态/血条重置；console 检查。

## 产物

- `tests/screenshots/`：24 张（最终通过轮次）
  - 390×844：`menu`、`stage1-note`、`radiant`、`forms`、`gameplay`、`fury`、`fury-active`、`landing`、`crawling`、`result`（混合）、`result-perfect`、`result-withered`、`touch-kill`
  - 360×800：`menu`、`stage1-note`、`radiant`、`forms`、`gameplay`、`fury`、`fury-active`、`result`
  - 360×640：`menu`、`gameplay`、`result`
  - 失败时额外保存 `failure-<视口>.png`；加载阻塞时保存 `blocked-<视口>.png`。
- `tests/last-run.json`：最近一次运行的完整结构化结果（每项检查、console 摘要、截图路径、帧率参考）。
- `tests/run.log`：最近一次运行的完整控制台输出。
- `tests/vite-5180.log`：仅当脚本自行启动 vite 时生成。

## 说明

- Headless 软渲染帧率约 20–23 fps，游戏逻辑以 `dt` 上限 0.12 追赶；脚本不硬等固定秒数，全部轮询状态并给足超时。
- 阶段边界测试使用稍远离边界的时刻（7.0/8.05/21.2/22.05/37.2/38.05s）并以同一帧 `elapsed` 校验 `growth` 公式，避免在边界处读到上一帧旧值。
- 脚本只读取/操作页面与 `tests/**` 产物，不修改任何源码。
- 人工复核请以 `docs/qa-report.md` 与 `tests/last-run.json` 为准。

# XR·151｜X线成像技术及设备 · 课程刷题档案

> 151 道课程原题，7 个知识模块。把每一道错题，看穿。

**在线使用：** <https://alsbania.github.io/x-ray-question-bank/>

一个零后端、零登录、可直接放在 GitHub Pages 上的刷题网页。答完一题立刻看到正确答案、**逐项选择理由与错因**；做错的题会自动进入错题本，答对重练后标记为“已掌握”。另外提供**考前速记**、**收藏夹**，以及包含进度/错题/收藏的本地 JSON 备份。

![学习台：深色观片灯主视觉与学习进度](docs/screenshots/home.jpg)

| 刷题：即时反馈与逐项理由 | 错题本：待巩固 / 已掌握 |
| --- | --- |
| ![答题结果：错因诊断、正确答案理由与原题解析](docs/screenshots/practice.jpg) | ![错题本：错题卡片、错因和重练入口](docs/screenshots/wrongbook.jpg) |
| **考前速记：知识框架、必背数字与易混辨析** | **收藏夹：按模块筛选与集中重练** |
| ![考前速记：7 个模块的核心框架与必背要点](docs/screenshots/handbook.jpg) | ![收藏夹：想再看一眼的题留在这里](docs/screenshots/favorites.jpg) |
| **手机答题：收起大标题，普通题一屏内作答** | **提交后：反馈即时出现，“下一题”固定在拇指区** |
| ![手机答题页：390px 宽度下的紧凑布局与底部确认栏](docs/screenshots/mobile-practice.jpg) | ![手机答题结果：逐项反馈与底部固定下一题按钮](docs/screenshots/mobile-result.jpg) |

> 截图来自当前静态版本。手机宽度（≤760px）下自动切换为紧凑答题布局，答题卡变为抽屉；桌面端保持原有版式。

## 它能做什么

- **151 道课程原题**：单选 60、多选 48、判断 43；按 7 个模块编排，另有「全部题目」「随机 20 题」「错题重练」「单题重练」等练习方式。
- **答后即讲**：每题提交后立即显示——
  - 你的答案与标准答案；
  - 正确选项**为什么选**、你误选的选项**错在哪**；
  - 其余干扰项为什么错（可展开）；
  - 原题解析、一句话必记考点、易错类型标签；
  - 个别题的**课程口径说明**（不改变平台标准答案）。
- **自动错题本**：答错自动收录；保留答错次数、上次误选和最近答错时间；重练答对后归入“已掌握”，再次答错会回到“待巩固”；支持筛选、展开逐项解析、单题重练和撤销移出。
- **基础收藏**：刷题时点星标即可收藏；独立收藏页支持按模块筛选、展开答案与解析、单题重练和重练全部收藏。
- **精简考前速记**：7 个模块分别给出知识框架、必背要点、数字与对比、易混辨析、可展开答案的考前自测；由《重点复习资料》和《10页精华版》整理。
- **本地优先**：无需账号；进度、错题、收藏保存在当前浏览器。支持导出 JSON 备份，导入前显示备份摘要并要求确认，适合换浏览器/设备时手动迁移。
- **为键盘和手机准备**：`A–E` 选择/切换、`1/2` 判断、`Enter` 确认、`→` 下一题；手机端答题卡为抽屉，支持 `Esc` 关闭。手机答题页另有一层紧凑布局：收起大标题，压缩题干/选项/反馈间距，把「确认答案 / 下一题」固定在拇指区，普通单选题和判断题尽量一屏完成。
- **开源可复用**：静态资源与数据都在仓库里，无构建依赖；fork 后启用 GitHub Actions 即可部署自己的 GitHub Pages。

当前版本**不包含**整套计时模拟考试、题目搜索、账号登录/云同步和非技术用户的在线题库后台。完整范围与理由见 [需求确认与决策记录](docs/decisions-xray-quiz.md)。

## 快速开始

### 直接使用

打开 <https://alsbania.github.io/x-ray-question-bank/>。首次作答前不需要任何设置；数据只写进当前浏览器的本地存储。

### 本地预览

需要 Node.js 18 或更高版本；项目**没有任何 npm 依赖**，不需要先 `npm install`。

```bash
node scripts/serve.mjs
# 打开 http://127.0.0.1:4173/
```

也可以直接双击 `index.html` 使用主要功能；页面会加载内置题库，但受浏览器 `file://` 安全策略限制，自托管字体可能会回退为系统字体。推荐用本地服务器完整预览。

### Fork 后自己部署

1. 在 GitHub 上 Fork 本仓库。
2. 进入仓库 **Settings → Pages**，把 **Source** 设为 **GitHub Actions**。
3. 推送到 `main`，或手动运行 **Actions → Test and deploy GitHub Pages → Run workflow**。
4. 部署完成后，地址为 `https://<你的用户名>.github.io/x-ray-question-bank/`。

仓库里的测试会先校验数据，再发布静态产物；页面使用相对路径，因此放在 GitHub Pages 的项目子路径下也能正常工作。

## 内容与题库口径

- 题目来自《X线成像技术及设备_完整题库》的 **7 次课程作业**（超星学习通作业 1—7），整理时收录题干的平台标准答案与一句话解析；不包含姓名、学号、账号或个人作答记录。
- **平台标准答案不改**。逐项解析、错因标签和“一句话记住”为项目编写的学习性补充，不是平台原有长解析；每道题的原解析仍单独标注为“原题解析”。
- 对课程口径与泛化表述有差异的题，页面会显示“口径说明”，例如：
  - `02-23`：热容量单位按平台口径记 kJ（课件另有 J/HU 示例）；
  - `03-13`：平台标为多选题，但标准答案只有 B；
  - `04-26`、`05-04`、`06-12`、`07-06`、`07-14`：按课程/平台口径保留答案并说明边界。
- 原始 Word 课件/题库文档**没有**提交到本仓库；公开仓库保存的是结构化的题目、答案和解析数据。题目与来源解析的权利归原课程/原编者所有，本项目仅用于非商业复习交流；如权利人希望下架相关内容，请通过 Issue 联系。

## 数据与项目结构

```text
.
├── index.html                     # 单页入口（学习台 / 刷题 / 收藏 / 错题本 / 考前速记）
├── assets/
│   ├── css/app.css                # 视觉、响应式与动效
│   ├── css/mobile-quiz.css        # ≤760px 的紧凑答题层与底部操作栏
│   ├── js/engine.js               # 可测试的纯逻辑：判分、错题、统计、会话
│   ├── js/app.js                  # 页面交互、路由、本地存储、备份
│   ├── js/questions.js            # 生成文件：题库 + 逐项解析
│   ├── js/handbook.js             # 生成文件：考前速记
│   ├── fonts/                     # 自托管字体及 OFL 许可文本
│   └── img/                       # 图标与原创手部 X 线风格示意图
├── data/
│   ├── bank.json                  # 151 道原题（机器可读版本）
│   ├── modules.json               # 七个模块的英文索引名、短名与简介
│   ├── editorial/01.json … 07.json # 逐题逐项的教学补充
│   └── handbook.json              # 考前速记内容
├── scripts/
│   ├── build.mjs                  # 校验数据并生成浏览器文件
│   ├── serve.mjs                  # 本地预览服务器
│   └── extract_docx.py            # 可选：从原始 DOCX 重新抽取 bank.json（需 python-docx）
├── tests/
│   ├── engine.test.cjs            # 判分、错题生命周期、统计
│   ├── content.test.cjs           # 题量、答案、选项解析覆盖率与口径说明
│   └── handbook.test.cjs          # 速记章节与核心主题
├── docs/
│   ├── decisions-xray-quiz.md     # 需求确认与决策记录
│   └── screenshots/               # README 截图
├── .github/workflows/pages.yml    # 测试 + GitHub Pages 自动部署
├── LICENSE                        # 代码与项目编写解析：MIT
└── CONTRIBUTING.md                # 贡献方式与 PR 检查清单
```

**不要直接编辑** `assets/js/questions.js` 和 `assets/js/handbook.js`，它们是生成产物；修改 `data/` 下的源文件后运行：

```bash
npm run build
npm test
```

`data/bank.json` 记录了每题的标准答案、原解析与选项；`data/editorial/*.json` 按题目 id 提供 `errorTag`、`keyPoint`、`optionNotes`（以及必要的 `caveat`）。构建脚本会检查：

- 151 题（60/48/43），题号与答案速查表一致；
- 每题每个选项都有非空解析，错误标签在六类允许值内；
- 速记 7 章字段完整、模块标题与题库一致。

## 本地备份格式

导出按钮会下载 `xr151-backup-YYYYMMDD-HHmm.json`，结构为：

```json
{
  "app": "xr151",
  "format": "xr151-backup",
  "version": 1,
  "exportedAt": "2026-12-30T14:30:00.000Z",
  "progress": { "version": 1, "updatedAt": 1798727400000, "questions": {} },
  "favorites": ["02-12"]
}
```

导入时会校验格式、版本与题目编号，显示“已练题目 / 错题 / 收藏”摘要；**确认后覆盖**当前浏览器的作答记录、错题本、收藏与本轮进度。导入不会上传到服务器。

浏览器本地键名：

| 键名 | 存储位置 | 内容 |
| --- | --- | --- |
| `xr151.progress.v1` | `localStorage` | 每题作答次数、正确次数、错题状态、上次误选 |
| `xr151.favorites.v1` | `localStorage` | 收藏题目 id 列表，最近收藏在前 |
| `xr151.session.v1` | `sessionStorage` | 当前这一轮的题目顺序、草稿与已提交记录 |

清空学习记录会同时移除进度、错题、收藏和本轮会话；只影响当前浏览器。

## 开发与测试

```bash
npm run build       # 校验并生成 assets/js/questions.js、assets/js/handbook.js
npm test            # build + Node 内置测试（engine / content / handbook）
npm run serve       # 本地预览（默认 127.0.0.1:4173）
```

- 需要 Node.js 18+；**无需 npm install**，核心逻辑只用 Node 内置模块。
- `engine.js` 不依赖 DOM，可被 Node 测试通过 `require` 使用；浏览器中则挂在 `window.QuizEngine`。
- 交互层做了桌面和 390px 手机宽度的真实 Chromium 流程验证；仓库自带的内置测试不依赖浏览器。
- 需要从原 Word 题库重抽数据时（仅维护者通常才需要）：使用带 `python-docx` 的 Python 运行 `python scripts/extract_docx.py --out data/bank.json`，然后运行构建。普通贡献不需要这一步。

## 参与贡献

欢迎修正解析、补充速记要点、改进无障碍和移动端体验。开始前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [需求确认与决策记录](docs/decisions-xray-quiz.md)。请勿提交原始课件文档、个人信息、账号信息或未经授权的资料。

## 许可与字体

- 网站代码、测试、脚本与项目编写的逐项补充解析：**MIT**，见 [LICENSE](LICENSE)。
- 题库题干、平台标准答案与来源解析：来自课程作业资料，**不宣称归本项目所有**；仅供非商业复习交流，详见上文版权说明。
- 字体通过 SIL Open Font License 1.1 授权并自托管：Fraunces、IBM Plex Mono、Noto Serif SC（页面标题子集）。许可文本位于 [`assets/fonts/`](assets/fonts/)。
- 手部 X 线风格插图为本项目用 SVG 原创绘制的示意图，不是医学影像。

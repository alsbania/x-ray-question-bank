# AGENTS.md

XR·151 是「X线成像技术及设备」的纯静态刷题网页：151 道课程题、逐项解析、自动错题本、收藏、考前速记和本地备份。没有后端，也没有 npm 运行时依赖。

## 在本仓库工作

- **提交被钩子拒了，照报错拆文件再提交；写新函数、新规则前，先搜项目里有没有现成的。**
- 首次克隆先启用版本化钩子：`git config core.hooksPath .githooks`。
- 数据源在 `data/`；`assets/js/questions.js` 和 `assets/js/handbook.js` 由 `scripts/build.mjs` 生成，不直接编辑。改数据后运行 `npm test`（会先执行构建）。
- 易错类型白名单只在 `assets/js/engine.js` 的 `ERROR_TAGS` 定义；构建和测试引用它，文档指向它，不另抄清单。
- 平台标准答案不改。逐项解析在 `data/editorial/*.json`；课程口径与泛化表述有差异时，在对应题目写 `caveat`。
- 课程原始资料（`*.docx` / `*.doc` / `*.pdf`）、`_work/`、本机路径、个人邮箱和任何令牌都不进仓库。钩子会拦原始课件、`.env`、密钥与常见令牌格式；被拦时不要用 `--no-verify` 绕过。
- 页面是零外部请求的静态站：字体、图片、数据全部自托管/内置，不引入 CDN、统计或追踪。
- 提交前钩子限制每个暂存文本文件不超过 20,000 字节（约 5,000 token）；生成的浏览器数据、`data/bank.json`、字体、图片和截图豁免。改到已经超标的源码时，先按功能拆。

## 常见坑

- 页面同时支持 `http://` 和直接打开 `index.html`；后者会因浏览器限制回退系统字体，不算故障。
- 运行时数据在浏览器 `localStorage` / `sessionStorage`；导入备份会覆盖当前记录，改备份逻辑时保留“先校验、再确认”。
- 错题生命周期（答错归档 → 重练答对标已掌握 → 再次答错重开）全在 `engine.js`；页面只调用它，不要在 `app.js` 重写一份。
- 公开仓库与线上地址：`https://github.com/alsbania/x-ray-question-bank`、`https://alsbania.github.io/x-ray-question-bank/`。

## 路标

- 使用、部署、备份格式与测试命令：[README.md](README.md)
- 数据格式、贡献流程与测试：[CONTRIBUTING.md](CONTRIBUTING.md)
- 需求确认与取舍：[docs/decisions-xray-quiz.md](docs/decisions-xray-quiz.md)

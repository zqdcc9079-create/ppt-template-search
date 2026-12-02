# PPT 模板搜索 0.2.0

Chrome 和 Edge 侧边栏扩展。输入模板主题或用途后即时查找中文 PPT 模板，可以先看封面与版式，再到发布方页面核对文件、费用和使用条件。

## 安装

[从 GitHub Releases 下载 0.2.0 安装包](https://github.com/zqdcc9079-create/ppt-template-search/releases/tag/v0.2.0)

1. 下载并解压对应浏览器的 0.2.0 ZIP。
2. 打开 **chrome://extensions** 或 **edge://extensions**，启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择直接包含 **manifest.json** 的目录。
4. 打开工具栏上的「PPT 模板搜索」。如果旧版仍在工具栏，可在扩展管理页停用旧版。

## 找模板

- 输入「毕业答辩」「品牌提案」或「建筑作品集」，按需选择极简留白、杂志排版、科技风等风格。
- 点「搜模板」。侧栏只展示当次优品 PPT 返回且匹配用途的候选。选择风格后，候选标题还需包含相关风格词。通过原站详情页看逐页预览。
- 用「必应模板图片」和「百度模板图片」比较封面。点「打开 3 个搜索页」可同时打开必应图片、OfficePLUS 及 Canva 可画相关搜索。结果由对应网站实时提供。
- 「优先免费」和「优先 PPTX」用于优化网页检索词。实际是否免费、能否得到可编辑的 PPTX、需要何种许可，以来源页为准。优品 PPT 候选仅供学习参考，商用需向作者确认。

安装包使用实时查询，无本地模板目录。开始搜索时，优品 PPT 接收精简关键词。其他站点在你主动打开搜索入口时接收对应关键词。候选仅在当前侧栏会话显示。

## 开发

需要 Node.js 24 或更新版本。运行 **npm ci** 安装依赖，**npm run check** 做类型检查，**npm test** 跑回归，**npm run zip** 构建两个浏览器安装包。输出在 **.output/**。

- [优品 PPT 版权声明](https://www.ypppt.com/about/copyright.html)
- [OfficePLUS 模板库](https://www.officeplus.cn/PPT/template/)
- [Canva 可画演示模板](https://www.canva.cn/presentations/templates/)
- [Microsoft PowerPoint 中文模板](https://powerpoint.cloud.microsoft/create/zh-hans/presentation-templates/)

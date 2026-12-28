# 事务台 · 工作进展

一个无需后端、无需安装依赖的离线优先工作待办应用。可视化看板帮助梳理事项，时间线保存每次确认、决定与进展，方便之后回溯。

## 开始使用

将本目录作为静态网站托管，或在本目录启动任意本地静态 HTTP 服务，例如：

```sh
python3 -m http.server 8080
```

然后打开 `http://localhost:8080`。首次加载后，应用外壳会由 Service Worker 缓存，可在同一浏览器中断网继续使用。也可直接打开 `index.html` 离线使用；浏览器的 Service Worker 离线缓存仅在 `localhost` 或 HTTPS 环境可用。

## 发布到 GitHub Pages

仓库已配置 GitHub Actions：推送到 `main` 分支后会自动发布静态文件，也可在 Actions 页面手动运行 “Deploy to GitHub Pages”。首次发布前，在仓库 **Settings → Pages → Build and deployment** 中将 **Source** 设为 **GitHub Actions**。部署完成后，可从 Pages 设置页打开网站。

## 功能

- 按“待开始 / 进行中 / 已完成”查看工作事项，支持关键词搜索和标签筛选。
- 为每条待办填写说明、截止日期、状态和多个标签；已有标签可在创建或编辑时复用。
- 在待办详情中按发生日期记录确认事项、决定、进展及跟进信息，形成可回溯时间线。
- 查看待办总数、进行中数量、未来 7 天到期事项和完成比例。
- 将全部待办与进展导出为 JSON 备份，也可从备份恢复（导入会替换当前数据）。
- 所有业务数据仅保存在当前浏览器的 `localStorage` 中，不会上传。清理浏览器数据前请先导出备份。

## 技术

纯 HTML、CSS、JavaScript，无运行时依赖和构建步骤。静态文件通过 Service Worker 缓存；即使没有网络，已缓存的应用仍可打开并读写本机数据。部署使用 GitHub Actions 官方 Pages 工作流。

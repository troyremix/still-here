# 照旧 · 开发日志

[开发计划](DEVELOPMENT_PLAN.md) · [发布与回滚](DEPLOYMENT.md) · [真机验收](DEVICE_QA.md) · [提交历史](https://github.com/troyremix/still-here/commits/main/)

日期采用 UTC。仅记录能帮助后续开发的产品取舍、变更、验证和待办。演示照片与日期属于测试数据。

## 2026-12-29 · 第一版复拍流程

对应提交 [f22cb11](https://github.com/troyremix/still-here/commit/f22cb11) 和 [653a49f](https://github.com/troyremix/still-here/commit/653a49f)。

### 交付内容

- 实现首页四季样片、滑动对比、摄影灵感、首次拍摄和相册导入。书架支持多本书、置顶、归档、恢复和删除。
- 以首张保存的照片固定构图。加入全图与局部残影、参考点、机位笔记、透明度、网格、倒计时、临时参考图和前后摄像头切换。
- 加入平移、旋转、双指缩放、撤销和退出保护。保留原片，按需应用整本「晚照」影调。
- 支持时间色带、按住回看第一天、播放、单张成片、原片和双图对照页导出。ZIP 可以携带原片、机位、时间、笔记和微调参数在入口之间迁移。

### 已解决的问题与原因

| 问题 | 处理 | 维护提示 |
| --- | --- | --- |
| 测试中的 WebKit 拒绝直接保存 Blob / File | IndexedDB 分开保存原始字节、MIME、缩略图和元数据 | 修改存储逻辑时保留原片逐字节比对 |
| 快速滑动和长列表占用过多图像内存 | 限制预览缓存，离开视口释放图片，缩略图使用较小尺寸，延后相邻日期预取 | 在真机上继续测试大图集 |
| 导入中断可能留下部分照片 | 分阶段写入，校验文件，再以事务完成整书发布。失败时清理待恢复数据 | 旧版 ZIP 仍要能恢复 |
| 画面旋转后边角露出、双指缩放容易偏离目标 | 逆旋转检查覆盖范围，围绕两指中点调整画面，预览和 Canvas 导出共用几何计算 | 调整公式时复测四角覆盖和手势中心 |
| 关闭相机后重复弹出对照页 | 将保存后的一次性显示状态与返回动作分开处理 | 保持第二次保存才自动预览 |
| 导出预览延迟引起按钮移位 | 为预览和下载按钮预留空间，切换版本时及时清除旧文件 | 防止用户误取成片或原片 |
| 首屏测试偶尔在书架读取前测量布局 | 等候首页操作区出现后再读尺寸 | 避免固定时间延迟造成不稳定 |

### 验证结果

- 当时的完整测试集在 Chromium 和 WebKit 下共通过 24 个测试执行项。测试包含 100 张照片回看、权限拒绝、后台暂停、损坏 ZIP 恢复失败、原片保真、EXIF 时间与方向，以及断网重开。
- Chromium 导出四季示例书后，在 WebKit 中恢复并完成第五张虚拟复拍。两个参考点、35% 残影浓度、日期和笔记均保留。
- 通过纯色虚拟视频流检查照片像素，未混入网格或残影。调整文字对比度并复查主要界面的无障碍标签。

## 2026-12-29 · GitHub Pages 首次发布

对应源码 [e3c1987](https://github.com/troyremix/still-here/commit/e3c1987) · 发布提交 [af77987](https://github.com/troyremix/still-here/commit/af77987) · [首次部署记录](https://github.com/troyremix/still-here/actions/runs/52561026740)。

- 合入仓库初始化提交，保留历史。`main` 保存源码、测试和文档，`gh-pages` 提供静态站点。
- 支持根目录和 `/still-here/` 两种构建，分开输出，统一图标、字体、样片、清单与 Service Worker 的路径和作用范围。
- 新增安装元数据及子目录测试。`PAGES_BASE_PATH=/still-here/ npm test` 在 Chromium、WebKit 下共通过 26 个测试执行项。正式站点返回 HTTP 200，首次 Pages 工作流成功。
- 公开站点为 [https://troyremix.github.io/still-here/](https://troyremix.github.io/still-here/)。旧预览站照片需要通过 ZIP 手动迁移。

## 2026-12-29 · 开发资料与发布检查

- [d6d0fe9](https://github.com/troyremix/still-here/commit/d6d0fe9) 增加开发计划、发布与回滚流程、真机验收表、四季示例书和对照页。示例 ZIP 已从公开仓库重新下载并核对一致。README 还提供了可扫描打开正式站的二维码。另整理了 [Gloam 等产品的参考依据](PRODUCT_RESEARCH.md)。
- 增加 `npm run verify:pages`。首次正式部署的 26 个文件均与本地构建逐字节一致。在独立的 Chromium 和 WebKit 中通过正式网址打开，断网重新加载，再恢复 4 张示例照片，核对两个参照点，使用虚拟摄像头保存第 5 张，成功打开对照页。两个浏览器都未观察到未捕获的页面异常。
- [3c256c7](https://github.com/troyremix/still-here/commit/3c256c7) 调整构建依赖。生产依赖审计通过，最初的完整审计指出 Workbox 构建工具下的 `glob` 和 `minimatch` 依赖链有中等风险告警。仅在 `workbox-build` 范围固定 `glob@14.0.9`，全新安装后完整审计和生产审计均为 0。调整前后的 Pages 构建逐字节相同。
- 根路径构建的清单图标曾被重复加入离线缓存列表。由统一的 PNG 匹配规则收集，保留 Web App Manifest 中的图标声明。
- 以上更改未改变摄影书数据库或备份格式。iPhone 和 Android 真机项目保留为待测。

## 2026-12-29 · 发布复核

[源码 094baaf](https://github.com/troyremix/still-here/commit/094baaf) · [发布 5b5b5ec](https://github.com/troyremix/still-here/commit/5b5b5ec) · [GitHub Pages 构建记录](https://github.com/troyremix/still-here/actions/runs/52563121609) · [线上站点](https://troyremix.github.io/still-here/)

- 采用 `npm run deploy:pages` 发布。GitHub 于 16:25 UTC 报告完成。HTTPS 已开启，首页请求返回 200，26 个线上文件与 `dist-pages/` 逐字节一致。发布分支仅额外保留 `.nojekyll`，移除了首次生成时带入的两个开发配置文件。
- 检查了 GitHub 上的 64 个源码、文档和素材文件。42 处相对路径指向的文件都在仓库中。从仓库重新下载手机二维码，缩放到 164 和 123 像素见方时仍可解码到正式网址。
- GitHub 内置 Pages 构建提示其 `actions/upload-artifact@v4` 已由运行环境切换到 Node.js 24。上传和发布均成功。仓库使用分支发布，由 GitHub 维护该工作流。

### 最终验证

| 环境或命令 | 结果 |
| --- | --- |
| `npm ci`、`npm run check` | 全新安装、TypeScript 和格式检查通过 |
| `npm audit`、`npm audit --omit=dev` | 两项均报告 0 条漏洞 |
| `npm test` | 根路径构建下的 Chromium 与 WebKit 合计 26 项通过 |
| `PAGES_BASE_PATH=/still-here/ npm test` | 子目录构建下相同的 26 项通过 |
| 检查上述两份 `sw.js` | 各有 20 条不重复的离线资源记录，文件均存在 |
| `npm run verify:pages` | 最终发布后再验线上文件。Chromium 和 WebKit 均完成首次启动、离线重开、示例书恢复、虚拟复拍和对照页生成 |

所有浏览器检查使用临时测试资料和虚拟相机。真实多摄像头选镜、HEIC、iOS 分享面板与主屏幕应用之间的数据迁移，按[真机验收表](DEVICE_QA.md)继续验证。

## 后续记录模板

每次涉及用户数据、构图、浏览器兼容或发布行为的修改，新增一个有日期的记录，并标注是否完成真机测试。

```text
日期与主题
源码提交 / 发布提交 / Pages 构建链接
用户可见变化
实现选择和原因
数据格式、兼容性及迁移
测试命令、环境和实际结果
待验证事项或已知限制
```

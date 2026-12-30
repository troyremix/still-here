# 照旧 · STILL HERE

把今天，拍在昨天的位置。

**[在手机上打开照旧](https://troyremix.github.io/still-here/)**　·　[开发计划](docs/DEVELOPMENT_PLAN.md)　·　[产品研究](docs/PRODUCT_RESEARCH.md)　·　[开发日志](docs/DEVELOPMENT_LOG.md)　·　[部署与回滚](docs/DEPLOYMENT.md)　·　[真机验收](docs/DEVICE_QA.md)

**v1.3.1**　[打开相册](https://troyremix.github.io/still-here/#photos) · [查看版本记录](docs/DEVELOPMENT_LOG.md)

打开就是取景器。沿着旧照片找到上一次拍摄的位置，按下快门。回看时，可以只看同一机位的变化。

## 用手机开始

<details>
<summary>在电脑上查看仓库时，展开二维码，用手机扫码打开照旧</summary>

<a href="https://troyremix.github.io/still-here/"><img src="docs/open-on-phone.png" width="164" height="164" alt="打开照旧的 GitHub Pages 网址" /></a>

[https://troyremix.github.io/still-here/](https://troyremix.github.io/still-here/)

</details>

1. 用 Safari 或 Chrome 打开应用，允许相机权限。点银色快门拍摄，左下角缩略图直接打开最近保存的照片。
2. 左右滑看前后张，轻点隐藏工具，双击或捏合放大。上滑查看照片信息，下滑回到上一页。点左上角「相册」进入网格。
3. 选中一张照片，点「复拍」回到取景器。也可以从相机点「复拍」，再点「全部」按月份找照片。
4. 按住快门正上方的「按住看」，让画面里一近一远的两个固定物体重合。原地松手只收起残影。向下滑进快门，稳住后松手拍摄。滑回原处再松手可取消。也可以直接点快门。点日期换参考，点旁边的 × 退出复拍。
5. 再次回看，点「对比」即可拖动分界线。点下方任一日期，单独更换那张照片。点「并排」同时看两张完整构图，点分享图标导出带日期的双图。
6. 「全部照片」按拍摄时间排列，最近的在前。「同机位」只收录拍过两张及以上的场景。点进后可拖动缩略图条，或播放整个过程。相机没有选择参考时，每次拍摄单独保存。相册的 + 可导入单张，照片的更多菜单可导入到当前机位。

### 存储和备份

- 照片只保存在当前浏览器的 IndexedDB 中，免登录。相机不会把残影或网格写入照片。网页相机保存浏览器提供的视频帧，尺寸与画质由设备和浏览器决定。导入则保留浏览器交给应用的原始文件。
- 从「相机 → 设置」或「相册 → …」进入「存储与备份」。选择一个机位导出 ZIP，单张照片也可以备份。确认文件已保存到安全位置。备份未加密，原片可能含位置等 EXIF 信息。
- 原来保存在相同入口的照片可直接浏览，无需导入。旧 ZIP 仍可在「从备份恢复」中打开。每次恢复会生成独立副本。已有原片、笔记、构图和机位关系不会被覆盖。已归档照片在「相册 → … → 已归档」中。
- 在照片的更多菜单中可修改时间、描述、机位名称和笔记，或调整构图。导出原片不套用调整。成片按构图生成 JPEG，长边最多 3840 像素。单张导入上限 100 MiB，备份使用小于 4 GiB 的无压缩 ZIP32，手机实际限制还与内存和余量有关。
- iPhone 建议使用 iOS 17 及以上。Safari 和添加到主屏幕的独立应用可能各有自己的存储。换设备、换入口或清理浏览器前，先在原入口备份。照片可能因系统空间不足或使用隐私模式而丢失。
- **更新应用**　点相机右上角的「设置」，底部显示当前版本。点旁边的「刷新」，有新版时下载完成后自动重开，已是最新版会原地提示。也可以从「相册 → … → 存储与备份」刷新。
- 从 v1.3.0 及更早版本首次升级时，联网打开一次，等离线资源准备好，再关闭所有照旧标签页和主屏幕应用，稍后从原入口重开。**请保留网站数据，清除会删除本机照片。**

## 本地开发与构建

使用 Node.js 22.12 或更新的受支持版本，本项目在 Node.js 24 下构建。

```bash
npm ci
npm run dev
```

电脑在 localhost 可使用相机。手机通过普通 HTTP 访问局域网 IP 时，相机 API 往往不可用。真机测试应使用可信 HTTPS 域名。

```bash
npm run check
npm run build
npm run preview
```

`npm run check` 检查 TypeScript 和格式。`npm run build` 输出 `dist/`，其中包括所有字体、样片、应用图标、清单和 Service Worker。可把 `dist/` 的内容原样部署到 HTTPS 站点根目录，不依赖业务后端或 API 密钥。建议让 `index.html`、`sw.js` 和 `registerSW.js` 每次重新验证缓存，带内容指纹的资源使用长期缓存。如站点有权限策略，请为同源顶层页面允许相机。安装新版本的操作见上方「更新应用」。

### 发布到 GitHub Pages

[正式站点](https://troyremix.github.io/still-here/) 使用项目子目录 `/still-here/`。`main` 分支保存源代码、文档和测试，`gh-pages` 分支只用于发布。推送 `main` 后，代码变更需要再运行发布命令。只修改文档时无需重新发布站点。

```bash
npm run build:pages
npm run preview:pages
```

预览通过后，参照[部署与回滚](docs/DEPLOYMENT.md)完成测试，确认远端仓库，再用 `npm run deploy:pages` 发布。等 GitHub Pages 构建成功后，运行 `npm run verify:pages` 检查线上文件与主要复拍流程，更新[开发日志](docs/DEVELOPMENT_LOG.md)。

## 验证

```bash
npx playwright install --with-deps chromium webkit
npm test
```

测试在独立的 Chromium 和 WebKit 环境运行，使用虚拟相机、合成照片和临时数据库。构建 Pages 子路径时可运行 `PAGES_BASE_PATH=/still-here/ npm test`。离线升级、365 张压力测试及发布验证见[部署与回滚](docs/DEPLOYMENT.md)。手持稳定性、实际镜头和 Safari 设备行为另见[真机验收](docs/DEVICE_QA.md)。

## 代码入口

| 模块 | 职责 |
| --- | --- |
| `App.tsx`、`photos.ts` | 浏览器历史、旧链接、照片索引和同机位关系 |
| `Studio.tsx`、`ReferencePicker.tsx` | 取景、参考照片选择和相机设置 |
| `cameraStream.ts`、`useHoldShutter.ts`、`studioSave.ts` | 视频帧与设备、按住与滑入、保存 |
| `Gallery.tsx`、`Viewer.tsx`、`Lightbox.tsx` | 网格、单张浏览、触摸和缩放 |
| `Comparison.tsx`、`PhotoActions.tsx`、`exports.ts` | 对比、构图、元数据、单张与双图导出 |
| `Storage.tsx`、`model.ts`、`backup.ts` | 本地事务、归档、ZIP v1 与完整性校验 |

源码位于 `src/`。项目保留[四张合成测试照片的 v1 备份](docs/examples/Still-Here-Four-Seasons.zip)供兼容性验证。图标使用 Lucide，许可见 `public/THIRD-PARTY-NOTICES.txt` 及 `public/fonts/`。测试用 `tests/fixtures/rotated.jpg` 为带 EXIF 的合成四色图。

# 照旧 · STILL HERE

把今天，拍在昨天的位置。

**[在手机上打开照旧](https://troyremix.github.io/still-here/)**　·　[开发计划](docs/DEVELOPMENT_PLAN.md)　·　[产品研究](docs/PRODUCT_RESEARCH.md)　·　[开发日志](docs/DEVELOPMENT_LOG.md)　·　[部署与回滚](docs/DEPLOYMENT.md)　·　[真机验收](docs/DEVICE_QA.md)

**v1.2.0**　打开就是取景器。拍下一张，再回到这里时按住看残影，拇指顺势滑到快门，稳住后松手。照片留在当前浏览器里。

[旧版界面](https://troyremix.github.io/still-here/?classic=1)可继续使用原来的编辑、参考点和影调功能。两种界面在同一浏览器入口共用照片和备份。

<details>
<summary>查看旧版界面和样片</summary>

| 滑动看春秋 | 局部残影与跟随 | 时间色带回看 |
| --- | --- | --- |
| ![首页](docs/welcome.png) | ![模拟取景](docs/camera.png) | ![示例摄影书](docs/book.png) |

| 选两处参考点 | 切换到轮廓 | 拍后微调与撤销 |
| --- | --- | --- |
| ![参考点放大镜](docs/mark.png) | ![轮廓残影](docs/outline.png) | ![拍后对齐](docs/align.png) |

![横握手机时，取景和快门并排](docs/land.png)

上图均为 1.1 版应用运行截图。使用模拟视频流、演示日期和 AI 生成的四季样片，横屏图模拟了手机安全区。

</details>

## 用手机开始

<details>
<summary>在电脑上查看仓库时，展开二维码，用手机扫码打开照旧</summary>

<a href="https://troyremix.github.io/still-here/"><img src="docs/open-on-phone.png" width="164" height="164" alt="打开照旧的 GitHub Pages 网址" /></a>

[https://troyremix.github.io/still-here/](https://troyremix.github.io/still-here/)

</details>

1. 用 Safari 或 Chrome 打开网站，允许访问相机。点银色快门直接保存在本机，左下角查看刚拍的照片。未选参考时，每次拍摄都会开始一条独立记录。
2. 点「复拍」，每条记录先显示最近一张。点「全部」可以按月份选择更早的照片。导入相册照片会把它存为一条新记录，并自动选作参考。
3. 按住快门正上方的「按住看」显示残影。原地松手只收起残影。手指向下滑进快门，看到「松开拍摄」后再微调构图，松手保存到同一条记录。移出快门再松手可取消。也可以直接点快门。
4. 点日期换参考，点右侧 × 退出复拍。点右上角设置可调残影浓度。「照片管理」保留已有记录的回看、编辑和备份。也可点左下角缩略图进入「查看记录」。
5. 原片保留相机给出的完整画面，预览和成片采用居中裁切。回到原机位时，先让一近一远两个固定物体同时重合，再微调手机角度。

### 在 iPhone 上长期使用

- 建议 iOS 17 或更新版本。首次安装可在 Safari 中打开网页，点「分享」和「添加到主屏幕」。先在常用入口打开「设置 → 存储与备份」，等到显示「离线资源已就绪」再断网。
- 相机需要 HTTPS、相机授权和支持拍摄的浏览器。某些内置浏览器会限制权限，请在 Safari 中直接打开链接。相机不可用时仍能导入已有照片。
- 若浏览器提供多个镜头，可在「拍摄设置」里切换。保存照片后，在同一入口复拍时会优先尝试上次所用镜头。系统未提供编号或编号失效时，应用会尝试按前后方向选择。镜头编号只在本机使用，不写入备份。
- 如果转屏时出现「正在恢复取景」，保持应用在前台，等快门恢复可用再拍。卡帧或切到后台会取消按住预览及滑动拍摄。看到「相机已暂停」时可以点「重新开启」。
- 更新时请先保存草稿，联网打开一次，关闭所有照旧标签页和主屏幕 App，再重新打开。进入「设置 → 存储与备份」底部确认 v1.2.0。**更新无需清除网站数据，清除会丢失本机照片。**
- Safari 标签页、独立主屏幕 App、不同域名和不同浏览器的照片库可能相互隔离。准备换入口时，先在原入口备份，再在新入口恢复。
- 长期记录宜使用本人控制、地址稳定的 HTTPS 域名。临时预览地址受工作区和访问权限影响。
- 应用本身免登录。照片、笔记和机位不发送到服务器。为了安装离线资源，首次打开和版本更新时会加载同源应用文件及 AI 样片。

### 数据与备份

单本摄影书的备份是标准 ZIP。`photos/` 放导入的原始文件或网页相机采集的 JPEG，`still-here.json` 记录时间、笔记、基准照、参考点、画幅、调整参数和影调。备份未加密，原片可能带有拍摄位置等 EXIF 信息，请妥善保管。单张「成片」和「对照页」由 Canvas 重新生成，不复制原始 EXIF。

在书架底部或首页「设置 → 存储与备份」中点「从备份恢复」，直接选择原始 ZIP，点「确认恢复」。成功后会新增独立摄影书，重名时附加「恢复」标记。恢复会校验文件、重建预览并分批写入，全部完成后才显示新书。不要编辑 ZIP、重命名内部文件或重新压缩。

书架会在新增照片达到 10 张，或上次导出 / 建书超过 30 天且有新增照片时提示备份。下载操作完成后，请自己确认目标文件确实存在。网站数据可能因清理、隐私模式、系统空间压力或更换设备而丢失。应用申请持久存储，最终结果由浏览器决定。

想先体验复拍和回看，可以[下载四季示例书 ZIP](https://raw.githubusercontent.com/troyremix/still-here/main/docs/examples/Still-Here-Four-Seasons.zip)，用「从备份恢复」导入四张 AI 生成的演示照片，或直接查看[示例对照页](docs/examples/Still-Here-Then-and-Now.jpg)。示例日期和笔记为创作内容。

曾经在临时预览地址保存过照片，请先从原地址逐本备份，再到[正式站点](https://troyremix.github.io/still-here/)恢复。照片不会随站点发布自动迁移。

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

`npm run check` 检查 TypeScript 和格式。`npm run build` 输出 `dist/`，其中包括所有字体、样片、应用图标、清单和 Service Worker。可把 `dist/` 的内容原样部署到 HTTPS 站点根目录，不依赖业务后端或 API 密钥。建议让 `index.html`、`sw.js` 和 `registerSW.js` 每次重新验证缓存，带内容指纹的资源使用长期缓存。如站点有权限策略，请为同源顶层页面允许相机。更新后关闭所有旧标签再打开。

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

测试会先构建应用，再通过 `127.0.0.1:4174` 运行生产版本。Linux 若存在 `/usr/bin/chromium` 则优先使用系统 Chromium。测试使用独立的临时浏览器上下文和虚拟媒体流。覆盖范围包括以下操作。

- 新相机的原地松手、滑回取消、滑入松手、触摸中断、后台恢复和离线复拍。模拟红色参考叠加蓝色实景，逐像素检查原片及所属记录。
- 320 至 1920 像素视口，模拟刘海和底部安全区，横竖屏、拒绝或延迟授权、镜头记忆与回退、倒计时、视频中断和恢复。
- 局部对齐在位移、亮度变化、遮挡、重复纹理下的表现。轮廓透明区域、参考点放大镜、构图建议与撤销。
- 照片导入、EXIF 时间与方向、误返回保护、构图撤销、两指中心、旋转覆盖边界、参考点和残影偏好。
- 检查纯色模拟相机原始像素，确认残影、参考点和网格没有写入照片。
- 100 张照片的时间色带、按住回看、播放、移动基准、改名、归档和删除。
- 原片字节比对、JPEG 输出、HEIC 无法解码时的提示、空间不足时事务回滚和下载原片、重复恢复与离线导出。

另有一项[升级检查](scripts/verify-upgrade.mjs)。在有 `gh-pages` 历史的克隆中构建 `npm run build:pages` 后，运行 `npm run verify:upgrade -- 5b5b5ec`，可从 1.0 发布版模拟升级。脚本用本地临时地址、独立浏览器上下文和四季样片，检查升级及离线重开后摄影书、原片和缩略图是否一致。

需要验证长时间记录时，先运行 `npm run build:pages`，再运行 [`npm run verify:year`](scripts/verify-year.mjs)。脚本从四季样片生成约 170 MB、365 个不同日期的临时 ZIP。Chromium 和 WebKit 分别离线恢复、拖动到年初年中年末、逐张切换、打开缩略图、重新载入和备份。最后核对每张原片及对应日期、笔记和构图。整轮通常需要数分钟，独立于日常测试，不访问个人照片。

正式用于不可重拍的场景前，建议在目标 iPhone 上验证真实镜头视野、相机权限与后台恢复、HEIC 导入、主屏幕离线启动，以及分享面板中「存储到文件」后恢复 ZIP 的完整过程。

## 工程结构

| 文件 | 主要职责 |
| --- | --- |
| `src/App.tsx` | 页面、浏览器历史、草稿与文件入口 |
| `src/Studio.tsx`、`src/ReferencePicker.tsx` | 相机首页、最近记录、按月选图与参考切换 |
| `src/useHoldShutter.ts`、`src/studioSave.ts` | 按住、滑入、取消和直接保存 |
| `src/Camera.tsx`、`src/cameraStream.ts` | 取景、镜头选择、画幅、计时、视频帧检查和轨道释放 |
| `src/Ghost.tsx`、`src/PointLayer.tsx` | 叠图、跟随提示、放大镜和参考点手势 |
| `src/alignment.ts`、`src/assistance.ts` | 轮廓提取、局部特征匹配、可靠性判断和构图建议 |
| `src/Editor.tsx`、`src/geometry.ts` | 构图手势、参考点和预览与导出共用的几何计算 |
| `src/Library.tsx`、`src/Album.tsx` | 书架、色带回看、前后对比和图片导出界面 |
| `src/model.ts`、`src/backup.ts` | IndexedDB 事务、备份生成、校验与恢复 |
| `src/imaging.ts`、`src/tone*.ts`、`src/exports.ts` | 缩略图、色样、整本「晚照」影调、图片排版 |
| `src/Welcome.tsx`、`src/Panels.tsx`、`src/ui.tsx` | 首页样片、摄影灵感、提示、设置和复用组件 |

## 能力边界

- 采用视觉辅助对齐，用户决定机位。复拍使用所选的历史照片，旧版仍保留固定基准。更改基准图时会提示清除旧参考点。
- 网页拍摄使用浏览器授权的视频帧，实际镜头、分辨率、HDR 和画质受设备与浏览器控制。导入相册照片可以保留浏览器交给应用的原始文件。HEIC、HEIF、AVIF 依赖浏览器解码能力。单张上限 100 MiB、1.2 亿像素，实际可用尺寸还受设备内存限制。
- 旧版管理中整本原色或暖色「晚照」可切换。原始文件独立保存，构图与影调以非破坏性方式应用。单张成片最长边最多 3840 像素。对照页按照片方向并排或上下排版，无水印。
- 备份使用无压缩 ZIP32，单份需小于 4 GiB，最多 50000 张，清单最大 32 MiB。大文件可能先遇到手机内存限制，建议按地点或年份分书。系统分享不可用时可下载文件。
- 旧版的参考点跟随和拍后建议都在设备上运行。只查找标记附近的局部特征，适合小幅偏差。图案重复、过暗、遮挡、换镜头或视差明显时可能不显示提示，也可能误判。可在「拍摄设置」关闭跟随。应用不会自动按快门。
- 现阶段支持书内播放和静态导出，尚无云端同步或视频编码。

## 素材

界面样片为本项目生成的 AI 图像。图标包含 Lucide，字体包含 Noto Serif CJK SC 子集、Cormorant Garamond 和 DM Mono。字体许可见 `public/fonts/`，依赖许可见 `public/THIRD-PARTY-NOTICES.txt`。测试用 `tests/fixtures/rotated.jpg` 是带 EXIF 的合成四色图。

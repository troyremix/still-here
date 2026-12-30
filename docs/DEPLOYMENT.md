# 部署与回滚

[线上站点](https://troyremix.github.io/still-here/) · [源码分支](https://github.com/troyremix/still-here/tree/main) · [发布分支](https://github.com/troyremix/still-here/tree/gh-pages) · [Pages 构建记录](https://github.com/troyremix/still-here/actions) · [开发日志](DEVELOPMENT_LOG.md)

## 当前配置

| 用途 | 配置 |
| --- | --- |
| 源码、开发计划、日志、测试 | `main` |
| 静态站点 | `gh-pages` 分支根目录 `/`，含 `.nojekyll` |
| GitHub 设置 | Settings → Pages → Deploy from a branch → `gh-pages` → `/ (root)` |
| 正式入口 | `https://troyremix.github.io/still-here/` |
| 项目路径 | `/still-here/` |
| 线上数据 | 浏览器本地 IndexedDB。GitHub 托管静态应用文件和内置示例资源 |

只更新文档时推送 `main` 即可。应用更新需要另外运行一次 `npm run deploy:pages`。推送发布分支会触发 GitHub 自带的 Pages 构建。源码和站点分开，便于单独回滚。

## 新环境

推荐 Node.js 24、npm 和 Git。安装时使用锁文件。仅需查看页面时不必安装浏览器测试依赖。

```bash
git clone https://github.com/troyremix/still-here.git
cd still-here
npm ci
npx playwright install --with-deps chromium webkit
npm run dev
```

本地开发默认使用根目录。需要拍摄时从 localhost 或可信的 HTTPS 入口打开。生产环境使用 Safari 17 作为构建目标。

`package.json` 的 `overrides` 仅固定构建工具 `workbox-build` 所使用的 `glob` 版本，用于处理传递依赖审计告警。将来升级 Workbox 时，在独立目录评估能否移除此覆盖。运行 `npm ci`、`npm audit`、根目录和项目子目录测试，并检查生成的离线资源清单。

## 验证后发布

以下命令在仓库根目录执行。基本检查和 Pages 构建可以在没有 GitHub 写入权限的环境运行。

```bash
git status --short --branch
git remote get-url origin
npm run check
PAGES_BASE_PATH=/still-here/ npm test
npm run build:pages
npm run preview:pages
```

- 复用旧站的本地照片库前先做一次升级检查。在已取得发布分支历史的克隆里，`npm run verify:upgrade -- 5b5b5ec` 用 v1.0 站点和刚构建的新版进行对比。从 1.3.0 升级时使用 `1f7fb05`，从 1.2.0 升级时使用 `484cc19`，从 1.1.1 升级时使用 `68a00bb`。要检查从 1.1 升级，可将提交号改为 `041093c`。日常迭代可将提交号换成前一次验证过的 `gh-pages` 提交，或在发布前用 `npm run verify:upgrade` 对比 `origin/gh-pages`。两个版本的 `sw.js` 相同则无需模拟更新。
- 升级脚本在临时回环地址先启动旧版本，恢复 4 张示例照片，随后安装新缓存、等旧窗口关闭和新版生效，再用原收藏地址联网、离线各打开一次。它核对三次实际载入的入口脚本是否对应各自的发行版，再比对元数据及原片、预览字节的摘要。最后在回环地址重新提供先前的发布文件，点「刷新」切换构建，核对当前窗口与离线重开的入口和数据。只对可信的已发布版本运行。
- 调整相册回看、文件格式或大量照片读写时，可在 `npm run build:pages` 之后运行 `npm run verify:year`。它自行开启临时本地服务，只使用四季示例图片，生成约 170 MB 的临时备份。两种浏览器依次验证离线恢复、首尾定位、相邻日期、缩略图和同机位打包导出。运行机器还需为浏览器临时数据库、缩略图和下载文件预留空间。
- 打开预览服务给出的地址下的 `/still-here/`。检查取景、回看、复拍、对比、导入和离线准备，随后停止本地预览服务。
- `PAGES_BASE_PATH=/still-here/ npm test` 适用于 Bash 等 shell。在 PowerShell 中可先执行 `$env:PAGES_BASE_PATH='/still-here/'`，再执行 `npm test`，最后执行 `Remove-Item Env:PAGES_BASE_PATH`。
- 确认本次修改已提交，运行 `git push origin main`。核实 `origin` 指向目标仓库，检查 Git 提交身份和邮箱隐私设置。生成的发布提交沿用 Git 身份。
- 发布命令会用本次 `dist-pages/` 构建替换远端发布分支的静态文件。请勿在该分支手工保存其他资料。

```bash
npm run deploy:pages -- --message "Publish the tested build"
```

建议将提交说明中的通用文字改成对应的源代码短提交号。发布日志可用 `git log -1 --oneline` 和 `git ls-remote origin refs/heads/gh-pages` 核对。若 GitHub 处于排队或构建状态，先查看上面的构建记录，等成功后再验证。

## 检查线上版本

```bash
npm run verify:pages
```

在与发布时相同的源码版本和依赖锁文件下运行。该脚本逐文件读取线上静态资源并和本机 `dist-pages/` 比对，然后用两种无头浏览器在独立临时数据目录检查在线刷新、离线重开、两处设置中的版本和断网提示、v1 备份恢复、滑入快门、直接回看、滑动与并排对比、导出预览以及旧链接。生成的第五张照片只存在于临时上下文中。它不读取开发者的日常浏览器照片库，不会触发新的部署。

- 只验静态资源时运行 `npm run verify:pages -- --static-only`。
- 新克隆仓库后先运行 `npm run build:pages`。如果工作区包含比线上更新的代码，请在对应的发布版本下运行比对。
- 仅在需要网络代理的 Node.js 24 环境中使用 `NODE_USE_ENV_PROXY=1 npm run verify:pages`。不要将代理凭据写入代码或日志。
- 视设备补做[真机验收表](DEVICE_QA.md)。在[开发日志](DEVELOPMENT_LOG.md)中登记部署、验证和未覆盖的设备。

### 手机端更新

从 1.3.1 起，相机右上角「设置」及相册「存储与备份」底部都显示运行版本。联网点「刷新」检查当前应用范围内的 Service Worker。新版安装完成后才发送 `SKIP_WAITING`，确认新 worker 已激活并接管当前页面后重载。关闭设置会取消本次页面重载。离线时如果新版已经下载，仍可应用。更新不会清理网站数据或其他项目的缓存。

从 1.3.0 及更早版本首次升级时，先保存正在编辑的内容，联网进入应用，等待资源下载。关闭所有照旧标签页及主屏幕应用，再从原入口重开。首次打开后若仍是旧版本，稍等再试。不要清除网站数据，清除会删除本机照片。

## 改路径或换域名

`site-path.ts` 负责校验路径。Vite 的 `base`、PWA 的 `id`、`start_url`、`scope` 和 Workbox 导航回退都要一致。动态图片使用 `import.meta.env.BASE_URL`。普通 `npm run build` 默认部署在 `/`，输出到 `dist/`。`npm run build:pages` 默认部署在 `/still-here/`，输出到 `dist-pages/`。

改用其他仓库名时，可通过 `PAGES_BASE_PATH` 明确指定新路径，路径必须以斜线起止。预览、测试和发布需保持同一个值。线上验证脚本的 `PAGES_URL` 可以覆盖完整的 HTTPS 地址。自定义域名或更换仓库还应检查 Pages 的域名配置与 HTTPS 证书。同步更新 README、验证脚本和 [手机二维码](open-on-phone.png)，解码确认网址与新入口一致。

**照片迁移**　域名变化会改变浏览器存储来源。请先让用户在旧站导出 ZIP，在新站恢复并检查照片，再停用旧入口。同一 `github.io` 域名下的不同项目属于同一个 Web 源，路径本身不能隔离 IndexedDB。需要更强隔离或长期保存私人照片时，建议使用专属域名，且只在此域名下部署可信代码。

## 回滚

1. 找到上一份验证通过的源代码提交，查阅该版本的数据库结构和备份格式。回滚页面文件不会回滚浏览器数据库。若旧版无法读取新数据，优先用向前兼容补丁修复。
2. 在独立工作目录检出目标版本，避免改动当前的未提交内容。下例的 `GOOD_COMMIT` 由维护者设置为核实过的提交号。

```bash
git worktree add --detach ../still-here-rollback "$GOOD_COMMIT"
cd ../still-here-rollback
npm ci
npm run check
PAGES_BASE_PATH=/still-here/ npm test
npm run deploy:pages -- --message "Rollback to $GOOD_COMMIT"
```

3. 等 Pages 发布成功后，从回滚目录执行 `npm run verify:pages`，再验证已有照片能打开和备份。用新的发布提交保留审计记录，无需强制推送或重写远端历史。

## 常见问题

| 现象 | 先检查 |
| --- | --- |
| 站点 404 | Pages 源分支和根路径，最近的构建状态，链接结尾的斜线 |
| 首页有字但缺图 | 构建路径、静态文件请求路径、是否误发布 `dist/` |
| 仍看到旧页面 | 关闭该站全部标签页与主屏幕应用后重开。先备份，避免直接清除网站数据 |
| 浏览器说没有相机 | 顶层 HTTPS 页面、系统相机权限、Safari 网站设置及其他应用的相机占用 |
| 相册为空 | 是否换了域名、浏览器、主屏幕入口或隐私模式。到原入口导出 ZIP |
| 部署失败 | `origin` 写入权限、Git 邮箱、Pages 来源和发布分支保护。请勿在远端 URL 中嵌入凭据 |

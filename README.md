# 2D 形象模型拓展库（cortico-world-figure-library）

[简体中文](#简体中文) · [English](#english)

一个给 Coopanion 使用的 World 扩展：把 **人物 → 2D 主包 → 服装/形态分支** 放进一个可浏览的模型库。用户只下载需要的主包；主包内包含多个分支，安装后在「装扮」里切换。

- 扩展代码仓库：<https://github.com/rszman/cortico-world-figure-library>
- 模型目录与 GitHub Releases 仓库：<https://github.com/rszman/cortico-2d-models>
- 当前模型：**疯狂米塔 / Crazy Mita**（Q 版 2D，版本 `2.3.0`）与 **善良米塔 / Kind Mita**（Q 版 2D，版本 `1.0.0`）
- 疯狂米塔 2.3.0 为 2D 分层骨架版本（新增默认鼠标指针视线跟随与头部/颈部跟随，并修复轮廓白线、脖子/颈环遮挡与右臂错位）：20 个表情、17 个动作、37 个词，不含挥手；坐姿使用完整原画身体叠加实时头部。

## 简体中文

### 初衷

这个扩展的初衷，是把 2D 人物形象和服装分享给更多人：不用每个人自己去翻文件、解压和放目录。安装后打开独立的拓展库，按人物挑选并下载 2D 主包，再回到「装扮」里手动换装；第一个角色是疯狂米塔，后续会持续加入更多人物与服装。

### 功能

- **模型库**：按人物浏览 2D 主包，查看版本、作者、许可、服装/形态分支和预览图。人物介绍页可展示大幅人物海报（目录可选 `poster`，推荐 10:7；缺失时回退到封面）。
- **表情 / 动作快捷面板（自动）**：安装并启用本扩展后，在 Coopanion 0.2.30 启动时会自动为桌宠窗口右侧按钮组添加笑脸按钮；点开即可按当前形象词表选择表情或动作（疯狂米塔 2.3.0 为 20 个表情 / 17 个动作）。仅在 Coopanion 0.2.30 上验证；安装前校验版本和四个前端文件的 SHA-256，备份原文件，不匹配时不修改任何文件。
- **大类分组**：目录可用 `categories` + `character.category` 给同一大类下的人物分组（例如「米塔」下放「疯狂米塔」「善良米塔」）；左侧栏按大类显示标题，下面直接列出该大类的人物。没有大类信息时仍使用原来的「人物」标题。
- **按需下载**：GitHub Releases 优先；下载时显示进度，可取消；安装前校验文件大小与 SHA-256。GitHub 直连不稳定时，模型目录自动尝试 ghproxy.net / jsDelivr 备用镜像，封面/海报/预览图和主包也有镜像回退。
- **图片通道与离线预览**：Coopanion 的设置窗口会拦截外部图片请求；封面、人物海报和分支预览由扩展的 Node 后端获取，再以 data URL 交给界面显示。已知角色的当前预览图随扩展打包，优先于网络读取；其他图片成功后也会持久缓存到扩展数据目录的 `image-cache`，并保留多重镜像回退与加载指示。这样即使 GitHub / CDN 暂时不可达，也不会只剩文字占位。
- **一个 2D 形象 = 一个主包**：服装/形态分支保存在主包内，显示为「主包内分支」，不会作为单独的下载项。
- **已安装管理**：列出 Coopanion `figures` 目录里实际存在的形象；本扩展安装的主包可以更新/卸载，手动安装的同名主包会标明并需要确认后才能替换。
- **安全切换**：不会自动切换桌宠当前形象；更新/替换/卸载正在使用的形象前，会要求用户先在「装扮」里切换到其他形象。
- **更新策略**：设置页提供「手动检查」「自动检查、手动更新（默认）」「自动更新」。自动更新只更新非使用中的、由本模型库安装的主包；更新前备份，失败自动恢复旧包。
- **更新说明**：模型目录按版本保存说明；模型库和安装确认中展示当前版本的更新说明。
- **多个人格**：自动检测 `<Coopanion data>/home/*/data/figures`；发现多个人格时让用户选择安装目标。
- **Windows / Linux / macOS**：支持 Windows、Linux 和 macOS 上的 Coopanion，扩展市场会按平台显示。Linux 下会寻找 XDG 配置/数据目录；macOS 下会寻找 `~/Library/Application Support/Coopanion` 与 `Cortico` 的默认数据目录；各平台同时支持 Coopanion 导出的 `CORTICO_HOME` / `CORTICO_EXTENSIONS_DIR`。
- **中文优先**：界面中文优先；模型名称、目录说明和 README 中英双语。

### 使用

1. 在 Coopanion 扩展市场安装本扩展（或在本地测试时临时安装），重启 Coopanion 后打开「2D 形象模型拓展库」；扩展已启用时，表情动作面板会在启动阶段自动安装。
2. 在「模型库」里选择人物和 2D 主包，点击 **下载并安装**。
3. 安装完成后打开 Coopanion 的「装扮」，手动选择刚安装的形象/分支。
4. 在「已安装」里管理更新和卸载；在「下载管理」查看进度；在「设置」切换更新策略和目录来源；在「关于」查看来源、声明和诊断信息。

扩展本身通过 Coopanion 扩展市场更新，模型目录和主包通过本扩展自己的设置与「刷新目录」更新。

### 模型目录

扩展默认读取：

`https://github.com/rszman/cortico-2d-models/releases/latest/download/catalog.json`

目录结构（简化）：

```json
{
  "schema": 1,
  "categories": [
    { "id": "mita", "name": { "zh": "米塔", "en": "Mita" } }
  ],
  "characters": [
    {
      "id": "crazy-mita",
      "name": { "zh": "疯狂米塔", "en": "Crazy Mita" },
      "category": "mita",
      "models": [
        {
          "id": "standard-2d",
          "name": { "zh": "Q 版 2D 主包", "en": "Chibi 2D Main Pack" },
          "figure": {
            "id": "crazy-mita",
            "version": "2.3.0",
            "archive": "https://.../crazy-mita-2.3.0.zip",
            "sha256": "...",
            "bytes": 21592452,
            "changelog": [{ "version": "2.3.0", "notes": { "zh": "..." } }],
            "author": "ruann & DeepSeek Harness",
            "license": "非官方粉丝自制模型；..."
          },
          "branches": [
            { "id": "disguise", "name": { "zh": "伪装" }, "axis": "form", "option": "disguise" }
          ]
        }
      ]
    }
  ]
}
```

模型版本与扩展版本相互独立。主包内容更新时必须提高 `figure.version`，并继续使用同一个 `figure.id`（例如 `crazy-mita`）。扩展不会安装重复 id 的主包；检测到非本模型库安装的同名包时会要求确认后替换。

`categories` / `character.category` 是可选字段：扩展 0.2.0 起在左侧栏按大类分组显示；旧版扩展和没有大类信息的目录仍按原来的平铺列表显示。每个米塔仍是独立人物，单独拥有自己的 2D 主包、版本和服装/形态分支。

### 安全与范围

- 文件只从 HTTPS（本地测试允许 localhost HTTP）目录地址读取；下载文件校验大小与 SHA-256。
- zip 解压前检查条目路径，拒绝绝对路径和 `..`；限制条目数与解压大小。
- 只读取 `figure.json` 并校验 id / version / 入口文件；不执行下载包里的代码。
- 写入前在扩展数据目录保留最近两份旧包备份；更新失败会尝试自动恢复先前的主包。
- 检测到多个人格时不猜测目标，由用户选择。
- 支持 Windows、Linux 与 macOS 上的 Coopanion、API 6、2D 形象包格式。不把其他格式（如原始 Live2D 模型）转换为 2D 形象包。

### 开发

需要 Node.js 22+。

```sh
npm install
npm test
```

图片离线预览：`assets/catalog/manifest.json` 把远端封面/海报/分支预览 URL 映射到包内文件；请求图片时先查这张映射表，再查内存与磁盘缓存，最后才走网络镜像。新增角色时把预览图放进 `assets/catalog/<角色 id>/` 并在 manifest 里加入对应 URL 即可；未登记的图片仍会自动下载并缓存到扩展数据目录的 `image-cache`。

目录简介：

```text
src/index.js       World 定义（id: figure-library）
src/world.js       目录、下载任务、设置、自动更新与面板数据面
src/images.js      图片读取（本地打包预览 → 内存/磁盘缓存 → 镜像网络回退）
src/paths.js       发现 Coopanion 人格 figures 目录/当前形象
src/catalog.js     模型目录读取与校验
src/installer.js   下载、SHA-256、zip 解压、安装、备份与恢复
src/figures.js     读取已安装主包与模型库标记
assets/catalog/    随扩展打包的已知角色预览图与 URL 映射 manifest.json
webui/client.js    自定义 WebUI 面板（模型库/已安装/下载管理/设置/关于）
webui/styles.css   使用宿主主题变量
test/              Node 测试
```

### 许可证与声明

- 扩展代码（`assets/pet-ui` 除外）：MIT（见 `LICENSE`）。
- `assets/pet-ui` 中的四个 Coopanion 桌宠前端文件修改自 Coopanion 0.2.30（Pal-AI-Lab）的 `cortico-world-desktop-pet` 0.2.0，按 GNU AGPL-3.0-or-later 分发；许可证与上游声明见 `assets/pet-ui/LICENSE`、`assets/pet-ui/THIRD_PARTY_NOTICES.md`、`assets/pet-ui/NOTICE.md`。
- 扩展本身不包含人物模型；内置的封面、海报和分支预览只是当前模型目录的展示缓存，权利归属与对应模型相同。每个模型的作者、来源、许可与鸣谢在模型目录及主包内。
- 「疯狂米塔」/《MiSide》等角色与作品名称和形象的相关权利归其原权利方所有。本扩展及模型库中的粉丝模型不获得原权利方官方认可或授权，属于非官方粉丝创作。
- 请只使用你有权使用的模型。

## English

**2D Figure Expansion Library** is a Coopanion World extension that turns a remote catalog into a browseable **character → 2D main pack → outfit/form branch** library. Users download only the main pack they want; branches live inside that pack and are selected in Coopanion's Dressing after installation.

### Why this exists

The idea is to make 2D character figures and outfits easy to share: nobody should have to hunt for files, unzip them, or place them by hand. Install the extension, open the dedicated expansion library, choose and download a 2D main pack, then pick it in Dressing. Crazy Mita is the first character; more characters and outfits will follow.

### Features

- Browse characters, 2D main packs, versions, authors, licenses, branches and preview images. The character intro can show a large optional `poster` (recommended 10:7); if absent it falls back to the cover.
- Optional desktop-pet shortcut panel (auto-installed): when the extension is enabled, a smile button is added to the pet window's right-side buttons on Coopanion 0.2.30, opening a two-tab emote/action picker fed by the active character vocabulary (Crazy Mita 2.3.0: 20 expressions / 17 actions). Installation is verified against the app version and four frontend SHA-256 hashes, with originals backed up; unsupported versions/files are left untouched. Verified on Coopanion 0.2.30.
- Optional categories: `categories` plus `character.category` group characters under a category heading in the left rail (for example, Mita → Crazy Mita / Kind Mita). Catalogs without categories keep the old flat `人物` heading.
- On-demand downloads from GitHub Releases with optional mirrors, progress, cancellation, size checks and SHA-256 verification. When GitHub is unreachable, the catalog automatically falls back to ghproxy.net / jsDelivr mirrors, and covers, posters, previews and main packs also have mirror fallbacks.
- Coopanion's settings window blocks direct external image requests. Covers, posters and branch previews are fetched by the extension's Node backend and delivered as data URLs to the UI. Current previews for known characters are bundled in the extension and read locally before the network; other successfully fetched images are cached persistently under the extension data directory's `image-cache`. Mirror fallbacks and loading indicators remain.
- One main pack per 2D figure. Outfit/form branches are displayed inside the pack and are not separate downloads.
- Installed-pack management for the real Coopanion `figures` directories. Same-id manually installed packs are detected and require explicit confirmation before replacement.
- The extension never switches the active figure automatically. Updating, replacing or uninstalling an active figure is blocked until it is switched in Dressing.
- Update modes: manual, automatic check with manual update (default), and automatic update. Automatic updates skip active figures, back up the previous pack, and restore it if an update fails.
- Versioned changelog notes shown in the library and update confirmations.
- Multi-persona detection with an explicit target choice when more than one figures directory exists.
- Runs on Coopanion for Windows, Linux and macOS. On Linux it also checks XDG config/data directories; on macOS it checks the default Coopanion / Cortico folders under `~/Library/Application Support`. All platforms also use Coopanion's `CORTICO_HOME` / `CORTICO_EXTENSIONS_DIR`.
- Chinese-first UI; bilingual names and documentation.

### Install/use

Install in the Coopanion extension market (or temporary local install during development), restart Coopanion, then open **2D 形象模型拓展库**. The optional emote/action panel is installed automatically during startup while the extension is enabled. The default catalog URL is the latest release of the model-data repository. Extension updates come from the Coopanion market; model updates come from the extension's catalog/refresh flow.

### License and notice

Extension code is MIT except for the bundled `assets/pet-ui` component, whose four modified Coopanion desktop-pet frontend files are distributed under GNU AGPL-3.0-or-later (see `assets/pet-ui/LICENSE`, `assets/pet-ui/THIRD_PARTY_NOTICES.md`, and `assets/pet-ui/NOTICE.md`). Character models are not bundled with the extension; each model's author, source and license are recorded in the catalog and pack. Fan models are unofficial and are not endorsed by the original rights holders. Only use content you have the right to use.

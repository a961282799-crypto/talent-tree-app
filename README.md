# 学习天赋树 · Talent Tree（Android / iOS App）

> **每个知识点，都连着另一个知识点。**
> AI 帮你理清想学的知识前面要先会什么，学会一个点亮一个。

**下载安卓版**：到 [Releases](../../releases/latest) 下载最新的 `talent-tree-x.y.z.apk`，在手机上打开安装（需要允许"安装未知来源应用"）。打开后在「设置」里选 AI 服务商并填 API Key。

**安卓版更新**：支持更新的 GitHub 签名 APK 会在打开 App 时检查新版本，也可以在「设置 → 检查更新」手动查询。发现新版后，点「下载并安装」，按 Android 提示允许「学习天赋树」安装应用并确认覆盖更新。已有旧版的用户需要先从 Releases 覆盖安装一次带有更新功能的 APK。Google Play 和 iOS 通过各自商店更新。

说一句"我想学会拉格朗日中值定理"，AI 把它拆成一张前置知识图，像游戏里的天赋树一样显示出来。你通过讲解或小测证明自己会了，对应节点才会点亮（铜 / 银 / 金）。

这个 App 由 DeepSeek Harness 插件 `dsh-talent-tree` 改造而来：插件原来依赖 DSH 提供对话，现在 App 自带 AI 对话页，直接调用 DeepSeek（或任何 OpenAI 兼容接口），三个工具 `techtree_plan / techtree_record / techtree_view` 在手机本地执行，知识地图和对话都存在手机里。

| 首页 | 天赋树 | 知识点详情 | 对话里点亮 |
|---|---|---|---|
| ![](docs/home.png) | ![](docs/tree.png) | ![](docs/detail.png) | ![](docs/chat.png) |

## 功能

- **生成天赋树**：首页输入想学的知识，AI 生成前置知识图（概念 / 定理 / 方法 / 证明思路 / 技能，形状各不同），每个点带"钩子"、白话说明和符号说明，公式用 KaTeX 排版。
- **学一遍就够**：所有目标共用一张知识地图。AI 每次都能看到你已有的知识点，同一个知识复用原来的点；名字相近时提醒 AI 确认并合并（也可以在知识点详情里手动合并），掌握程度取较高的。详情卡片会显示"也出现在"哪些目标。
- **全局知识地图**：所有目标画在一张图上，被多个目标共用的点标 🔗。
- **教学质量**：一步一问；检验题必须让学习者自己讲、算或举例；严格评判，卡住时先给提示。App 端硬性把关：点按钮后学习者还没作答不能点亮，每次作答每个点最多升一级，一次最多点亮 6 个；详情卡片显示"点亮依据"。
- **不只是文字**：AI 导师讲解时可以直接画图——函数图（带可拖动的滑块，比如拖着看割线变成切线）、步骤链（证明思路、因果关系）；预测类问题给出可点选的选项，不用打字（点选只算猜测，不能点亮，之后仍要用自己的话解释）。回复下方有「给点提示 / 没看懂，换个说法 / 举个例子 / 画个图」快捷按钮。教学顺序改为：生活比方 → 带数字的小例子 → 图 → 最后才是公式。
- **图片和 PDF**：对话里可以发照片（相册或拍照）和 PDF。PDF 文字在手机上提取（扫描版自动识别），图片由服务商的"看图模型"转写成文字后交给 AI 导师；发题目时 AI 引导你做，而不是直接给答案。
- **天赋树画布**：手机上默认按可读大小打开并对准推荐点，单指拖动、双指缩放，学习路线 ①②③、跳级挑战、点亮动画（带震动）、可上拉下拉的详情卡片、导出图片。
- **首页**：继续上次学习（显示下一个该学的点）、汇总所有目标的"今天要复习"、每个目标的迷你天赋树缩略图；第一次打开有新手引导。
- **设置**：可选 AI 服务商（默认 DeepSeek，还有通义千问、智谱 GLM、Kimi、豆包、硅基流动、OpenAI 和自定义 OpenAI 兼容接口），每家的 Key、模型、看图模型分开保存；界面语言跟随系统 / 简体中文 / English；导出导入学习数据。深色模式自动跟随系统。

## 目录结构

| 路径 | 作用 |
|---|---|
| `src/graph.js` | 纯逻辑（原插件原样保留）：校验、合并、环检测、前置闭包、节点状态 |
| `src/tutor.js` | 教学规则提示词、三个工具的 schema 和本地执行（原插件 `index.js` 的移植） |
| `src/ai.js` | OpenAI 兼容的流式对话客户端 + 工具调用循环 |
| `src/providers.js` | 可选的 AI 服务商列表（地址、常用模型、看图模型、获取 Key 的网址） |
| `src/figure.js` / `src/Figure.jsx` | 回复里的图：` ```plot ` 函数图、` ```flow ` 步骤链、` ```choices ` 点选作答；公式用自带的安全解析器求值（不用 eval） |
| `src/attachments.js` | 图片和 PDF：读取、PDF 文字提取、看图模型转写 |
| `src/storage.js` | 手机本地存储（原生用 Capacitor Preferences，浏览器里用 localStorage） |
| `src/tree.js` / `src/tree.css` | 天赋树画布（原插件 `client.js` 的移植，加了双指缩放和原生分享） |
| `src/screens/` | 首页、天赋树、知识地图、对话、对话列表、设置、新手引导、合并知识点 |
| `src/i18n.js` | 中文 / 英文界面文字 |
| `android/` `ios/` | Capacitor 生成的原生工程 |
| `assets/` | 图标和启动图源文件（`npm run assets` 生成各尺寸） |
| `test/` | `npm test`（Node 22+） |

## 开发

需要 Node.js 22 或更高版本。

```bash
npm install
npm run dev      # 在电脑浏览器里预览（用手机尺寸看：F12 → 切换设备模式）
npm test         # 跑测试
```

第一次打开先到「设置」选 AI 服务商并填 API Key（默认 DeepSeek，在 https://platform.deepseek.com/api_keys 获取）。各家模型名更新很快，设置里列的是常用的几个，其他的可以直接输入。

## 打包安卓

1. 安装 [Android Studio](https://developer.android.com/studio)（自带 JDK 和 Android SDK）。路径里有中文（比如「插件」文件夹）时安卓打包偶尔会出怪错，已在 `android/gradle.properties` 里放行；真遇到问题就把整个文件夹挪到纯英文路径，比如 `C:\dev\talent-tree`。
2. 在本文件夹运行：
   ```bash
   npm install
   npm run android   # 构建网页、同步到安卓工程、打开 Android Studio
   ```
3. Android Studio 里点 ▶ 装到手机或模拟器上试用。
4. 上架用的安装包：菜单 **Build → Generate Signed App Bundle / APK** → 选 **Android App Bundle (.aab)** → 新建签名密钥（**密钥文件和密码一定要备份，丢了就再也无法更新这个 App**）。

每次改了 `src/` 里的代码，重新运行 `npm run sync` 再在 Android Studio 里运行。

## 用 GitHub 自动打包安卓

仓库里的 `.github/workflows/android.yml` 会在 GitHub 的服务器上打包，不用自己装 Android Studio：

- **发一个新版本**：在 GitHub 网页上进入 **Releases → Draft a new release**，在 "Choose a tag" 里输入新版本号（比如 `v1.0.1`，必须以 `v` 开头）并选择创建，然后点 **Publish release**。大约 5–10 分钟后，签好名的 `.apk`（给用户下载安装）和 `.aab`（上传 Google Play 用）会自动出现在这个 Release 下面。
- **只想试打一个包**：进入 **Actions → Android APK → Run workflow**，跑完后在这次运行的 Artifacts 里下载。
- 签名用的是仓库 Secrets 里的 4 个值（`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`）。密钥文件本身只在你电脑的 `release-key/` 文件夹里，不会上传到仓库，**一定要另外备份**：丢了就无法再给已安装的用户发更新。
- App 从 GitHub Releases 检查 `vX.Y.Z` 正式版及对应的签名 `talent-tree-X.Y.Z.apk`。发版流程通过 `assembleRelease -PgithubUpdates=true` 启用 APK 内的更新功能，使用默认的 `bundleRelease` 构建 Google Play 的 AAB。

## 打包 iOS

iPhone 版的最低系统版本是 iOS 15。需要 Xcode 26 或更新版本构建。

```bash
npm install
npm run ios      # 构建、同步到 iOS 工程、打开 Xcode
```

Xcode 里选择你的开发者团队（Signing & Capabilities），连上 iPhone 运行；上架用 **Product → Archive** 上传到 App Store Connect。

也可以用 GitHub Actions 的 **iPhone build** 构建。在运行结果的 **Artifacts** 中下载 `talent-tree-ios-unsigned`，解压得到 iPhone 真机用的 `.ipa`。这个包需要签名后才能安装。分发给测试用户时，在 Xcode 选择签名团队并上传到 App Store Connect，再通过 TestFlight 邀请测试。

## 上架前清单

- **App ID**：现在是 `com.tao.talenttree`（在 `capacitor.config.json`、`android/app/build.gradle` 的 `applicationId`、Xcode 的 Bundle Identifier 里）。上架后不能改，想换现在就换。
- **版本号**：每次上传新版本，把安卓 `android/app/build.gradle` 的 `versionCode` 加 1、`versionName` 改成新版本；iOS 在 Xcode 里改 Version / Build。
- **图标**：替换 `assets/icon-only.png`（1024×1024）等文件后运行 `npm run assets`。
- **隐私政策**：两个商店都要求提供隐私政策网址，草稿见 `PRIVACY.md`，改好后放到任意能公开访问的网页上。
- **AI 服务的 Key**：现在需要用户自己填 DeepSeek API Key，普通用户门槛较高，审核也可能因为"需要额外账号才能用"被问到。正式上线建议搭一个自己的后端转发服务（Key 放在服务器上，可以加登录和用量限制），然后把 `src/storage.js` 里的默认 `baseUrl` 改成你的服务器地址。
- **商店账号**：Google Play 开发者账号一次性 25 美元，新个人账号需要先做封闭测试（一定数量的测试者、持续一段时间）才能正式发布；Apple 开发者计划每年 99 美元。
- **中国大陆上架**：国内安卓商店（华为、小米、OPPO、vivo 等）一般要求 APP 备案，很多还要软件著作权；面向公众提供生成式 AI 服务还涉及相关备案或登记，App Store 中国区对 AI 类 App 也有类似要求。具体要求变化较快，提交前请到各商店开发者后台核实。

## 数据存放

- 知识地图、对话、设置都只存在手机上（安卓 SharedPreferences / iOS UserDefaults）。
- 对话内容会发给你在设置里配置的 AI 服务商，不会发到其他地方。
- 「设置 → 导出学习数据」可以把知识地图存成 JSON 备份，换手机后再导入。

## 许可

© 2026 Tao，保留所有权利。源码公开供查看和学习；未经作者许可，不得复制、修改后发布或用于商业用途。详见 [LICENSE](LICENSE)。

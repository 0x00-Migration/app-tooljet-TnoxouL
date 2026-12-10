# ToolJet for Dopame OS

把低代码内部工具平台 ToolJet 做成 Dopame OS 应用：ToolJet 服务端连同它需要的 PostgreSQL、PostgREST、Valkey 随包运行，前端作为应用页面，只在本机可见。

## 原项目

- [ToolJet/ToolJet](https://github.com/ToolJet/ToolJet) 社区版 v4.0.9-lts，AGPL-3.0（见 `LICENSE`）。取官方镜像 `tooljet/tooljet-ce:v4.0.9-lts` 里 `/app` 下的构建产物（服务端、前端、插件和依赖），不改源码。
- [PostgreSQL](https://www.postgresql.org/) 17.12，[theseus-rs/postgresql-binaries](https://github.com/theseus-rs/postgresql-binaries) 的便携构建，PostgreSQL License。
- [PostgREST](https://github.com/PostgREST/postgrest) 12.2.0 静态构建，MIT。ToolJet 的内置数据库经它读写。
- [Valkey](https://github.com/valkey-io/valkey) 8.1.4，BSD-3-Clause。ToolJet 用它做任务队列和缓存。

`scripts/vendor.ts` 按固定版本下载到 `vendor/`（不进 Git），每个文件下载后核对 SHA-256。

## 安装

在 Dopame OS 的终端里（系统自带 git、bun 和 acdev）：

```bash
git clone https://github.com/0x00-Migration/app-tooljet-TnoxouL.git
cd app-tooljet-TnoxouL
bun install
bun run vendor
acdev install
```

`bun run vendor` 按固定版本下载随包程序到 `vendor/` 并核对 SHA-256；`acdev install` 打包并装进 `~/.local/share/acde/packages/tooljet`。装好后注销并重新登录（系统在登录时读取已装的应用），启动台里就有“ToolJet”，点开即可。首次打开要建库、跑数据库迁移，一到两分钟，之后打开都很快。不用另装依赖、改配置或敲别的命令。

## 改了什么

不改原项目的源码，只在外面加一层，再在构建时处理几处路径：

- `server.ts`、`src/server/`：应用后端。首次启动时为每个安装生成密钥（加密主密钥、会话密钥、PostgREST 的 JWT 密钥、数据库和 Valkey 密码），存进应用数据目录的 `secrets.json`（权限 600）。依次起 PostgreSQL（只开 Unix 套接字，密码认证），后端收到停止信号时先让 PostgreSQL 快速正常关闭再退出（系统重启后端时下次启动不用崩溃恢复，新旧数据库也不会抢同一个数据目录）、Valkey、跑建库和迁移脚本、PostgREST、ToolJet；`/api` 下的请求和 `/ws`、`/yjs` 两条 WebSocket（通知、多人编辑）转给 ToolJet，其余页面地址都返回前端的 `index.html`，由前端路由处理。后端一启动就开始应答，ToolJet 还没就绪时 `/api` 请求等它就绪。
- `scripts/vendor.ts` 里的两处文字替换（`PATCHES`）：
  - 建库脚本：ToolJet 的 `create-database.js` 先用系统的 `which` 确认有 `createdb`，Dopame OS 没有 `which`，脚本一开头就退出。去掉这个检查；`createdb` 用随包 PostgreSQL 里的那个，后端启动 ToolJet 的脚本时把它的 `bin` 放在 `PATH` 最前面。
  - 工作区标识：ToolJet 从工作区名字生成地址里用的标识，只保留字母、数字和连字符，名字全是中文时标识为空，应用地址变成 `//apps/…`，“新建应用”后打开的是一个不存在的外部网站。标识为空时改用 `workspace-` 加时间串。
- `shims/isolated-vm`：ToolJet 用 `isolated-vm`（V8 的原生扩展）在服务端跑用户写的 JavaScript 查询。Bun 加载不了这个扩展，换成按同一套接口、基于 `node:vm` 写的实现。
- `shims/ibm_db`：IBM Db2 数据源插件的原生客户端需要 `libcrypt.so.1` 和 `libxml2.so.2`，Dopame OS 都没有；它在服务启动时就被加载，加载失败整个后端退出。换成同名替身：其他数据源照常可用，选 IBM Db2 时连接报“Dopame OS 上不可用”。
- `scripts/page.ts`：
  - 替换前端里留给部署时填的子路径占位符；
  - `index.html` 原本靠 `<base href="/">` 解析相对的脚本和样式路径，当前运行时按页面自己的路径解析（已报告：0x00-Community/libacde#25），所以改成从根目录引用，webpack 的公共路径也设为 `/`；
  - 把 `page/acde/` 复制进页面，并在 `<head>` 最前面注入其中的 `windows.js`、`actions.js`、`a11y.js`、`tools.js` 和 `tools.css`。
- `page/acde/windows.js`：ToolJet 的“预览”和仪表盘的“启动”都用 `window.open` 开新标签页，应用窗口里这样打不开。这个脚本接管同源地址的 `window.open`，在 ToolJet 窗口里用前端路由切到该地址（不整页跳转：Dopame OS 上整页跳转会重启应用后端）。不另开窗口：Dopame OS 上新窗口就是这个应用的另一个实例，带着自己的一套后端，两个 PostgreSQL 写同一个数据目录会把数据库写坏，所以清单不设 `multiple`，ToolJet 只运行一个实例。
- `page/acde/actions.js`、`page/acde/actions/`：给 Dopame 总管调用的功能，见下文“总管”。
- `page/acde/a11y.js`、`page/acde/a11y/`：给界面里没有名字的控件补上名字，见下文“总管”。
- `page/acde/tools.js`、`page/acde/tools/`、`page/acde/features/`、`src/server/changes.ts`：新功能，见下文“新功能”。
- 前端代码里有些图片写成相对路径（如 `assets/images/logo-fallback.svg`），在 `/applications/...` 这类地址下会请求到 `/applications/assets/...`；后端把这类请求重定向到根目录下的 `/assets/...`。

## 服务

- 内存：清单写 `heapMb: 1024`，应用沙箱的内存上限因此是 4 GiB。不写时上限只有约 1 GiB，Dopame OS 上数据库加 API 会在首次启动跑迁移时超限被系统杀掉。
- 随包 PostgreSQL 以 `synchronous_commit=off` 启动：提交不逐个等落盘，虚拟机磁盘上首次迁移从半小时以上降到几分钟；崩溃时最多丢最后不到一秒的提交，数据库保持一致。
- 随包：PostgreSQL、PostgREST、Valkey、ToolJet，列在 `acde.config.jsonc` 的 `backend.files`。数据放在应用数据目录：`postgres/`（数据库）、Valkey 的工作目录、`secrets.json`。运行时不往安装目录写文件。
- 通信：
  - PostgreSQL 只监听 Unix 套接字，放在运行时给应用的套接字目录里；
  - ToolJet 连接 Valkey（`REDIS_HOST`、`REDIS_PORT`）和 PostgREST（`PGRST_HOST`）的配置只收主机和端口，ToolJet 自己也监听 TCP 端口，所以这三个都只绑 `127.0.0.1`，端口每次启动另取空闲的；Valkey 设了密码，PostgREST 用 JWT 密钥；
  - 页面到后端走运行时的同源转发。
- 没有现场安装的服务。

## 核心功能怎么验

1. **创建工作区和管理员**：打开应用，等 ToolJet 启动（首次要建库、跑数据库迁移，比之后慢）→ 出现注册页，填名字、邮箱、密码 → 填工作区名称 → 进入仪表盘，左上角是新建的工作区。
2. **拖组件搭一个表单应用**：仪表盘“Create new app”→ 起名进入编辑器 → 左侧“Components”把“Form”拖到画布，在右侧属性里把字段改成“姓名”“城市” → 再把“Data Table”拖到画布。
3. **在内置数据库建表，表单写入后表格里查到**：
   - 仪表盘左侧“Database”→ 新建表 `customers`，加 `name`、`city` 两个文本列；
   - 回到应用编辑器，左侧“Queries”新建两个“ToolJet Database”查询：`addCustomer` 选 `customers` 表、操作“Create row”，`name` 填 `{{components.form1.data.name}}`、`city` 填 `{{components.form1.data.city}}`；`listCustomers` 选同一张表、操作“List rows”，在“Settings”里打开“Run this query on application load”；
   - `addCustomer` 的“Settings”里加事件：“Query Success”时运行 `listCustomers`；表单的事件里加：“On submit”时运行 `addCustomer`；
   - 表格的数据填 `{{queries.listCustomers.data}}`；
   - 在表单里填姓名和城市，点“Submit”→ 表格里出现这一行。
4. **发布后在另一个窗口使用**：右上角版本按钮 → “Save version”→ 再点版本按钮选“Release”→ 回到仪表盘，应用卡片上点“Launch”（或编辑器里的“Preview”）→ ToolJet 窗口切到已发布的应用 → 填表提交，表格里出现新行。Dopame OS 上不能在另一个窗口打开，见“已知限制”。

## 已知限制

- 应用包较大（后端约 1.1 GB，主要是 ToolJet 自身的依赖和插件）。
- 授权相关的企业版功能（Git 同步、多环境等）在社区版里本就不可用，日志里会有对应的 404 和 451 应答，不影响使用。
- 已发布的应用在 ToolJet 窗口里打开，不能另开一个窗口同时用：Dopame OS 上一个应用实例只有一个窗口，第二个窗口就是第二个实例，各带一套后端却共用同一个数据目录，两个 PostgreSQL 同时写会损坏数据库。等系统支持一个实例开多个窗口后再恢复。

## 新功能

四个功能都和 Dopame 桌面打通：CSV 和备份文件经系统的文件选择器或“文档”“下载”文件夹读写（`acde.config.jsonc` 里声明 `fs` 的这两个位置；选文件用网页标准的 `showOpenFilePicker()`，运行时交回只读文件句柄，应用不需要宿主上的文件路径）。每个都有界面入口——左侧图标栏的扳手“Dopame 工具”打开的面板——也都能由总管调用。

| 功能 | 用途 | 界面 | 总管能调用 |
| --- | --- | --- | --- |
| 从数据表一键生成表单应用 | 选一张内置数据表，直接生成上面是表单、下面是数据表格的应用并打开编辑器；上游要手工拖组件、写查询、绑定字段 | 面板“从数据表生成表单应用” | `create_form_app` |
| 数据变更记录与撤销 | 记下内置数据库每次新增、修改、删除的行（改前和改后），可以查看，也可以撤销任意一次：新增的删掉、删除的放回、修改的改回原值。总管或人改错了数据能一键找回 | 面板“数据变更记录” | `list_changes`、`undo_change` |
| 从 CSV 建表 | 用系统文件选择器选一个 CSV，按内容推断每列类型（整数、小数、真假、日期时间、文字），预览列名和类型后建表并写入全部行 | 面板“从 CSV 建表” | `import_csv_table`（读“文档”或“下载”里的文件） |
| 整库备份与恢复 | 把工作区全部数据表（列定义和所有行）备份成一个 JSON 存到“文档”；从备份恢复时重建当前缺少的表并写回数据，已有的同名表不覆盖 | 面板“备份与恢复” | `backup_database`、`restore_database` |

实现：

- 变更记录在应用后端（`src/server/changes.ts`）：页面对内置数据库的写入都经后端转发到 ToolJet（`/api/tooljet-db/proxy/<表>`），后端在转发修改和删除前按同样的条件读出原来的行，新增时要求 PostgREST 回传新行（页面没要时再去掉回传的内容，页面看到的响应不变），记进应用数据目录的 `dopame/changes.json`，每个工作区保留最近 200 次。撤销也经同一条转发，用当前登录用户的会话，权限和人在数据库页面里操作一样。
- 已发布应用里的查询由 ToolJet 服务端直接写数据库，不经过这条转发，所以不在变更记录里；数据库页面里的编辑和总管的写入都会记录。撤销要求表有 `id` 主键（ToolJet 建表默认带）。
- CSV 列名只保留字母、数字和下划线（ToolJet 内置数据库的要求），中文等列名改成 `column_N`，预览里列出原名和新名的对应。
- 备份恢复时不写回 `id`，由新表重新编号，避免和自增序列冲突。
- 页面代码在 `page/acde/features/`（功能本身）、`page/acde/tools/`（面板）、`page/acde/tools.js`（图标栏按钮），总管功能在 `page/acde/actions/`，两边调用同一段逻辑。

怎么验：

1. **一键生成表单应用**：左侧扳手“Dopame 工具”→“从数据表生成表单应用”选一张表、填应用名 →“生成表单应用”→ 打开这个应用的编辑器：上面的表格列出表里的数据，下面是每列一个输入框的表单，填好点 Submit 写入这张表。
2. **数据变更记录与撤销**：在“Database”里给一张表加一行、改一行、删一行 → 打开面板“数据变更记录”看到这三次改动 → 分别点“撤销”→ 回到表里，新加的行没了、改的行恢复原值、删的行回来了。
3. **从 CSV 建表**：准备一个 CSV（第一行是列名）→ 面板“选择 CSV 文件…”→ 列出每列的新名字和推断的类型 → 填表名，点“建表并导入”→“Database”里出现这张表，行数和内容与 CSV 一致。
4. **整库备份与恢复**：面板“备份到‘文档’”→“文档”里出现“ToolJet 备份 工作区 日期 时刻.json”→ 在“Database”里删掉一张表 →“从备份恢复…”选这个文件 → 这张表和它的数据回来，其他表提示已存在、没有覆盖。

本地调试：

```bash
acdev action tooljet list_changes '{}'
acdev action tooljet undo_change '{}'
acdev action tooljet import_csv_table '{"file":"产品清单.csv","table":"products","preview":true}'
acdev action tooljet backup_database '{}'
acdev action tooljet restore_database '{"file":"ToolJet 备份 Test Workspace 2026-12-04 1550.json"}'
```

## 总管

### 总管能调用

`acde.config.jsonc` 的 `actions` 声明了下面这些功能，`page/acde/actions.js` 在页面一加载就用 `acde:actions` 登记处理函数。处理函数用窗口里当前登录的账号调用 ToolJet 自己的接口，权限和人手动操作时一样；没登录时返回 `not_signed_in`。表、应用可以用名字或编号指定。做完会把窗口切到结果页；如果用户正在应用编辑器里，就不切页——在 Dopame OS 上从编辑器跳出会整页重载、连带重启后端，正在编辑的内容会被打断，紧接着的下一次调用也会因页面还没登记好处理函数而落空。结果里可能带 `next`：接下来可以用哪个功能做什么（如建完表后用 `insert_rows` 写数据或用 `create_form_app` 生成表单应用、发布后用 `open_app` 打开），总管据此顺着往下做或向用户提议；这张表在 `page/acde/actions.js` 的 `NEXT`。

| 功能 | 用途 | 对应核心功能 |
| --- | --- | --- |
| `list_workspaces` | 列出能用的工作区，标出当前所在的 | 1 |
| `create_workspace` | 新建工作区并切换过去 | 1 |
| `list_tables` | 列出当前工作区内置数据库的表和列 | 3 |
| `create_table` | 建表（自动带自增主键 `id`；列类型 text、integer、number、boolean、datetime、json） | 3 |
| `insert_rows` | 向表里写入一行或多行 | 3 |
| `query_rows` | 查询表里的行，可按列值筛选 | 3 |
| `list_apps` | 列出应用，可按名字搜索 | 2、4 |
| `create_form_app` | 按一张表生成表单应用：表单每列一个输入框，提交写入该表；下面的表格显示表里的数据，提交后自动刷新 | 2、3 |
| `publish_app` | 保存并发布应用正在编辑的版本 | 4 |
| `open_app` | 在 ToolJet 窗口里打开已发布的应用 | 4 |

`create_form_app` 用 `page/acde/form-app-template.json`（一个“表单 + 表格 + 写入查询 + 列出查询”的应用定义）按选定的表改写后导入。

本地调试：

```bash
acdev action tooljet create_table '{"name":"orders","columns":[{"name":"item"},{"name":"qty","type":"integer"}]}'
acdev action tooljet create_form_app '{"table":"orders","app_name":"订单录入"}'
acdev action tooljet publish_app '{"app":"订单录入"}'
acdev action tooljet open_app '{"app":"订单录入"}'
```

### 主动提醒

打开应用时，如果当前工作区已有数据表、却 7 天内没在“文档”里留下备份（`ToolJet 备份 工作区名 …json`），发一条系统通知（Web Notification），显示在总管球旁边：“‘工作区’还没备份过（或已经 N 天没备份），可让总管或在 Dopame 工具里备份”，每个工作区每天最多一次（`page/acde/features/reminders.js`）。

### 总管能操作

ToolJet 界面里不少图标按钮、代码编辑框和下拉框没有可读的名字。`page/acde/a11y.js` 在页面变化时给它们补上英文名字（与界面语言一致），按核心功能走到的地方都覆盖了：

- 左侧栏图标（Dashboard、Database、Data sources、Workspace constants、Notifications、Settings 等）；仪表盘的新建文件夹、搜索文件夹、应用卡片的更多菜单；
- 编辑器：组件工具条（依赖、属性和样式、删除）、组件名、各属性和查询的代码编辑框（按字段标签命名，如 Title、Fields、Run Only If）、事件弹层的 Event、Action、Query 下拉框、查询面板里每列的值和删除按钮；
- 数据库页：表格的行选择框；建表对话框里每列的类型、主键、非空和选项（名字带上列名）；
- 没有名字的对话框取其标题作名字，其余没有名字的输入框、下拉框取旁边的字段标签。
- 下拉框的当前选中项写进 `aria-valuetext`：react-select（如建表时的列类型，读作“Type of column id: serial”）和 Radix 下拉按钮（如事件里的 Event、Action，读作“Event: On submit”）都能读出当前值；查询面板里“表名”“操作”这类弹出选择按钮按“标签: 当前值”命名（如“Table name: customers”），上游两个都叫“Select...”。

建表对话框里的列类型下拉框，原本“Select...”显示层盖在输入框上，按元素点击点不进去；现在输入框（透明）铺满整个下拉框，点击照常展开。

## 构建与调试

```bash
bun install
bun run vendor     # 下载随包程序到 vendor/
acdev check
acdev dev          # 本机调试
acdev build        # 打包到 .acde/
```

## AI 工具

- Claude Code（Claude Opus 5.5）

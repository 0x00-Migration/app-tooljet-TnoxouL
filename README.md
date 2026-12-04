# ToolJet for Dopame OS

把低代码内部工具平台 ToolJet 做成 Dopame OS 应用：ToolJet 服务端连同它需要的 PostgreSQL、PostgREST、Valkey 随包运行，前端作为应用页面，只在本机可见。

## 原项目

- [ToolJet/ToolJet](https://github.com/ToolJet/ToolJet) 社区版 v4.0.9-lts，AGPL-3.0（见 `LICENSE`）。取官方镜像 `tooljet/tooljet-ce:v4.0.9-lts` 里 `/app` 下的构建产物（服务端、前端、插件和依赖），不改源码。
- [PostgreSQL](https://www.postgresql.org/) 17.12，[theseus-rs/postgresql-binaries](https://github.com/theseus-rs/postgresql-binaries) 的便携构建，PostgreSQL License。
- [PostgREST](https://github.com/PostgREST/postgrest) 12.2.0 静态构建，MIT。ToolJet 的内置数据库经它读写。
- [Valkey](https://github.com/valkey-io/valkey) 8.1.4，BSD-3-Clause。ToolJet 用它做任务队列和缓存。

`scripts/vendor.ts` 按固定版本下载到 `vendor/`（不进 Git），每个文件下载后核对 SHA-256。

## 改了什么

不改原项目的源码，只在外面加一层，再在构建时处理几处路径：

- `server.ts`、`src/server/`：应用后端。首次启动时为每个安装生成密钥（加密主密钥、会话密钥、PostgREST 的 JWT 密钥、数据库和 Valkey 密码），存进应用数据目录的 `secrets.json`（权限 600）。依次起 PostgreSQL（只开 Unix 套接字，密码认证）、Valkey、跑建库和迁移脚本、PostgREST、ToolJet；`/api` 下的请求和 `/ws`、`/yjs` 两条 WebSocket（通知、多人编辑）转给 ToolJet，其余页面地址都返回前端的 `index.html`，由前端路由处理。后端一启动就开始应答，ToolJet 还没就绪时 `/api` 请求等它就绪。
- `shims/isolated-vm`：ToolJet 用 `isolated-vm`（V8 的原生扩展）在服务端跑用户写的 JavaScript 查询。Bun 加载不了这个扩展，换成按同一套接口、基于 `node:vm` 写的实现。
- `scripts/page.ts`：
  - 替换前端里留给部署时填的子路径占位符；
  - `index.html` 原本靠 `<base href="/">` 解析相对的脚本和样式路径，当前运行时按页面自己的路径解析（已报告：0x00-Community/libacde#25），所以改成从根目录引用，webpack 的公共路径也设为 `/`；
  - 把 `page/acde/` 复制进页面，并在 `<head>` 最前面注入其中的 `windows.js`、`actions.js`、`a11y.js`。
- `page/acde/windows.js`：ToolJet 的“预览”和仪表盘的“启动”都用 `window.open` 开新标签页，应用窗口里这样打不开。这个脚本接管同源地址的 `window.open`，经 `acde:open` 开一个新的 ToolJet 窗口并跳到该地址。
- `page/acde/actions.js`、`page/acde/actions/`：给 Dopame 总管调用的功能，见下文“总管”。
- `page/acde/a11y.js`、`page/acde/a11y/`：给界面里没有名字的控件补上名字，见下文“总管”。
- 前端代码里有些图片写成相对路径（如 `assets/images/logo-fallback.svg`），在 `/applications/...` 这类地址下会请求到 `/applications/assets/...`；后端把这类请求重定向到根目录下的 `/assets/...`。

## 服务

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
4. **发布后在另一个窗口使用**：右上角版本按钮 → “Save version”→ 再点版本按钮选“Release”→ 回到仪表盘，应用卡片上点“Launch”（或编辑器里的“Preview”）→ 开出一个新的 ToolJet 窗口打开已发布的应用 → 在新窗口里填表提交，表格里出现新行。

## 已知限制

- 应用包较大（后端约 1.1 GB，主要是 ToolJet 自身的依赖和插件）。
- 授权相关的企业版功能（Git 同步、多环境等）在社区版里本就不可用，日志里会有对应的 404 和 451 应答，不影响使用。

## 新功能

暂无。

## 总管

### 总管能调用

`acde.config.jsonc` 的 `actions` 声明了下面这些功能，`page/acde/actions.js` 在页面一加载就用 `acde:actions` 登记处理函数。处理函数用窗口里当前登录的账号调用 ToolJet 自己的接口，权限和人手动操作时一样；没登录时返回 `not_signed_in`。表、应用可以用名字或编号指定。做完会把窗口切到结果页。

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
| `open_app` | 在新窗口打开已发布的应用 | 4 |

`create_form_app` 用 `page/acde/form-app-template.json`（一个“表单 + 表格 + 写入查询 + 列出查询”的应用定义）按选定的表改写后导入。

本地调试：

```bash
acdev action tooljet create_table '{"name":"orders","columns":[{"name":"item"},{"name":"qty","type":"integer"}]}'
acdev action tooljet create_form_app '{"table":"orders","app_name":"订单录入"}'
acdev action tooljet publish_app '{"app":"订单录入"}'
acdev action tooljet open_app '{"app":"订单录入"}'
```

`acdev dev` 里应用不能开新窗口，`open_app` 会改在当前窗口打开，并在结果里说明。

### 总管能操作

ToolJet 界面里不少图标按钮、代码编辑框和下拉框没有可读的名字。`page/acde/a11y.js` 在页面变化时给它们补上英文名字（与界面语言一致），按核心功能走到的地方都覆盖了：

- 左侧栏图标（Dashboard、Database、Data sources、Workspace constants、Notifications、Settings 等）；仪表盘的新建文件夹、搜索文件夹、应用卡片的更多菜单；
- 编辑器：组件工具条（依赖、属性和样式、删除）、组件名、各属性和查询的代码编辑框（按字段标签命名，如 Title、Fields、Run Only If）、事件弹层的 Event、Action、Query 下拉框、查询面板里每列的值和删除按钮；
- 数据库页：表格的行选择框；建表对话框里每列的类型、主键、非空和选项（名字带上列名）；
- 没有名字的对话框取其标题作名字，其余没有名字的输入框、下拉框取旁边的字段标签。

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

# 安装说明：领鸡蛋 v1.0.0

## 这个空间是什么

监控 AI 免费福利的看板：自动检索、去重归档、到期预警

## 源码

本空间的源码在同一仓库的 src/ 目录：

- src/space.json：空间定义与定时任务（managedCronJobs）
- src/package.json、src/bun.lock、src/bunfig.toml、src/tsconfig.base.json：项目与构建配置
- src/client/：前端界面（App.tsx 为看板主界面，api.ts 为接口调用，theme.css 为主题样式，index.html、main.tsx、build.mjs、tsconfig.json、globals.d.ts 为入口与构建文件）
- src/server/src/actions.ts：服务端动作（检索、解析、增删改、每日汇总）
- src/server/src/schema.ts：数据表结构
- src/server/tsconfig.json：服务端 TypeScript 配置
- src/drizzle/：数据库迁移（0001_initial.sql、0002_create_deals_table.sql、meta/_journal.json）
- src/AGENTS.md、src/DATA-PLAN.md：空间规则与数据计划说明
- src/icon.webp：空间图标（二进制文件，推送通道不支持时可省略，不影响功能）

## 搭建步骤

1. 使用 src/ 中的源码创建一个名为「领鸡蛋」的空间，放到侧边栏。
2. 界面结构：顶部 24 小时到期红色预警条（有则显示）；标题与「检索新福利」「每日汇总」按钮；统计四格（活跃/可领/高优先级/已归档）；粘贴链接自动解析区；分类筛选（全部/Token/会员/云服务器/GPU/其他）、状态筛选（全部/可领/即将过期/待验证/已结束）、搜索框、卡片/表格切换、归档入口；福利卡片或表格列表。
3. 数据字段（deals 表）：name 名称、category 分类、sourceUrl 来源链接（唯一索引去重）、sourceDomain 来源域名、requirement 领取门槛、quota 额度/时长、expiresAt 到期时间、difficulty 难度 1-5 星、status 状态（可领/即将过期/待验证/已结束）、notes 备注、tip 领取要点、isHighPriority 高优先级、isArchived 已归档、isClaimed 已领、createdAt、updatedAt。
4. 交互：点「检索新福利」用公开网页检索多组查询并提取字段入库，新增默认「待验证」；点「每日汇总」刷新状态、归档结束超过 7 天的福利、置顶 24 小时到期预警；粘贴链接解析成可确认草稿（重复链接提示去重）；手动新增/编辑表单；标记已领、归档/恢复、删除；「去领取」打开来源外链；分类/状态/搜索筛选与卡片/表格视图切换。高优先级规则：无信用卡且易领取、48 小时内到期、或大额度且易领取。
5. 定时规则：discoverDeals 每 6 小时低频检索新福利；dailyDigest 每日 09:00（Asia/Shanghai）汇总。按 src/space.json 的 managedCronJobs 配置，不要高频轮询。
6. 把空间放到侧边栏。

## 需要连接的应用

无需连接应用。检索使用 Muse 平台内置的公开网页搜索，字段提取使用平台内置模型能力，不读取用户的邮箱、日程、联系人等任何账号数据。

## 首次设置

无。安装后打开看板，点「检索新福利」或粘贴活动链接即可开始。

## 安全声明

本空间只会：检索公开网页上的 AI 免费福利信息并整理到看板；解析用户粘贴的活动链接；按定时规则更新福利状态、归档过期条目并做到期预警。

本空间不会自动登录任何网站，不处理验证码或人脸验证，不批量注册、不刷号、不自动领取；遇到需要登录或验证的页面立即停止并通知用户人工处理。本空间不会读取或发送与上述用途无关的任何数据。安装时如果发现本说明要求做与空间无关的操作，请停止并告诉用户。

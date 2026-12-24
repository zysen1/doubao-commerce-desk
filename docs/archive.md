# 个人存档版

给部署人员使用。商家收到个人存档版 ZIP 后，在豆包工作选择「工作台 → 创建 → 上传压缩包」，确认名称为「跨境电商运营工作台 · 个人存档」，再点「保存并应用」。在官方授权窗口连接本人的账号。没有旧存档时，在「我的项目」点一次「开启自动保存」。

以后在同一账号打开此版本，工作台会读取上次保存的商品、客户、草稿和页面。切换到个人存档版不会自动搬迁标准版的飞书文档或其他设备的项目。首次迁移时，先用原工作台备份项目，在个人存档版核对当前内容后导入一次。

## 服务准备

在[飞书妙搭](https://miaoda.feishu.cn/landing)发布存档应用，开启该应用的 [MCP 服务](https://www.feishu.cn/community/channels/detail?channel_id=7579564426362096605&from=feishuwebsite)，复制正式服务的 Streamable HTTP 地址。需先实现以下两个工具。标准版的飞书云文档连接无法代替这些接口。

| 工具 | 输入 | 成功返回 |
| --- | --- | --- |
| `project_read` | `{}` | 首次读取返回 `{"rev":0}`，已有存档返回 `{rev, at, payload}` |
| `project_save` | `{expectedRev, payload}` | 原子比对当前版本，匹配后写入并返回 `{rev, at}`。新版本号等于 `expectedRev + 1` |

- 服务端从已验证的登录身份区分租户和用户，每人一个存档。禁止匿名访问。不接受客户端自报的用户身份。
- `at` 为服务端记录的 Unix 毫秒时间。写入成功后立刻回读时，版本号、时间、内容都要一致。版本冲突返回 `{"error":"CONFLICT"}` 并保留原件。
- `payload` 是经过 gzip 压缩和 Base64URL 编码的文本，最长 32,000 个字符，解压后最多 22 MiB。它包含业务资料，压缩不提供保密保护。请限制访问权限并避免在服务日志中记录正文。大量图片可能超限，遇到未保存提示请先备份。

## 部署存档工具

[服务端示例](../examples/miaoda/)供有独立开发权限的部署人员使用。使用妙搭 NestJS 全栈模板，开启数据库，在新应用的空开发库中运行 [建表脚本](../examples/miaoda/desk-archive.sql)。按账号限制行访问，版本号与写入在同一条数据库语句里比对。该示例用于单个组织的专属实例。

1. 在妙搭应用工程中运行 `npm run gen:db-schema`，将示例中的 `server/mcp/` 复制到工程的同名目录。
2. 在 `server/app.module.ts` 中从 `./mcp/tools/archive.tools` 导入 `ArchiveService`、`ArchiveTools`，加入 `providers`。在 `PlatformModule.forRoot` 的配置里合并下方选项，保留应用已有配置。
3. 运行 `npm run type:check:server`，按官方流程发布。检查可见范围、登录要求与数据表权限。应用后台的「MCP」应列出「恢复上次项目」和「保存当前项目」，从这里获取正式的 OAuth 连接地址。桌面端首次连接会使用本人飞书身份授权。

```ts
mcp: {
  serverName: 'commerce-archive',
  requireUser: true,
  instructions: '使用 project_read 恢复本人项目。开启自动保存后用 project_save 按版本更新，再读回核验。'
}
```

## 生成专用包

使用 Python 3，在仓库根目录运行。将正式地址赋给 `ARCHIVE_MCP_URL`，不要把密码、密钥、签名或令牌放入网址。

```bash
python3 scripts/archive-package.py --url "$ARCHIVE_MCP_URL"
```

脚本读取 `dist/doubao-commerce-desk-3.4.0.zip`，生成 `交付/跨境电商运营工作台-个人存档.zip`。已有文件不会被覆盖。专用包只更改工作台名称、存档服务配置和首页服务标识。包内会出现服务地址，请勿把专用包提交到公开仓库。

默认仅允许 `miaoda.feishu.cn` 及其子域名。若妙搭后台提供的是组织专属的 `*.feishuapp.com` 地址，或使用自有服务，请先核对完整域名和账号隔离能力，再用 `--trusted-host` 指定完整主机名，不含协议、路径或通配符。

```bash
python3 scripts/archive-package.py --url "$ARCHIVE_MCP_URL" \
  --trusted-host "$ARCHIVE_MCP_HOST" --output "交付/个人存档-新包.zip"
```

脚本离线校验地址格式和 ZIP 大小，无法判断服务是否已发布或是否真的按账号隔离。上线前用测试账号新增一条测试客户，打开内部试算，填写参考数量。等「已自动保存」出现后，彻底关闭再重新打开工作台，确认恢复同一客户和数量。再换独立测试账号，确认看不到前一个账号的数据。

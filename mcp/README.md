# 商家数据 MCP（可选）

豆包工作安装包可独立使用。此目录给需要查店铺数据、且客户端支持本地 MCP 标准输入输出（stdio）的团队。导入工作台 ZIP 不会启动这个服务，也不会自动获得店铺授权。当前客户端没有 stdio 入口时，可让商家在工作台中使用已导出的报表。

## 先验证公开汇率

1. 使用 Node.js 22.12 或更高版本，在源码根目录运行 `npm ci`。
2. 在支持 stdio 的客户端添加一个本地服务。启动程序为 `node`，唯一参数是 `mcp/server.mjs` 的绝对路径。按客户端格式填入，路径含空格时也只传一个参数。以下是通用配置示意。
3. 重启该服务，确认客户端列出下方三项工具。先问“帮我查美元折合人民币的参考汇率，给出数据日期和来源”。此步不用店铺授权。

```json
{
  "mcpServers": {
    "merchant-desk": {
      "command": "node",
      "args": ["/path/to/repo/mcp/server.mjs"]
    }
  }
}
```

| 工具 | 可以这样问 | 数据口径 |
|---|---|---|
| `merchant_fx_rate` | 美、英、德、日市场的结算币种折合人民币是多少？ | 每次传一个 `market`，可选 `US`、`GB`、`DE`、`JP`。与工作台共用[汇率查询](../src/rates.js)，由 Frankfurter 提供欧洲央行参考汇率。`date` 是数据日期，`fetchedAt` 是本次查询时间。试算时请另核对实际结算价。 |
| `shopify_orders` | 过去七天有几笔有效订单，多少还没履约？ | `days` 取 1–30，默认 7。按 UTC 滚动时段由新到旧，剔除测试、取消订单。按店铺币种汇总当前订单金额，包含未付款订单。实收及净销售额需另核对。履约按 Shopify 原始状态分别统计。 |
| `shopify_inventory` | 库存不超过五件的款式有多少，先补哪些？ | `threshold` 取 0–1,000,000 的整数，默认 5。按 ID 递增读取 ACTIVE 商品款式，汇总可售库存，排除未跟踪和缺失值。列出库存最低的前 20 个触发告警的款式 ID 与数量。补货还需核对销量和到货时间。 |

## 连接自己的 Shopify 店铺

由店铺管理员为自己的授权应用配置 [Shopify Admin API](https://shopify.dev/docs/api/admin-graphql/latest) 访问令牌。在客户端为该 MCP 进程单独注入两个环境变量。`SHOPIFY_SHOP` 是店铺的永久域名，格式为 `店名.myshopify.com`，不带协议、端口和路径。`SHOPIFY_ACCESS_TOKEN` 由本地密钥管理器提供。请勿把令牌放进聊天、工作台、工具参数、项目文件或公开配置。令牌过期后需在客户端更新并重启服务。每个服务实例连接一家店。

只授予所需的[只读权限](https://shopify.dev/docs/api/usage/access-scopes)。[订单](https://shopify.dev/docs/api/admin-graphql/latest/queries/orders)使用 `read_orders`。[商品款式](https://shopify.dev/docs/api/admin-graphql/latest/queries/productVariants)与[库存跟踪标记](https://shopify.dev/docs/api/admin-graphql/latest/objects/InventoryItem)使用 `read_products`。接口固定为 [2026-10](https://shopify.dev/changelog/release-notes/2026-10)。无凭据时只提示如何接入，权限错误、部分失败和网络超时不会生成伪造结果。

每次请求都重新读取，不缓存店铺数据。一次查询至多读取 5 页，每页至多 100 条，20 秒超时。请同时引用 `scanned`、`fetchedAt` 和 `coverage`。当 `truncated` 为真时，结果只覆盖已读取的样本。大店请缩短订单时段或使用后台全量报表。分页期间店铺状态可能变动。

本服务不索取客户姓名、电话、地址或邮箱，不进行写入，也不会将订单编号或上游错误原文发送给模型。调用工具后，汇总金额、数量和低库存款式 ID 将对客户端及其模型可见。请在企业认可的环境中使用，并检查客户端的会话保存策略。

## Amazon 的独立接入选项

如果企业已有支持远程 MCP 与 OAuth 的客户端，可另行评估 [Amazon 官方销售伙伴工具包](https://github.com/amzn/selling-partner-agentic-toolkit)。该工具包使用 Seller Central 授权，提供 `seller-analytics` 和 `stockout-prevention` 等技能。工作台未打包这些第三方工具，只有在当前客户端已安装、授权并实际列出工具时才能读取 Amazon 数据。

## 验证

在源码根目录运行 `node --test mcp/*.test.mjs`，检查握手、发现工具、拒绝无权限读取、模拟订单与库存、错误脱敏和样本截断。运行 `MCP_LIVE=1 node --test mcp/*.test.mjs` 还会实际查询公开汇率。测试不读取开发者店铺授权。首次连接真实店铺后，建议按同一时间范围在 Shopify 后台核对订单样本、履约状态与库存。

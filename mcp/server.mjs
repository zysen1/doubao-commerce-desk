import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { fetchRate } from '../src/rates.js'
import { inventory, orders, ToolError } from './shopify.mjs'

const tools = [
  {
    name: 'merchant_fx_rate',
    description: '按目标市场查询 ECB 最新可用的人民币参考汇率。请标明数据日期，只用于试算。',
    field: 'market',
    schema: { type: 'string', enum: ['US', 'GB', 'DE', 'JP'] },
    async run(market, { signal }) {
      const rate = await fetchRate(market, { signal })
      return { ...rate, basis: '1 单位基础币种折合人民币，仅供试算。请按数据日期标注并核实实际结算价。' }
    },
  },
  {
    name: 'shopify_orders',
    description:
      '已授权 Shopify 店铺近 1–30 天订单金额、单量与履约状态。最多读取最近 500 笔，必须说明时间和覆盖范围。',
    field: 'days',
    schema: { type: 'integer', minimum: 1, maximum: 30, default: 7 },
    run: orders,
  },
  {
    name: 'shopify_inventory',
    description:
      '已授权 Shopify 店铺 ACTIVE 商品款式的低库存检查。含阈值本身，最多读取 500 款，必须说明覆盖范围。',
    field: 'threshold',
    schema: { type: 'integer', minimum: 0, maximum: 1000000, default: 5 },
    run: inventory,
  },
]

const server = new Server({ name: 'merchant-desk', version: '1.0.0' }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: tools.map(({ name, description, field, schema }) => ({
    name,
    description,
    inputSchema: {
      type: 'object',
      properties: { [field]: schema },
      required: schema.default === undefined ? [field] : [],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  })),
}))

function error(text) {
  return { isError: true, content: [{ type: 'text', text }] }
}

server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
  const tool = tools.find((t) => t.name === params.name)
  if (!tool) return error('没有这项工具。请先列出可用工具。')
  const { schema, field } = tool
  const args = params.arguments ?? {}
  const value = Object.hasOwn(args, field) ? args[field] : schema.default
  const isValid = schema.enum
    ? schema.enum.includes(value)
    : Number.isSafeInteger(value) && value >= schema.minimum && value <= schema.maximum
  if (!isValid || Object.keys(args).some((key) => key !== field)) {
    return error(`请只提供有效的 ${field} 参数。请勿提供店铺凭据、链接或自定义查询。`)
  }
  try {
    const data = await tool.run(value, { signal })
    return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
  } catch (err) {
    if (err instanceof ToolError) return error(err.message)
    if (tool.run === orders || tool.run === inventory) {
      return error('本次未能读取 Shopify 数据。请检查网络和授权后重试，或导入店铺报表。')
    }
    return error('未获得日期有效的参考汇率。请稍后重试或使用已核实的结算价。')
  }
})

await server.connect(new StdioServerTransport())

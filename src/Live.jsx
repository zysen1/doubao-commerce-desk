import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  Radio,
  RefreshCw,
  ChevronRight,
  Plug,
  FileSpreadsheet,
  MessageSquareText,
  Globe2,
} from 'lucide-react'
import { fetchRate } from './rates.js'
import { localStamp } from './domain.js'
import './live.css'

// This public lookup only sends the currency pair. Never include project fields.
export function MarketLine({ market, run, feed, loading }) {
  const [attempt, retry] = useState(0)
  const [quote, setQuote] = useState(null)
  useEffect(() => {
    let active = true,
      controller,
      last = 0
    const check = () => {
      if (document.hidden || Date.now() - last < 30 * 60000) return
      if (navigator.onLine === false) {
        setQuote({ error: true, market })
        return
      }
      last = Date.now()
      controller = new AbortController()
      setQuote(null)
      fetchRate(market, { signal: controller.signal }).then(
        (value) => {
          if (active) setQuote(value)
        },
        () => {
          if (active) setQuote({ error: true, market })
        },
      )
    }
    check()
    const timer = setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      active = false
      controller?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [market, attempt])
  const rate = quote?.market === market ? quote : null
  const ready = feed?.market === market && !feed.query && feed.sources.some((i) => i.ok)
  return (
    <div className="mk-live">
      <button onClick={() => run('radar')}>
        <Radio />
        <b>海外热点</b>
        <span>
          {loading
            ? '更新中'
            : ready
              ? feed.items.length + ' 条 · ' + localStamp(feed.fetched_at).slice(-5)
              : '查看近 48 小时'}
        </span>
        <ChevronRight />
      </button>
      {rate?.error ? (
        <button onClick={() => retry((n) => n + 1)}>
          <RefreshCw />
          重试汇率查询
        </button>
      ) : (
        <button
          onClick={() => run('profit')}
          title={
            rate
              ? rate.source + ' · ' + rate.date + ' 发布的日参考价，查询于 ' + localStamp(rate.fetchedAt)
              : '打开利润试算'
          }
        >
          {rate ? (
            <>
              <b>
                1 {rate.base} ≈ ¥{rate.rate}
              </b>
              <span>{rate.date.slice(5)} 日参考价</span>
            </>
          ) : (
            '查询日参考汇率…'
          )}
          <ChevronRight />
        </button>
      )}
      <button onClick={() => run('connections')}>
        <Plug />
        数据与插件
        <ChevronRight />
      </button>
    </div>
  )
}
export const jobs = [
  [
    '查亚马逊选品',
    '卖家精灵',
    '核对一个 ASIN 的关键词、同类价格和评论缺口。',
    '仅查所选站点。可用已授权的卖家精灵，缺 ASIN 时先按品名给出可核对的候选链接。区分平台公开信息和工具估算，保留地区、日期、币种、来源。没有权限则改查公开商品页。',
    Globe2,
  ],
  [
    '查 TikTok 近期热门视频',
    'FastMoss',
    '找一条适合本品的开头，带上原视频。',
    '优先用已授权的 FastMoss 读取近七天同类视频，缺权限用可见的 TikTok 创意中心和公开网页。附原帖、站点、日期、原始指标和可复用的开头。只有标题时不得假设看过视频。',
    Radio,
  ],
  [
    '找匹配的海外达人',
    '达人精灵 TikTok 数据服务',
    '核对内容风格、受众地区和近期作品。',
    '在已授权的达人精灵 TikTok 数据服务中找三位可核实的候选人，附最近一条相关作品和匹配理由。无权限请仅用可见公开来源，未知的成交额留空。草拟一封基于作品的当地语言邀约，不发送。',
    MessageSquareText,
  ],
  [
    '核对广告花费',
    'TikTok for Business',
    '查上一完整自然周花费及转化，区分归因窗口。',
    '只读当前授权的 TikTok for Business 广告报表，写明账户时区、币种和完整日期。分开花费、曝光、点击、购买和归因销售额。用计算工具核对点击率、每单成本、ROAS，分母为零留空。没有授权则提供脱敏导入表头，不更改预算。',
    FileSpreadsheet,
  ],
  [
    '核对 Shopify 订单和库存',
    'Shopify 只读工具',
    '查看近 7 天订单及低库存款式。',
    '只读已连接店铺。若当前可调用 shopify_orders 和 shopify_inventory，分别以 days=7 和 threshold=5 查询。也可用已授权的 Shopify 官方连接。确认店铺范围，注明数据时间、时区、截断、库存跟踪状态和币种。订单金额不等于结算金额，全店合计不得当成本商品。没有连接则明确说明，转到订单与发货导入。不要索取令牌。',
    Plug,
  ],
  [
    '核对亚马逊库存',
    'Amazon Selling Partner Connector',
    '按站点、SKU 核对缺货风险。',
    '在已授权的 Amazon Selling Partner Connector 中先确认店铺、站点、SKU 与可读指标，再按可售、在途和不可售数量给出补货提醒。标注查询时间。没有授权则给出所需库存报表列，不推测数据。不创建补货、不改刊登。',
    Plug,
  ],
]
export function Connections({ ask, run, open }) {
  return (
    <section className="mx-links">
      <div className="mx-intro">
        <h2>想查哪份数据？</h2>
        <p>
          选一项，核对后发给豆包。会话按你已有的插件和权限查询。只有返回了来源、时间和结果，才能确认查到了数据。
        </p>
        <div className="row wrap">
          <button className="btn" onClick={() => run('radar')}>
            查公开热点
          </button>
          <button className="btn" onClick={() => run('profit')}>
            查参考汇率
          </button>
          <button className="btn" onClick={() => run('reviews')}>
            分析买家评论
          </button>
        </div>
      </div>
      <div className="mx-jobs">
        {jobs.map(([title, via, lead, body, Icon]) => (
          <button key={title} onClick={() => ask(title, body)}>
            <span>
              <Icon />
              {via}
            </span>
            <strong>
              {title}
              <ArrowRight />
            </strong>
            <small>{lead}</small>
          </button>
        ))}
      </div>
      <div className="mx-intro">
        <h3>用豆包已有的技能</h3>
        <p>
          工作台自带 8 项技能。还可以在豆包侧栏「插件 ·
          技能」打开「技能」，搜索下列名称。已启用时，相关任务会提示豆包优先使用，缺少技能仍可继续。
        </p>
        <details>
          <summary>按任务查技能名称</summary>
          <p>找市场与客户　电商选品、营销热点策略师、商机赢单策略</p>
          <p>上架与推广　跨境商品信息优化、跨境广告&amp;内容运营增长</p>
          <p>做图和视频　电商商品素材、电商视觉文案策划、产品海报设计师、短视频脚本与分镜、营销素材审核</p>
          <p>跟订单　电商客服方案、物流表格分析、跨境合规税务与履约</p>
        </details>
      </div>
      <div className="mx-intro">
        <h3>在豆包里连接现成工具</h3>
        <p>
          在「插件·技能」搜索对应名称，按服务商说明授权。接入亚马逊选品时请选橙色 S
          图标的「卖家精灵」。在新会话里查一次你熟悉的 ASIN，核对站点和标题。密钥只填进官方授权窗口。
        </p>
        <button
          className="textBtn"
          onClick={() =>
            open('https://www.sellersprite.com/v3/knowledge/feature/mcp-installation-tutorial-for-doubao')
          }
        >
          卖家精灵连接教程 <ArrowRight />
        </button>
      </div>
      <div className="mx-intro">
        <h3>用手头的表格继续</h3>
        <p>
          表格与手填记录保留在当前项目。店铺和广告后台不会自动同步到表格。请先去除买家电话、地址等隐私信息。
        </p>
        <div className="row wrap">
          {[
            ['fulfillment', '订单与发货'],
            ['import', '客户名单'],
            ['measure', '投放与成交'],
          ].map(([k, t]) => (
            <button className="btn" key={k} onClick={() => run(k)}>
              {t}
              <ChevronRight />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

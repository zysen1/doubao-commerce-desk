import React from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  MessagesSquare,
  ShoppingBag,
  UsersRound,
  Store,
  Video,
  Globe2,
  BriefcaseBusiness,
  CircleHelp,
} from 'lucide-react'
import data from '../data/channels.json'
import { markets } from './domain.js'
import './channels.css'

const social = Object.fromEntries(data.channels.map((row) => [row.id, row]))
const marketsAmazon = {
  US: 'https://sell.amazon.com/sell/registration-guide',
  GB: 'https://sell.amazon.co.uk/sell-online',
  DE: 'https://sell.amazon.de/online-verkaufen',
  JP: 'https://sell.amazon.co.jp/sell',
}
const region = { US: 'United States', GB: 'United Kingdom', DE: 'Deutschland', JP: '日本' }
const labels = {
  leads: '客户与询盘',
  profit: '核算利润',
  calendar: '安排内容',
  social: '社媒运营',
  store: '准备上架',
  tiktokShop: '小店运营',
  research: '查找同行',
}
const sections = [
  ['找企业买家', ['maps', 'alibaba', 'linkedin', 'whatsapp']],
  ['开店接订单', ['amazon', 'shopify', 'tiktokShop']],
  ['用内容获客', ['tiktok', 'facebook', 'reddit', 'x']],
]

function platforms(product, market) {
  const country = markets[market]
  const term = (product.enName || product.name).slice(0, 100)
  const companyQuery = encodeURIComponent(
    [term, market === 'DE' ? 'Großhandel' : market === 'JP' ? '卸売' : 'distributor', region[market]].join(
      ' ',
    ),
  )
  const media = (id, Icon, why, first, check, next = 'social') => ({
    name: social[id].name,
    Icon,
    why,
    first,
    check,
    go: next,
    url: social[id].signup,
    docs: social[id].docs,
    link: '官方入口',
    rule: '权限说明',
  })
  return {
    maps: {
      name: 'Google 地图',
      Icon: MapPin,
      why: '先找在当地销售同类商品的经销商。有了目标公司，再核实谁负责采购。',
      first: '打开地图，在品类词后加一个目标城市，从结果中选一家有官网的企业。',
      url: 'https://www.google.com/maps/search/?api=1&query=' + companyQuery,
      link: '搜' + country + '经销商',
      docs: 'https://www.google.com/help/terms_maps/',
      rule: '地图使用规则',
      go: 'leads',
      check: [
        '从企业官网核对在售品类和服务地区',
        '记下匹配理由和官网，排除纯零售门店',
        '确认采购入口和跟进人，不批量提取号码',
      ],
    },
    alibaba: {
      name: 'Alibaba.com 国际站',
      Icon: Store,
      why: '买家会发布带数量和规格的求购单。先对照工厂能接的订单，再评估入驻费用。',
      first: '进采购需求市场搜品类，筛选' + country + '，找一条数量、规格和交期都能承接的询价。',
      url: 'https://supplier.alibaba.com/',
      link: '查看入驻',
      docs: 'https://sourcing.alibaba.com/rfq_search_list.htm?SearchText=' + encodeURIComponent(term),
      rule: '查采购需求',
      go: 'leads',
      check: [
        '核实公司资质、主营类目和品牌授权',
        '确认会员费用、报价资格及剩余次数',
        '备好起订量、阶梯单价和交期，分配接询盘的人',
      ],
    },
    linkedin: {
      name: 'LinkedIn 领英',
      Icon: BriefcaseBusiness,
      why: '已知道目标企业名称时，可以查采购、品类经理和供应链团队，确认合适的沟通入口。',
      first: '用一家公司的正式名称搜索，核对官网、任职公司和负责地区。',
      url: 'https://www.linkedin.com/',
      link: '打开 LinkedIn',
      docs: 'https://www.linkedin.com/help/linkedin/answer/a543852/create-a-linkedin-page?lang=zh-CN',
      rule: '公司主页指南',
      go: 'leads',
      check: [
        '由有权代表公司的人管理主页',
        '核对公司官网、产品资料和供货范围',
        '按具体需求准备简短介绍，避免批量私信',
      ],
    },
    whatsapp: {
      name: 'WhatsApp Business',
      Icon: MessagesSquare,
      why: '对已同意通过 WhatsApp 联系的客户，适合追问规格、确认样品和约好下一次回复。',
      first: '先确认客户主动提供了号码或用户名，并允许你继续联系。公开电话不能证明授权。',
      url: 'https://business.whatsapp.com/products/business-app',
      link: '查看企业版',
      docs: 'https://business.whatsapp.com/policy',
      rule: '联系政策',
      go: 'leads',
      check: [
        '确认业务号码归公司管理，填好企业资料',
        '记录客户同意的渠道和范围',
        '分配负责人，收到停联要求立即停止',
      ],
    },
    amazon: {
      name: 'Amazon 亚马逊',
      Icon: ShoppingBag,
      why: '标准款可以先看站内搜索结果、同类售价和买家评价，判断运费与售后成本能否覆盖。',
      first: '在全球开店核对' + country + '站注册要求，再找 3 个同类商品比较含运费售价。',
      url: social.amazon.signup,
      link: '全球开店',
      docs: marketsAmazon[market],
      rule: country + '站指南',
      go: 'store',
      check: [
        '核对主体、身份、收款和税务资料是否一致',
        '查类目限制、商品编码、品牌与合规要求',
        '确认库存、配送、退货方案和扣费后的利润',
      ],
    },
    shopify: {
      name: 'Shopify 独立站',
      Icon: Globe2,
      why: '适合把已有访客带到自己的品牌网站。开站后仍需自己带来流量并处理售后。',
      first: '先确认公司注册地可用的收款服务和结算账户，再搭建一页商品详情。',
      url: social.shopify.signup,
      link: 'Shopify 官网',
      docs: 'https://help.shopify.com/zh-CN/manual/intro-to-shopify/initial-setup/sell-in-china/set_up_payments',
      rule: '中国商家收款',
      go: 'store',
      check: [
        '确认域名、店主权限、账单和收款归公司',
        '配置' + country + '市场的币种、运费、税费和退换政策',
        '用测试订单走完支付、发货通知和退款',
      ],
    },
    tiktokShop: {
      name: 'TikTok Shop 小店',
      Icon: ShoppingBag,
      why: '能持续拍摄实物演示时，可以评估让用户看完视频直接进店购买的路径。',
      first: '先查' + country + '站是否接受当前企业主体、类目及发货方式，再评估上架成本。',
      url: 'https://seller.tiktokglobalshop.com/account/register',
      link: '跨境入驻',
      docs: 'https://seller.tiktokglobalshop.com/university/course?content_id=2378877561898754&from=course&identity=1&learning_id=852963913139985&role=1',
      rule: '入驻指南',
      go: 'tiktokShop',
      check: [
        '核对商家类型、营业资料及类目资质',
        '确认保证金、费用、仓配和退货地址要求',
        '准备可授权的演示视频，核对小店与内容账号关联',
      ],
    },
    tiktok: media(
      'tiktok',
      Video,
      '已经有商品页，能拍实物使用过程时，可先用短视频测试买家最关心的卖点。',
      '挑一个具体使用问题，拍两版开场，结尾保留相同的行动引导。',
      [
        '核对企业资产与账号管理人',
        '确认画面、音乐和商业内容披露要求',
        '检查主页与商品链接权限，记录到站表现',
      ],
      'calendar',
    ),
    facebook: media(
      'facebook',
      UsersRound,
      '适合用图文展示商品和交付体验，并通过企业公共主页承接咨询。',
      '先确认企业是否已经有主页，接手旧主页时请管理员按职责授权。',
      ['确认主页归属与权限', '准备实拍图片和常见问题回复', '核实购买入口，安排回复负责人'],
    ),
    reddit: media(
      'reddit',
      MessagesSquare,
      '适合观察买家的真实问题，用于完善商品页和选题。',
      '搜索品类，选一个相关社区，先读版规和近期讨论。',
      ['使用企业可管理的账号', '查推广限制和利益关系披露要求', '整理 3 条高频问题，避免重复发链接'],
      'research',
    ),
    x: media(
      'x',
      MessagesSquare,
      '适合关注行业动态、产品反馈和公开讨论，检验买家怎么描述需求。',
      '用当地品类词找近期讨论，先核对发言人需求。',
      ['核实企业账号与找回方式', '通过官方委派权限交接团队', '准备有依据的回答，避免重复推销'],
    ),
  }
}
const buyerOptions = [
  ['trade', '经销商或品牌商'],
  ['retail', '个人消费者'],
]
const tradeOptions = [
  ['region', '只知道目标地区'],
  ['quote', '能按采购单报价'],
  ['company', '有目标公司名'],
  ['permission', '客户同意 WhatsApp 联系'],
]
const retailOptions = [
  ['new', '还没开店'],
  ['audience', '有客源，想自建站'],
  ['shop', '已有店铺或网站'],
]
const videoOptions = [
  ['no', '暂时只能做图文'],
  ['yes', '能持续拍演示视频'],
]

export function recommendChannel(buyer, start, video) {
  if (buyer === 'trade')
    return { quote: 'alibaba', company: 'linkedin', permission: 'whatsapp' }[start] || 'maps'
  if (start === 'audience') return 'shopify'
  if (start === 'shop') return video === 'yes' ? 'tiktok' : 'facebook'
  return video === 'yes' ? 'tiktokShop' : 'amazon'
}
function Choice({ question, options, selected, onSelect }) {
  return (
    <fieldset className="cg-question">
      <legend>{question}</legend>
      <div>
        {options.map(([id, label]) => (
          <button key={id} aria-pressed={id === selected} onClick={() => onSelect(id)}>
            {selected === id && <Check />}
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export default function Channels({ product, market, state = {}, update, mode = 'factory', open, go }) {
  const detail = React.useRef(null)
  const options = platforms(product, market)
  const buyer = state.buyer || (mode === 'factory' ? 'trade' : 'retail')
  const trade = buyer === 'trade'
  const start = state[buyer] || (trade ? 'region' : 'new')
  const video = state.video || 'no'
  const recommended = recommendChannel(buyer, start, video)
  const id = Object.hasOwn(options, state.view) ? state.view : recommended
  const selected = id === recommended
  const item = options[id]
  const checked = Array.isArray(state.checks?.[id]) ? state.checks[id] : []
  const count = item.check.filter((_, i) => checked.includes(i)).length
  const answer = (fields) => update({ ...state, ...fields, view: '' })
  function inspect(view) {
    update({ ...state, view })
    if (detail.current?.getBoundingClientRect().top < 0) detail.current.scrollIntoView({ block: 'start' })
  }
  function toggle(i) {
    const next = checked.includes(i) ? checked.filter((n) => n !== i) : [...checked, i]
    update({ ...state, checks: { ...state.checks, [id]: next } })
  }
  return (
    <div className="cg-root">
      <div className="cg-layout">
        <section className="cg-card">
          <div className="cg-head">
            <CircleHelp />
            <h2>先看你手上的条件</h2>
          </div>
          <Choice
            question="主要卖给谁？"
            options={buyerOptions}
            selected={buyer}
            onSelect={(buyer) => answer({ buyer })}
          />
          <Choice
            question={trade ? '哪一种最接近你的情况？' : '现在在哪里接单？'}
            options={trade ? tradeOptions : retailOptions}
            selected={start}
            onSelect={(val) => answer({ [buyer]: val })}
          />
          {!trade && start !== 'audience' && (
            <Choice
              question="能经常拍商品视频吗？"
              options={videoOptions}
              selected={video}
              onSelect={(video) => answer({ video })}
            />
          )}
          <div className="cg-recommend">
            <small>{markets[market]}市场 · 建议先试</small>
            <button onClick={() => inspect('')}>
              {options[recommended].name}
              <ArrowRight />
            </button>
          </div>
        </section>
        <section ref={detail} className="cg-card cg-result" aria-live="polite">
          <div className="cg-high">
            <div className="cg-head">
              <span className="cg-mark">
                <item.Icon />
              </span>
              <div>
                <small>
                  {selected ? '首选渠道' : '正在查看'} · {markets[market]}
                </small>
                <h2>{item.name}</h2>
              </div>
            </div>
            <p>{item.why}</p>
          </div>
          <div className="cg-main">
            <h3>第一步</h3>
            <p>{item.first}</p>
            <div className="cg-actions">
              <button className="btn primary" onClick={() => open(item.url)}>
                {item.link}
                <ArrowUpRight />
              </button>
              <button className="btn" onClick={() => open(item.docs)}>
                {item.rule}
                <ArrowUpRight />
              </button>
            </div>
            <div className="cg-taskhead">
              <h3>开通与使用前核对</h3>
              <span>
                {count} / {item.check.length}
              </span>
            </div>
            {item.check.map((text, i) => (
              <label className="cg-task" key={id + i}>
                <input type="checkbox" checked={checked.includes(i)} onChange={() => toggle(i)} />
                <span>{text}</span>
              </label>
            ))}
            <div className="cg-next">
              <small>
                {count === item.check.length ? (
                  <>
                    <CheckCircle2 />
                    已完成自查
                  </>
                ) : (
                  '手动勾选，资格与费用以官方为准'
                )}
              </small>
              <button onClick={() => go(item.go)}>
                {labels[item.go]}
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>
      </div>
      <section className="cg-card cg-other">
        <h3>也可以直接选平台</h3>
        {sections.map(([title, ids]) => (
          <div className="cg-group" key={title}>
            <small>{title}</small>
            <div>
              {ids.map((key) => (
                <button key={key} aria-pressed={id === key} onClick={() => inspect(key)}>
                  {options[key].name}
                  {state.checks?.[key]?.length === 3 && <ClipboardCheck />}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}

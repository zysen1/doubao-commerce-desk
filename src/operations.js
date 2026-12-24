export const extras = {
  reviews: ['分析买家评论', '提炼买家疑问，改商品页或短视频', '评论 差评 卖点 客诉 反馈 VOC review 痛点'],
  connections: [
    '数据与插件',
    '查店铺、广告和短视频数据',
    'MCP Skill 技能 豆包 连接 接入 授权 数据 实时 汇率 Shopify 库存',
  ],
  route: ['从这里开始', '按你的产品排出第一步', '新手 开始 卖货 计划 入门 0基础'],
  handover: ['接手代运营', '索取资料，核验资产和待办', '交接 代运营 老客户 权限 账号 交割'],
  channels: [
    '选平台与开通',
    '按条件选销售渠道，查入驻入口',
    '怎么开店 TikTok Shop Amazon 亚马逊 Shopify Alibaba 国际站 WhatsApp LinkedIn 准入 独立站 注册 渠道',
  ],
  research: [
    '选品与竞品对比',
    '查需求，记价格、差评和供货条件',
    '竞品 爆品 比价 1688 供应商 找货源 关键词 趋势 市场调研 评论 选什么',
  ],
  profit: [
    '算利润与报价',
    '算出保本价和可以给客户的报价',
    '毛利 利润 运费 成本 广告费 底价 佣金 报价 外贸 运费 怎么定价',
  ],
  leads: [
    '客户与询盘',
    '管理客户，记录下一次跟进',
    '潜客 客户 线索 CRM 询盘 回复 报价 经销商 联系人 名单 采购商',
  ],
  find: [
    '找潜在买家',
    '搜采购商与经销商，查公司背景',
    '找客户 地图 Google Maps WhatsApp B2B 批发商 LinkedIn',
  ],
  inquiry: ['回一条询盘', '记录来信，补问规格和交期', '回复 询价 邮件 来信 报价'],
  import: ['导入客户名单', '接手已有表格，安排跟进', 'CRM 导入 潜客 线索 旧客户'],
  calendar: [
    '七天发什么',
    '每天一篇可编辑的脚本或帖子',
    '社媒 运营 推流 发帖 排期 TikTok X 推文 Instagram Reels Reddit YouTube Shorts Pinterest LinkedIn Facebook 视频 帖子 文案 短视频',
  ],
  ideas: ['挑一个视频开头', '看样片，选飞车或蹦极转场', '视觉热点 拍什么 飞车 蹦极 样片 视觉灵感'],
  visual: [
    '制作商品图',
    '主图、细节、场景或社媒封面',
    'AI 画图 生图 白底图 详情页 服装 模特 海报 图片 素材 设计',
  ],
  fulfillment: [
    '订单与发货',
    '管理订单、库存、发货和售后',
    '接单 发货 查件 订单 物流 运单 退货 售后 拒付 备货 缺货 库存 履约',
  ],
  diagnose: [
    '哪里出了问题',
    '按症状排查流量、询盘和成交',
    '没流量 没人看 没转化 没订单 有人看没人买 怎么办 没播放 出单 不出单 没询盘 推流 引流',
  ],
}
export const groups = {
  buyers: ['找海外客户', '搜买家、写开发信、跟进询盘', ['find', 'leads', 'wholesale', 'import', 'discover']],
  quotes: ['回询盘与报价', '回复买家、核成本、出报价', ['inquiry', 'profit', 'reply', 'leads', 'email']],
  content: [
    '做视频和发帖',
    '找热点、写脚本、排好一周内容',
    ['calendar', 'radar', 'ideas', 'creative', 'reviews', 'ugc', 'creator', 'social'],
  ],
  launch: [
    '选市场与产品',
    '挑平台、查同行、准备商品图',
    ['channels', 'research', 'reviews', 'library', 'visual', 'studio', 'week'],
  ],
  fulfill: [
    '开店与发货',
    '准备上架、管库存、处理售后',
    ['store', 'tiktokShop', 'seo', 'fulfillment', 'connections', 'support', 'reply', 'email', 'audit'],
  ],
  grow: [
    '投广告看效果',
    '算预算、引流、找出不成交的原因',
    ['diagnose', 'budget', 'ads', 'paid', 'measure', 'geo', 'discover'],
  ],
  shopLaunch: [
    '选品与定价',
    '看同行、找货源、算单件利润',
    ['research', 'profit', 'reviews', 'channels', 'discover', 'week'],
  ],
  shopStore: [
    '开店与上架',
    '做商品图、写标题、上架前检查',
    ['store', 'tiktokShop', 'visual', 'library', 'studio', 'seo', 'audit'],
  ],
  shopPeople: [
    '找达人和客户',
    '邀约达人、拓展批发渠道',
    ['discover', 'creator', 'find', 'leads', 'wholesale', 'social'],
  ],
  shopOps: [
    '订单与售后',
    '发货、回复售后、邀请顾客复购',
    ['fulfillment', 'connections', 'reply', 'support', 'email', 'inquiry', 'import'],
  ],
}
export const groupKeys = {
  factory: ['buyers', 'quotes', 'content', 'launch', 'fulfill', 'grow'],
  shop: ['shopLaunch', 'shopStore', 'content', 'shopPeople', 'grow', 'shopOps'],
}
export const localDay = (at = new Date()) =>
  [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join(
    '-',
  )
export function dueNow(items = [], today = localDay()) {
  return (Array.isArray(items) ? items : [])
    .filter((r) => r && r.next && r.next <= today && !['已关闭', '不再联系', '已成交'].includes(r.stage))
    .sort((a, b) => String(a.next).localeCompare(String(b.next)))
}
export const handoffSteps = [
  [
    '客户与未回询盘',
    '请交付未回询盘、最近报价、寄样进度、跟进人和下次联系日期。',
    '用公司邮箱收一封测试询盘。对照最近的未回消息，逐条分配负责人。',
    'import',
  ],
  [
    '在途订单与售后',
    '请按店铺列出待发货、物流异常、退换争议、实际库存、处理时限。',
    '选一张在途订单，对照买家承诺、发货记录和承运商状态。',
    'fulfillment',
  ],
  [
    '店铺、域名与收款',
    '请列出店铺所有者、域名续费日、公司管理员、收款主体和账单去向。',
    '用公司账号确认能进后台并查看所有权及账单。通过官方成员权限交接，避免直接传密码。',
    'channels',
  ],
  [
    '广告费与追踪',
    '请列出在投计划、日预算、付款主体、追踪事件和近 30 天分渠道花费与订单。',
    '对照一笔真实订单与归因窗口，查明仍在扣费的计划。',
    'measure',
  ],
  [
    '社媒与素材授权',
    '请列出各主页归属、企业成员角色、素材源文件、达人协议和音乐授权期限。',
    '确认公司成员能打开对应资产，核对一条已投内容的素材许可。',
    'social',
  ],
  [
    '账号与服务续期',
    '请交付应用清单、数据导出、自动续费日、服务到期日和异常处理人。',
    '公司先验证可独立运营、恢复和导出，再按合同处理旧授权。记录双方确认日期。',
    'audit',
  ],
]
export const handoffRow = (i, s) => {
  let r = s[i] || {}
  return { ...r, ok: Boolean(r.done && r.person?.trim() && r.note?.trim()) }
}
export function handoffText(s, request) {
  let rows = handoffSteps.map(([t, q], i) => {
    let r = handoffRow(i, s)
    return !request
      ? i +
          1 +
          '. ' +
          t +
          ' · ' +
          (r.ok ? '已核实' : '待核实') +
          '\n' +
          (r.person || '未指定') +
          '　' +
          (r.date || '日期待定') +
          '　' +
          (r.note || '暂无核验记录')
      : r.ok
        ? ''
        : q
  })
  return request
    ? '您好，我们正在安排运营交接。请通过双方约定的企业渠道提供以下资料，并告知交接负责人和预计完成时间。\n\n' +
        rows.filter(Boolean).join('\n') +
        '\n\n请勿传递密码、验证码或密钥。涉及账号的部分请通过官方授权方式完成，谢谢。'
    : '运营交接核对记录 · ' + localDay() + '\n\n' + rows.join('\n\n')
}
export const routes = {
  factory: [
    ['channels', '确认谁会批量采购', '先选一种买家，确定在哪里找人。'],
    ['find', '找到一家合适的公司', '从官网核对产品线和采购入口，再存入客户表。'],
    ['profit', '算出能接单的价格', '按一次发货的实际数量核算，别把年采购量当成单批量。'],
    ['calendar', '发一条让买家能询价的内容', '拍真实工艺或实物，告诉对方询价需要哪些信息。'],
    ['leads', '安排下一次跟进', '记录对方的原话、负责人和下次联系日期。'],
  ],
  shop: [
    ['research', '看同行怎么卖', '比较三个直接竞品的到手价和买家抱怨。'],
    ['profit', '算清卖一件能赚多少', '填入货款、物流和平台费，确定广告费的上限。'],
    ['store', '做出第一版商品页', '核对当地品名、真实卖点、配送和退换承诺。'],
    ['calendar', '准备第一周的引流内容', '同一款商品，换七个角度。先试发一条。'],
    ['diagnose', '看顾客停在哪一步', '先对照曝光、到站、加购和订单，再决定改哪一步。'],
  ],
}
export const statuses = ['待发货', '已发货', '已签收', '售后中', '已关闭', '已取消']
export function orderStats(rows, stock, today = localDay()) {
  const pending = rows.filter((r) => r.status === '待发货')
  const reserved = pending.reduce((a, b) => a + Number(b.qty), 0)
  return {
    reserved,
    free: stock === '' || stock == null ? null : Number(stock) - reserved,
    due: pending.filter((r) => r.date && r.date <= today),
    service: rows.filter((r) => r.status === '售后中').length,
  }
}
export function encodeCSV(rows) {
  return (
    '\ufeff' +
    rows
      .map((r) =>
        r
          .map((x) => {
            let t = String(x ?? '')
            if (/^\s*[=+\-@\t\r]/.test(t)) t = "'" + t
            return '"' + t.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export const missingRank = (v) => (v === '' || v == null || !Number.isFinite(+v) || +v < 0 ? null : +v)
export function landed(row) {
  const p = missingRank(row.price),
    f = missingRank(row.shipping)
  return p !== null && f !== null ? Number((p + f).toFixed(2)) : null
}
export function compareRows(rows) {
  let prices = rows
      .map(landed)
      .filter((x) => x !== null)
      .sort((a, b) => a - b),
    i = Math.floor(prices.length / 2)
  return {
    count: prices.length,
    mid: prices.length ? (prices[i] + prices[prices.length - 1 - i]) / 2 : null,
    min: prices[0] ?? null,
    max: prices.at(-1) ?? null,
  }
}

const cases = [
  [
    /折叠纸盒|folding cartons?|Faltschachtel|紙製折り箱/i,
    '代包装商、有包装采购入口的品牌商',
    '纸盒内尺寸、纸板、装盒方式和每款数量',
    '用未印刷白样做一次试装，近拍插舌和盒盖是否贴合',
    'folding cartons',
    'Faltschachteln',
    '紙製折り箱',
  ],
  [
    /礼品盒|包装|纸盒|纸箱|彩盒|纸袋|gift box|packaging|carton/i,
    '礼品品牌、包装经销商',
    '内尺寸、材质、印刷和单批数量',
    '展示开合与内衬，放入实物对照尺寸',
    'packaging boxes',
    'Geschenkverpackung',
    'ギフトボックス',
  ],
  [
    /水杯|水壶|保温|水瓶|bottle|tumbler/i,
    '户外用品经销商、企业礼品采购',
    '容量、杯口、装箱数和定制图样',
    '对比手握、放进包侧袋和旋盖的过程',
    'water bottles',
    'Trinkflaschen',
    '水筒',
  ],
  [
    /布料|衣|袜|鞋|包袋|手提袋|纺织|帆布袋|服装|shirt|textile|bag/i,
    '当地服饰品牌、团体定制商',
    '尺码分布、面料、颜色和首单数量',
    '用尺子展示尺寸，近拍走线和面料纹理',
    'apparel',
    'Bekleidung',
    '衣料品',
  ],
  [
    /灯|照明|灯带|lighting|lamp/i,
    '照明经销商、工程承包商',
    '使用环境、输入电压、安装尺寸和适用标准',
    '固定镜头和曝光，对比开关灯前后的实景',
    'lighting',
    'Leuchten',
    '照明',
  ],
  [
    /电子|耳机|音箱|电源|充电|手机|phone|charger|electronics/i,
    '电子配件连锁、专业分销商',
    '接口、适配型号、供电和目的地要求',
    '同一镜头演示接口连接与适配范围',
    'electronic accessories',
    'Elektronik Zubehör',
    '電子アクセサリー',
  ],
  [
    /五金|轴承|工具|设备|机械|零件|模具|阀|机床|电机|cnc|machine|hardware/i,
    '本地工业品分销商、设备集成商',
    '图纸版本、公差、材料与年用量',
    '展示加工工序和量具读数，遮住客户图纸',
    'industrial parts',
    'Industriebedarf',
    '産業部品',
  ],
  [
    /家具|椅|桌|沙发|柜|收纳|furniture|desk|storage/i,
    '家居零售商、空间设计采购',
    '组装尺寸、包装体积、材质和目的港',
    '从平包装拍到安装完毕，实测占地',
    'home furnishings',
    'Einrichtung',
    '家具',
  ],
  [
    /宠物|猫|狗|pet |dog |cat /i,
    '宠物用品专卖店、用品分销商',
    '适用体型、材质、清洗方法和包装',
    '标出尺寸与材质，展示清洁或收纳步骤',
    'pet supplies',
    'Tierbedarf',
    'ペット用品',
  ],
  [
    /护肤|美妆|化妆|精华|面膜|cosmetic|skincare/i,
    '美容用品经销商、当地品牌采购',
    '成分表、批次、包装和目标市场标签',
    '展示包装与质地，避免未经证实的功效承诺',
    'skincare',
    'Hautpflege',
    'スキンケア',
  ],
]
export function focusFor(p, market) {
  const row = cases.find(([re]) => re.test([p.name, p.enName].join(' ')))
  const buyer = row?.[1] || p.audience || '当地同品类经销商、专业零售商'
  const checks = row?.[2] || '规格、单批数量、交期和目的地'
  const shot = row?.[3] || '用真实场景拍清产品的使用过程和关键细节'
  const keyword = p.enName || row?.[market === 'JP' ? 6 : market === 'DE' ? 5 : 4] || p.name
  return { buyer, checks, shot, keyword }
}

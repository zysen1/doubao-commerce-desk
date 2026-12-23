// Route by the requested output. The embedded App has no model picker or
// permission inventory. The host resolves actual tools when the merchant sends.
export function assistFor(title, page) {
  const task = String(title)
  const guard =
    '先看本次会话实际提供的技能及已授权插件。只使用与本任务相关的工具。工具失败时说明缺口，不模拟返回值。'
  let result
  if (/截图复盘|广告花费/.test(task))
    result = [
      '广告核算',
      '先核对截图或表头、时区、币种、归因窗口和数据时间。图片数字逐栏转录，辨认不了的留空。用计算工具复算，列明公式和缺失分母，交付可在表格核对的明细。禁止更改预算。',
    ]
  else if (/短片|视频脚本|写短视频|拆解广告|分镜|短视频开头/.test(task))
    result = [
      '视频理解与分镜',
      '先区分已有商品参考图、授权视频和标题线索。视频理解可用且有原片时，按开头、切点、露出、结尾标出真实时间码。只见标题不得声称看过。需要生成时按已授权的生视频或剪辑能力复用同一产品参考，锁定轮廓、标志和颜色。成片须核验时长、字幕及可用文件，无视频工具时交付可拍摄分镜和字幕。',
    ]
  else if (/制作商品|白底图|场景图/.test(task))
    result = [
      '商品图编辑',
      '用会话可用的图片编辑能力处理所附原图，保持商品区域一致。只在工具支持时请求透明通道，导出前检查边缘、文字和比例。无附图时不要把猜测当作实物。',
    ]
  else if (/图片和链接|图.*建档/.test(task))
    result = [
      '看图与核对商品页',
      '实物可见属性、网页参数与用户声明分开记录。对照包装文字与页面规格，冲突项留空待确认。链接不可读时不要用其他商品代填。',
    ]
  else if (/评论|差评/.test(task) || page === 'reviews')
    result = [
      '评论证据与改稿',
      '只分析已勾选原文，保留样本编号。将同类反馈、个例、假设分开，不由样本外推市场占比。用与原话对应的卖点写稿，竞品的问题不能证明本品有优势。',
    ]
  else if (
    /热点|选题|热门视频|核查|背景调查|竞争对手|买家调研|找买家|采购商|选品|达人|核实|话题/.test(task) ||
    ['research', 'radar', 'find', 'discover'].includes(page)
  )
    result = [
      '联网核查',
      '按目标市场语言在可用的联网搜索和对应电商插件中查证。附可打开的原页、内容日期与本次查询时间。区分平台实数、第三方估算和标题线索，登录受限的平台单列。',
    ]
  else if (/订单和库存|亚马逊库存/.test(task))
    result = [
      '店铺只读查询',
      '先核对已授权店铺及数据范围。仅读取汇总，不输出客户身份、地址和联系方式。无平台回执不得填写订单数或库存。',
    ]
  else if (/复盘|表格|报价|成本|计算/.test(task))
    result = [
      '表格核算',
      '优先用表格或计算工具处理数据，保留原始单位、币种、公式、舍入方式和来源日期。缺值不按零计，不把内部成本写入对客版本。',
    ]
  else result = ['豆包工作', '按本次要求交付可直接编辑的结果。']
  return { label: result[0], instruction: guard + result[1] }
}

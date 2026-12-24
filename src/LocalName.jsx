import React, { useState } from 'react'
import { localName } from './local-name.js'
export default function LocalName({ product, market, updateProduct, toast }) {
  const suggestion = localName(product.name, market)
  const [input, setInput] = useState(null)
  if (!updateProduct || product.id === 'vela' || product.enName?.trim()) return null
  const lang = market === 'JP' ? '日文' : market === 'DE' ? '德文' : '英文'
  const value = input ?? suggestion
  const ok =
    value.trim() &&
    !/https?:|@|[<>]/i.test(value) &&
    (market === 'JP' || !/[\p{Script=Han}ぁ-ヿ]/u.test(value))
  return (
    <div className="od-local">
      <strong>
        {lang}品名{suggestion ? '建议' : ''}
      </strong>
      <input
        aria-label={lang + '品名'}
        placeholder={'填一次，报价和新文案都能用'}
        value={value}
        maxLength={120}
        onChange={(e) => setInput(e.target.value)}
      />
      <button
        className="btn"
        disabled={!ok}
        onClick={() => {
          updateProduct({ ...product, enName: value.trim() })
          toast('已保存。本市场的新报价和文案将沿用这个名称。')
        }}
      >
        确认并沿用
      </button>
      {value.trim() && !ok && <small>请只填写{lang}品名，去掉链接和联系方式。</small>}
    </div>
  )
}

import { chromium } from '@playwright/test'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
const browser=await chromium.launch({channel:'chrome',headless:true})
const html=await readFile(new URL('../交付/跨境电商运营工作台预览.html',import.meta.url),'utf8')
try {
  for(const kind of ['local','indexed','off']){
    const c=await browser.newContext()
    const p=await c.newPage()
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(9000);p.setDefaultNavigationTimeout(35000)
    await p.addInitScript(k=>{
     if(k!=='indexed')Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('blocked','SecurityError')}})
     if(k==='off')Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}})
    },kind)
    await p.route('**/*',r=>r.request().url()==='https://fixture.test/'?r.fulfill({body:html,contentType:'text/html'}):r.abort())
    await p.goto('https://fixture.test/')
    const click=name=>p.getByRole('button',{name,exact:true}).first().click()
    const visible=s=>p.getByText(s,{exact:false}).first().waitFor()
    await p.getByLabel('产品名或商品链接').fill('复测礼品盒')
    await click('制定计划')
    await click('我的项目')
    if(kind==='off'){await visible('不支持本机自动保存');await c.close();continue}
    await click('开启自动保存')
    await visible('已自动保存')
    await p.reload()
    await click('继续上次保存在本机的项目')
    await click('确认导入')
    await visible('复测礼品盒')
    await click('我的项目')
    await click('清除副本')
    await click('确认清除副本')
    await visible('开启自动保存')
    await p.reload()
    await click('我的项目')
    await visible('开启自动保存')
    assert.equal(await p.getByText('复测礼品盒').count(),0)
    assert.equal(errors.length,0)
    await c.close()
  }
 console.log('PASS · device opt-in / reload / removal / storage denied')
}finally{await browser.close()}

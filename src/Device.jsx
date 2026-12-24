import React,{useEffect,useRef,useState} from 'react'
import {HardDrive,FolderDown,AlertCircle} from 'lucide-react'
import {markets,validateProject} from './domain.js'
import {openStore} from './device-store.js'

// Only surface saved customers, not unsaved inquiry buffers or orphaned records.
export function leadFolders(project) {
  const folders = []
  for (const product of project.products) {
    for (const market of Object.keys(markets)) {
      const rows = project.data['leads-' + product.id + '-' + market]?.items
      if (!Array.isArray(rows) || !rows.length) continue
      const group = { product, market, count: rows.length }
      if (product.id === project.active && market === project.market) folders.unshift(group)
      else folders.push(group)
    }
  }
  return folders
}

// Opt-in snapshot: only resume after an explicit choice in this host, never transmit.
export function useDevice(project,notify,embedded=false){
 const [info,show]=useState({status:embedded?'session':'reading'})
 const ctx=useRef({rev:0,on:false,store:null,saving:false})
 const current=useRef(project)
 current.current=project
 function fail(e){
   const x=ctx.current
   x.on=false;x.saving=false
   show({status:'error',text:e?.code==='QUOTA'?'本机空间不足，原副本未改动。':e?.code==='CONFLICT'?'另一窗口已更新副本，本次暂停自动保存。':'当前窗口无法读写设备副本。'})
   if(e?.code==='QUOTA'||e?.code==='CONFLICT')notify('自动保存暂停，请点「保存项目」导出文件')
 }
 useEffect(()=>{
   // Doubao emulates localStorage in memory. A successful write is lost on reload.
   if(embedded)return
   let done=false
   ;(async()=>{
     const store=await openStore()
     if(done){store?.close();return}
     if(!store){show({status:'unsupported'});return}
     ctx.current.store=store
     const rec=await store.read()
     if(done)return
     ctx.current.rev=rec?.rev||0
     if(rec?.value?.removed===true||!rec){show({status:'idle'});return}
     const value=validateProject(rec.value)
     show({status:'resume',value,at:rec.at})
   })().catch(fail)
   return ()=>{done=true;ctx.current.store?.close()}
 },[])
 async function write(removing=false){
   const x=ctx.current
   if(x.saving||!x.store||(!x.on&&!removing))return
   x.saving=true
   show({status:'saving'})
   try{
    do{
     const value=removing?{removed:true}:current.current
     const r=await x.store.write(value,x.rev);x.rev=r.rev
     if(removing){x.on=false;show({status:'idle'});break}
     if(value===current.current){show({status:'saved',at:r.at});break}
    }while(x.on)
    x.saving=false
   }catch(e){fail(e)}
 }
 useEffect(()=>{
   if(!ctx.current.on)return
   const t=setTimeout(()=>write(),380)
   const flush=()=>{if(document.hidden)write()}
   document.addEventListener('visibilitychange',flush)
   return ()=>{clearTimeout(t);document.removeEventListener('visibilitychange',flush)}
 },[project])
 return {info,enable:()=>{ctx.current.on=true;write()},remove:()=>write(true),resume:()=>{ctx.current.on=true;show({status:'saved',at:info.at})}}
}
export function DeviceRow({device,resume}){
 const {info,enable,remove}=device
 const [confirm,C]=useState('')
 const {status,at,value,text}=info
 const name=value?.products.find(p=>p.id===value.active)?.name
 if(status==='reading')return null
 if(status==='session')return (
   <section className="od-device">
     <FolderDown />
     <div>
       <b>离开豆包工作台前，记得保存项目</b>
       <p>这里不会自动保存。点「导出项目」或页面顶部的「保存项目」，确认 JSON 文件已下载。下次打开「我的项目」→「导入项目」，选择这份文件。</p>
     </div>
   </section>
 )
 const canWrite=['idle','resume'].includes(status)
 const copy={saved:'此窗口的改动会写入这台设备。请定期导出 JSON 备份。',saving:'正在保存到这台设备…',resume:'上次保存了「'+name+'」等 '+value?.products?.length+' 件商品。',idle:'可选。自动保存本项目的商品、图片与客户记录。只在个人设备上开启。',error:text+' 请导出项目文件。',unsupported:'此环境不支持本机自动保存。请导出 JSON 文件，下次导入。'}
 return <section className="od-device">{status==='error'?<AlertCircle/>:<HardDrive/>}<div><b>{status==='saved'?'已自动保存':status==='resume'?'上次的设备副本':'设备自动保存'}</b> {at&&<small>{new Date(at).toLocaleString('zh-CN')}</small>}<p>{confirm==='replace'?'当前项目将覆盖上次的设备副本。请先备份需要保留的资料。':confirm==='remove'?'将清除此工作台的设备副本并停止自动保存。当前打开的项目和已下载文件保留。':copy[status]}</p></div>
 {confirm?<><button className="btn" onClick={()=>C('')}>取消</button><button className="btn" onClick={()=>{confirm==='remove'?remove():enable();C('')}}>{confirm==='replace'?'替换并开启':'确认清除副本'}</button></>:<>
 {status==='resume'&&<button className="btn primary" onClick={resume}>恢复上次项目</button>}
 {canWrite&&<button className="btn" onClick={()=>status==='idle'?enable():C('replace')}>{status==='idle'?'开启自动保存':'改存当前项目'}</button>}
 {['saved','resume'].includes(status)&&<button className="textBtn" onClick={()=>C('remove')}>清除副本</button>}
 </>}</section>
}

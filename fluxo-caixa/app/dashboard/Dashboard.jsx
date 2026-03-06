'use client'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

const fmt = v => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v||0)
const fmtC = v => { const a=Math.abs(v),s=v<0?'-':''; if(a>=1e6) return s+'R$'+(a/1e6).toFixed(1)+'M'; if(a>=1e3) return s+'R$'+(a/1e3).toFixed(1)+'k'; return fmt(v) }
const hoje = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const fmtBR = s => { if(!s) return ''; const [y,m,d]=s.split('-'); const ds=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']; return `${ds[new Date(+y,+m-1,+d).getDay()]} ${d}/${m}/${y}` }
const FORM0 = { data:hoje(), cliente:'', descricao:'', valor:'' }

function projecao(tx, si) {
  const by={}; tx.forEach(t=>{ if(!by[t.data]) by[t.data]=[]; by[t.data].push(t) })
  let s=parseFloat(si)||0
  return Object.keys(by).sort().map(date=>{
    const items=by[date], e=items.filter(t=>t.tipo==='entrada').reduce((a,t)=>a+t.valor,0), sa=items.filter(t=>t.tipo==='saida').reduce((a,t)=>a+t.valor,0), r=e-sa; s+=r
    return {date,items,e,sa,r,s}
  })
}

export default function Dashboard({user}) {
  const router=useRouter(), sb=createClient()
  const [tx,setTx]=useState([]), [si,setSi]=useState(0), [load,setLoad]=useState(true)
  const [aba,setAba]=useState('projecao'), [mes,setMes]=useState(hoje().slice(0,7))
  const [form,setForm]=useState(FORM0), [tipo,setTipo]=useState('entrada')
  const [editId,setEditId]=useState(null), [erro,setErro]=useState(''), [saving,setSaving]=useState(false)
  const [delId,setDelId]=useState(null), [editSi,setEditSi]=useState(false), [siTemp,setSiTemp]=useState('')
  const [abertos,setAbertos]=useState({})

  const fetch = useCallback(async()=>{
    const [r1,r2]=await Promise.all([
      sb.from('transacoes').select('*').eq('user_id',user.id).order('data'),
      sb.from('configuracoes').select('saldo_inicial').eq('user_id',user.id).maybeSingle()
    ])
    setTx(r1.data||[]); setSi(parseFloat(r2.data?.saldo_inicial)||0); setLoad(false)
  },[user.id])

  useEffect(()=>{
    fetch()
    const ch=sb.channel('tx').on('postgres_changes',{event:'*',schema:'public',table:'transacoes',filter:`user_id=eq.${user.id}`},fetch).on('postgres_changes',{event:'*',schema:'public',table:'configuracoes',filter:`user_id=eq.${user.id}`},fetch).subscribe()
    return ()=>sb.removeChannel(ch)
  },[fetch])

  const logout=async()=>{ await sb.auth.signOut(); router.push('/login'); router.refresh() }
  const salvarSi=async()=>{ const v=parseFloat(siTemp.replace(',','.'))||0; await sb.from('configuracoes').upsert({user_id:user.id,saldo_inicial:v},{onConflict:'user_id'}); setSi(v); setEditSi(false) }

  const salvar=async()=>{
    setErro(''); const v=parseFloat(String(form.valor).replace(',','.'))
    if(!form.data) return setErro('Informe a data.')
    if(!form.descricao.trim()) return setErro('Informe a descrição.')
    if(!v||v<=0) return setErro('Informe um valor válido maior que zero.')
    setSaving(true)
    try {
      const p={data:form.data,cliente:form.cliente||'',descricao:form.descricao.trim(),tipo,valor:v,user_id:user.id}
      const {error}=editId ? await sb.from('transacoes').update(p).eq('id',editId).eq('user_id',user.id) : await sb.from('transacoes').insert(p)
      if(error) throw error
      setForm(FORM0); setTipo('entrada'); setEditId(null); setAba('projecao')
    } catch(e){setErro('Erro: '+e.message)} finally{setSaving(false)}
  }

  const excluir=async()=>{ if(!delId) return; await sb.from('transacoes').delete().eq('id',delId).eq('user_id',user.id); setDelId(null) }
  const editar=t=>{ setForm({data:t.data,cliente:t.cliente||'',descricao:t.descricao,valor:String(t.valor)}); setTipo(t.tipo); setEditId(t.id); setErro(''); setAba('novo') }
  const cancelar=()=>{ setEditId(null); setForm(FORM0); setTipo('entrada'); setErro('') }
  const toggle=d=>setAbertos(p=>({...p,[d]:p[d]===false}))
  const aberto=d=>abertos[d]!==false

  const proj=useMemo(()=>projecao(tx,si),[tx,si])
  const projM=useMemo(()=>proj.filter(d=>d.date.startsWith(mes)),[proj,mes])
  const txM=useMemo(()=>tx.filter(t=>t.data.startsWith(mes)),[tx,mes])
  const totE=useMemo(()=>txM.filter(t=>t.tipo==='entrada').reduce((a,t)=>a+t.valor,0),[txM])
  const totS=useMemo(()=>txM.filter(t=>t.tipo==='saida').reduce((a,t)=>a+t.valor,0),[txM])
  const sfm=projM.length>0?projM[projM.length-1].s:si

  if(load) return <div className="loading-screen"><div className="spinner" style={{width:32,height:32}}/><span>Carregando...</span></div>

  return (
    <>
    <style>{`
      .wrap{display:flex;flex-direction:column;min-height:100vh}
      .hdr{position:sticky;top:0;z-index:100;background:rgba(15,17,23,.95);backdrop-filter:blur(10px);border-bottom:1px solid #22263a;padding:0 20px;display:flex;align-items:center;justify-content:space-between;height:60px}
      .hdr h1{font-size:18px;font-weight:700;letter-spacing:-.02em}
      .dtabs{display:none;gap:4px}
      .sbar{background:#161923;border-bottom:1px solid #22263a;padding:10px 20px;display:flex;gap:8px;overflow-x:auto}
      .si{flex:1;min-width:120px;background:#1a1d27;border-radius:10px;padding:10px 14px}
      .sl{font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px}
      .sv{font-family:'DM Mono',monospace;font-weight:700;font-size:15px}
      .mnav{position:fixed;bottom:0;left:0;right:0;z-index:100;background:#161923;border-top:1px solid #22263a;display:flex;padding:8px 8px 12px;padding-bottom:max(12px,env(safe-area-inset-bottom))}
      .mnb{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;border:none;background:none;cursor:pointer;padding:6px 4px;border-radius:8px;font-family:'DM Sans',sans-serif;font-size:10px;font-weight:600;color:#6b7280;transition:all .15s}
      .mnb.on{color:#818cf8}
      .mnb .ic{font-size:20px}
      .mc{flex:1;padding:16px;max-width:900px;margin:0 auto;width:100%;padding-bottom:90px}
      .dc{border-radius:12px;border:1px solid #22263a;overflow:hidden;margin-bottom:10px}
      .dc.hj{border-color:#5b6af0}
      .dh{padding:12px 16px;background:#1a1d27;display:flex;align-items:center;justify-content:space-between;cursor:pointer;gap:8px}
      .dh:hover{background:#1e2132}
      .db{background:#13161f;padding:6px 12px 8px}
      .ti{display:flex;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid #1e2132}
      .ti:last-child{border-bottom:none}
      .li{background:#1a1d27;border-radius:10px;padding:12px 14px;margin-bottom:8px;display:flex;align-items:flex-start;gap:10px}
      .ch{color:#6b7280;font-size:18px;font-style:normal;transition:transform .2s}
      .ch.op{transform:rotate(90deg)}
      @media(min-width:700px){.dtabs{display:flex!important}.mnav{display:none!important}.mc{padding:24px;padding-bottom:24px}}
    `}</style>
    <div className="wrap">
      <header className="hdr">
        <div style={{display:'flex',alignItems:'center',gap:10}}><span style={{fontSize:'22px'}}>💰</span><h1>Fluxo de Caixa</h1></div>
        <div className="dtabs">
          {[['projecao','📊 Projeção'],['lancamentos','📋 Lançamentos'],['novo','➕ Novo']].map(([id,l])=>(
            <button key={id} className={`btn btn-sm ${aba===id?'btn-primary':'btn-ghost'}`} onClick={()=>{setAba(id);if(id!=='novo')cancelar()}}>{l}</button>
          ))}
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <span style={{fontSize:'12px',color:'#6b7280',display:'none'}}>{user.email}</span>
          <button className="btn btn-ghost btn-sm" onClick={logout}>Sair</button>
        </div>
      </header>

      <div className="sbar">
        <div className="si" style={{minWidth:150}}>
          <div className="sl">Saldo Inicial</div>
          {editSi?(
            <div style={{display:'flex',gap:6,alignItems:'center',marginTop:4}}>
              <input className="input" type="number" value={siTemp} onChange={e=>setSiTemp(e.target.value)} autoFocus style={{padding:'4px 8px',fontSize:'13px',height:'30px'}} onKeyDown={e=>e.key==='Enter'&&salvarSi()}/>
              <button className="btn btn-green btn-sm" onClick={salvarSi}>✓</button>
              <button className="btn-icon" onClick={()=>setEditSi(false)}>✕</button>
            </div>
          ):(
            <div style={{display:'flex',alignItems:'center',gap:6,marginTop:2}}>
              <span className={`sv ${si>=0?'positive':'negative'}`}>{fmtC(si)}</span>
              <button className="btn-icon" style={{fontSize:'12px'}} onClick={()=>{setSiTemp(String(si));setEditSi(true)}}>✏️</button>
            </div>
          )}
        </div>
        {[['Entradas',totE,'positive'],['Saídas',totS,'negative'],['Resultado',totE-totS,totE-totS>=0?'positive':'negative']].map(([l,v,c])=>(
          <div key={l} className="si"><div className="sl">{l}</div><span className={`sv ${c}`}>{fmtC(v)}</span></div>
        ))}
        <div className="si" style={{minWidth:150,background:'#1e2156'}}>
          <div className="sl" style={{color:'#818cf8'}}>Saldo Projetado</div>
          <span className={`sv ${sfm>=0?'positive':'negative'}`} style={{fontSize:17}}>{fmtC(sfm)}</span>
        </div>
      </div>

      <main className="mc">
        {(aba==='projecao'||aba==='lancamentos')&&(
          <div style={{marginBottom:14}}>
            <label className="field-label">Período</label>
            <input className="input" type="month" value={mes} onChange={e=>setMes(e.target.value)} style={{maxWidth:200}}/>
          </div>
        )}

        {aba==='projecao'&&(projM.length===0?(
          <div className="empty-state"><div className="empty-state-icon">📭</div><p style={{fontWeight:600}}>Nenhum lançamento neste período</p></div>
        ):projM.map(d=>{
          const hj=d.date===hoje(), op=aberto(d.date)
          return(
            <div key={d.date} className={`dc ${hj?'hj':''}`}>
              <div className="dh" onClick={()=>toggle(d.date)}>
                <div style={{display:'flex',alignItems:'center',gap:8,minWidth:0,flexWrap:'wrap'}}>
                  <span className="mono" style={{fontWeight:700,color:hj?'#818cf8':d.date<hoje()?'#6b7280':'#e8eaf0'}}>{fmtBR(d.date)}</span>
                  {hj&&<span style={{fontSize:10,background:'#1e2156',color:'#818cf8',padding:'2px 8px',borderRadius:10,fontWeight:700}}>HOJE</span>}
                  {d.e>0&&<span className="tag tag-entrada">+{fmtC(d.e)}</span>}
                  {d.sa>0&&<span className="tag tag-saida">-{fmtC(d.sa)}</span>}
                </div>
                <div style={{display:'flex',gap:12,alignItems:'center',flexShrink:0}}>
                  <div style={{textAlign:'right'}}>
                    <div style={{fontSize:9,color:'#6b7280',fontWeight:700,textTransform:'uppercase'}}>Dia</div>
                    <span className={`mono ${d.r>=0?'positive':'negative'}`} style={{fontWeight:700,fontSize:13}}>{d.r>=0?'+':''}{fmt(d.r)}</span>
                  </div>
                  <div style={{textAlign:'right'}}>
                    <div style={{fontSize:9,color:'#6b7280',fontWeight:700,textTransform:'uppercase'}}>Saldo</div>
                    <span className={`mono ${d.s>=0?'positive':'negative'}`} style={{fontWeight:700,fontSize:15}}>{fmt(d.s)}</span>
                  </div>
                  <em className={`ch ${op?'op':''}`}>›</em>
                </div>
              </div>
              {op&&<div className="db">{d.items.map(t=>(
                <div key={t.id} className="ti">
                  <span style={{marginTop:2}}>{t.tipo==='entrada'?'💚':'🔴'}</span>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontWeight:600,fontSize:14,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.descricao}</div>
                    {t.cliente&&<div style={{fontSize:11,color:'#6b7280',marginTop:2}}>👤 {t.cliente}</div>}
                  </div>
                  <div style={{textAlign:'right',flexShrink:0}}>
                    <div className={`mono ${t.tipo==='entrada'?'positive':'negative'}`} style={{fontWeight:700,fontSize:13}}>{t.tipo==='entrada'?'+':'-'}{fmt(t.valor)}</div>
                    <div style={{display:'flex',gap:2,justifyContent:'flex-end',marginTop:2}}>
                      <button className="btn-icon" onClick={()=>editar(t)}>✏️</button>
                      <button className="btn-icon" onClick={()=>setDelId(t.id)}>🗑️</button>
                    </div>
                  </div>
                </div>
              ))}</div>}
            </div>
          )
        }))}

        {aba==='lancamentos'&&(txM.length===0?(
          <div className="empty-state"><div className="empty-state-icon">🗂️</div><p style={{fontWeight:600}}>Nenhum lançamento neste período</p></div>
        ):[...txM].sort((a,b)=>a.data.localeCompare(b.data)).map(t=>(
          <div key={t.id} className="li">
            <span style={{marginTop:2}}>{t.tipo==='entrada'?'💚':'🔴'}</span>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontWeight:600,fontSize:14,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.descricao}</div>
              <div style={{fontSize:12,color:'#6b7280',marginTop:3,display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
                <span className={`tag tag-${t.tipo}`}>{t.tipo==='entrada'?'Entrada':'Saída'}</span>
                📅 {fmtBR(t.data)}{t.cliente&&<span>· 👤 {t.cliente}</span>}
              </div>
            </div>
            <div style={{textAlign:'right',flexShrink:0}}>
              <div className={`mono ${t.tipo==='entrada'?'positive':'negative'}`} style={{fontWeight:700,fontSize:13}}>{t.tipo==='entrada'?'+':'-'}{fmt(t.valor)}</div>
              <div style={{display:'flex',gap:2,justifyContent:'flex-end',marginTop:3}}>
                <button className="btn-icon" onClick={()=>editar(t)}>✏️</button>
                <button className="btn-icon" onClick={()=>setDelId(t.id)}>🗑️</button>
              </div>
            </div>
          </div>
        )))}

        {aba==='novo'&&(
          <div className="card" style={{maxWidth:520}}>
            <h2 style={{fontWeight:700,marginBottom:20,fontSize:16,color:editId?'#f59e0b':'#818cf8'}}>{editId?'✏️ Editar Lançamento':'➕ Novo Lançamento'}</h2>
            <div className="field">
              <label className="field-label">Tipo de lançamento</label>
              <div className="tipo-toggle">
                <button className={`tipo-btn ${tipo==='entrada'?'active-entrada':''}`} onClick={()=>setTipo('entrada')}>💚 Entrada (Recebimento)</button>
                <button className={`tipo-btn ${tipo==='saida'?'active-saida':''}`} onClick={()=>setTipo('saida')}>🔴 Saída (Pagamento)</button>
              </div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
              <div className="field"><label className="field-label">Data</label><input className="input" type="date" value={form.data} onChange={e=>setForm(f=>({...f,data:e.target.value}))}/></div>
              <div className="field"><label className="field-label">Valor (R$)</label><input className="input" type="number" placeholder="0,00" min="0.01" step="0.01" value={form.valor} onChange={e=>setForm(f=>({...f,valor:e.target.value}))}/></div>
            </div>
            <div className="field"><label className="field-label">Cliente / Fornecedor</label><input className="input" type="text" placeholder="Nome (opcional)" value={form.cliente} onChange={e=>setForm(f=>({...f,cliente:e.target.value}))}/></div>
            <div className="field"><label className="field-label">Descrição *</label><input className="input" type="text" placeholder="Descreva o lançamento..." value={form.descricao} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} onKeyDown={e=>e.key==='Enter'&&salvar()}/></div>
            {erro&&<div className="alert alert-error" style={{marginBottom:14}}>⚠️ {erro}</div>}
            <button className={`btn btn-full ${editId?'':'btn-primary'}`} style={editId?{background:'#f59e0b',color:'#000'}:{}} onClick={salvar} disabled={saving}>
              {saving?<><span className="spinner" style={{width:16,height:16}}/> Salvando...</>:editId?'💾 Atualizar':'✅ Salvar Lançamento'}
            </button>
            {editId&&<button className="btn btn-ghost btn-full" style={{marginTop:8}} onClick={cancelar}>Cancelar</button>}
          </div>
        )}
      </main>

      <nav className="mnav">
        {[['projecao','📊','Projeção'],['lancamentos','📋','Lista'],['novo','➕','Novo']].map(([id,ic,l])=>(
          <button key={id} className={`mnb ${aba===id?'on':''}`} onClick={()=>{setAba(id);if(id!=='novo')cancelar()}}>
            <span className="ic">{ic}</span><span>{l}</span>
          </button>
        ))}
      </nav>
    </div>

    {delId&&(
      <div className="overlay" onClick={()=>setDelId(null)}>
        <div className="modal" onClick={e=>e.stopPropagation()}>
          <div style={{fontSize:32,textAlign:'center',marginBottom:12}}>🗑️</div>
          <h3 style={{textAlign:'center',fontWeight:700,marginBottom:8}}>Excluir lançamento?</h3>
          <p style={{color:'#94a3b8',fontSize:13,textAlign:'center',marginBottom:20}}>Esta ação não pode ser desfeita.</p>
          <div style={{display:'flex',gap:10}}>
            <button className="btn btn-danger btn-full" onClick={excluir}>Excluir</button>
            <button className="btn btn-ghost btn-full" onClick={()=>setDelId(null)}>Cancelar</button>
          </div>
        </div>
      </div>
    )}
    </>
  )
}

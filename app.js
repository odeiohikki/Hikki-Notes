'use strict';

const APP_VERSION='2.0.0-rc.2';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog');const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const date=d=>{d=new Date(d??Date.now());return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};const today=()=>date();const uid=()=>crypto.randomUUID();let db,rows=[],tab=0,day=today(),month=new Date(),query='',folder='',subject='',unit='',review=0,locked=false,favoritesOnly=false;const tabs=['Início','Notas','Diário','Lembretes','Estudos'],icons=['<path d="M3 10 12 3l9 7v11h-6v-7H9v7H3z"/>','<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M12 8h5m-5 4h5"/>','<path d="M12 5v16M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-2-1-6-2-10 1z"/>','<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9M10 21h4"/>','<path d="m2 9 10-5 10 5-10 5zM6 11v6c4 3 8 3 12 0v-6M22 9v7"/>'];const types={note:'Anotação',diary:'Registro',reminder:'Lembrete',subject:'Matéria',unit:'Unidade',topic:'Conteúdo',flash:'Flashcard',folder:'Pasta',session:'Sessão'};const active=t=>rows.filter(r=>r.type===t&&!r.deleted&&!hiddenByParent(r)&&recordVisible(r));function hiddenByParent(r){const seen=new Set([r.id]);while(r.parent){if(seen.has(r.parent))return true;seen.add(r.parent);r=get(r.parent);if(!r||r.deleted)return true}return false};const get=id=>rows.find(r=>r.id===id);const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});async function load(){rows=await req(db.transaction('items').objectStore('items').getAll())}async function write(items){await new Promise((ok,no)=>{const tx=db.transaction('items','readwrite');items.forEach(r=>tx.objectStore('items').put(r));tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)});await load();syncNativeAlerts().catch(console.warn)}async function save(r){
  const record={...r,updated:Date.now()};
  if(record.type!=='diary'||record.deleted){await write([record]);return}
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('items','readwrite');
    const store=tx.objectStore('items');
    let conflict=false;
    const read=store.getAll();
    read.onsuccess=()=>{
      const sameDay=read.result.filter(x=>x.type==='diary'&&!x.deleted&&x.date===record.date);
      const previous=read.result.find(x=>x.id===record.id);
      conflict=previous?.date!==record.date&&sameDay.some(x=>x.id!==record.id);
      if(conflict)tx.abort();
      else store.put(record);
    };
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(conflict?Error('Já existe um registro nessa data. Abra-o para complementar.'):tx.error);
  });
  await load();
}function act(fn){return async()=>{try{await fn()}catch(e){hikkiAlert('Não foi possível concluir: '+e.message)}}}let dialogUrls=[];function clearDialogUrls(){dialogUrls.forEach(u=>URL.revokeObjectURL(u));dialogUrls=[]}function resetDialog(){dlg.classList.remove('settings-screen','space-editor','space-screen','note-sheet');delete dlg.dataset.editor;delete dlg.dataset.page;delete dlg.dataset.noteKind;clearDialogUrls();dlg.oncancel=null;dlg.replaceChildren()}dlg.addEventListener('close',()=>{if(!dlg.open)clearDialogUrls()});function button(t,fn,cls=''){const b=document.createElement('button');b.type='button';b.textContent=t;b.className=cls;b.onclick=act(fn);return b}function add(el,t,fn,cls){el.append(button(t,fn,cls))}function section(t){const h=document.createElement('h2');h.textContent=t;main.append(h)}function card(html=''){const c=document.createElement('div');c.className='card';c.innerHTML=html;main.append(c);return c}function heading(t,s=''){main.innerHTML=`<h1>${esc(t)}</h1><p class="muted">${esc(s)}</p>`}let tabMotion;function go(i){privateView=false;teamExpanded=false;areaGranted=pinSession();const previous=tab;tabMotion?.cancel();tab=i;query='';folder='';subject='';unit='';render();if(previous===i)return;window.scrollTo(0,0);if(!localStorage.getItem('noMotion')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&main.animate){const direction=i>previous?1:-1;tabMotion=main.animate([{transform:'translateX('+(direction*48)+'px)',opacity:.45},{transform:'translateX(0)',opacity:1}],{duration:260,easing:'cubic-bezier(.22,.7,.25,1)'});}}function search(){const i=document.createElement('input');i.placeholder='Pesquisar';i.value=query;i.oninput=()=>{query=i.value;render();const n=main.querySelector('input');n.focus();n.setSelectionRange(query.length,query.length)};main.append(i)}const normalizeSearch=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();function matches(r,q){const hay=normalizeSearch([r.title,r.body,r.category,r.tasks,r.mood,r.date,...(r.tags||[]),...(r.moodTags||[])].join(' '));return normalizeSearch(q).trim().split(/\s+/).every(t=>hay.includes(t))}function match(r){return matches(r,query)}function title(r){return r.title||types[r.type]||'Sem título'}function formatted(text){return esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>').replace(/\n/g,'<br>')}function shortPreview(text,limit){
  const value=String(text||'').trim();
  if(value.length<=limit)return value;
  const prefix=value.slice(0,limit+1);
  const boundary=prefix.search(/\s+\S*$/);
  return (boundary>0?prefix.slice(0,boundary):value.slice(0,limit)).trimEnd()+'…';
}
function diaryEntries(d){return active('diary').filter(r=>r.date===d).sort((a,b)=>(a.created||0)-(b.created||0)||a.id.localeCompare(b.id))}
function diaryPhoto(entries){
  return entries.flatMap(r=>r.attachments||[]).find(a=>a.blob instanceof Blob&&a.blob.type.startsWith('image/'));
}
function openDiary(d){edit('diary',diaryEntries(d)[0]||{date:d})}
function upcoming(r){return !r.done&&!!r.date&&!isOverdue(r)}
function item(r){const c=card(`<strong>${esc(title(r))}</strong><p class="muted">${formatted(shortPreview(r.body,160))}</p><small>${esc(r.type==='diary'?[r.date,...new Set([r.mood,...(r.moodTags||[])].filter(Boolean))].join(' · '):r.category||r.date||'')}</small>`);const a=document.createElement('div');a.className='row';c.append(a);add(a,'Abrir',()=>edit(r.type,r));if(['note','diary','topic','subject'].includes(r.type)){add(a,'+ Lembrete',()=>edit('reminder',{link:r.id,date:today(),title:title(r)}));const related=active('reminder').filter(x=>!x.privateReminder&&x.link===r.id);if(related.length)add(a,'Lembretes ('+related.length+')',()=>{resetDialog();related.forEach(x=>add(dlg,title(x),()=>{dlg.close();edit('reminder',x)}));add(dlg,'Fechar',()=>dlg.close());dlg.showModal()})}if(r.type==='note'&&r.tasks){const list=document.createElement('div');r.tasks.split('\n').filter(Boolean).forEach((line,i)=>{const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.className='check';cb.checked=/^\[x\]/i.test(line);label.append(cb,document.createTextNode(' '+line.replace(/^\[[ x]\]\s*/i,'')));cb.onchange=act(async()=>{const latest=get(r.id);const lines=latest.tasks.split('\n').filter(Boolean);lines[i]=(cb.checked?'[x] ':'[ ] ')+lines[i].replace(/^\[[ x]\]\s*/i,'');await save({...latest,tasks:lines.join('\n')});render()});list.append(label)});c.append(list)}if(r.type==='reminder'){const meta=document.createElement('p');meta.className='muted';meta.textContent=[r.date,r.time,r.notificationPrivacy==='public'?'Notificação pública':'Notificação privada',({high:'Prioridade alta',normal:'Prioridade normal',low:'Prioridade baixa'})[r.priority],r.link&&get(r.link)&&recordVisible(get(r.link))&&!hiddenByParent(get(r.link))&&!get(r.link).deleted?'Vinculado: '+title(get(r.link)):''].filter(Boolean).join(' · ');c.append(meta);if(r.link&&get(r.link)&&recordVisible(get(r.link))&&!get(r.link).deleted&&!hiddenByParent(get(r.link)))add(a,'Abrir vínculo',()=>{const x=get(r.link);edit(x.type,x)});}if(r.type==='reminder'&&r.done)add(a,'Reabrir',async()=>{if(r.repeat&&r.repeat!=='none'&&!await hikkiConfirm('A próxima ocorrência continuará existindo. Reabrir esta?'))return;await save({...r,done:false,completed:null,alerted:null});render()});if(r.type==='reminder'&&!r.done){add(a,'Concluir',()=>complete(r));add(a,'Adiar 1 dia',async()=>{await save({...r,date:shift(r.date,1)});render()})}return c}function isOverdue(r){return !!r.date&&(r.date<today()||(r.date===today()&&!!r.time&&new Date(r.date+'T'+r.time)<new Date()))}function shift(d,n){const x=new Date((d||today())+'T12:00:00');x.setDate(x.getDate()+n);return date(x)}const completing=new Set();async function complete(r){if(completing.has(r.id))return;const completionId=r.id;completing.add(completionId);try{r=get(r.id);if(!r||r.done||r.deleted)return;const out=[{...r,done:true,completed:Date.now()}];if(r.repeat&&r.repeat!=='none'&&!r.nextOccurrence){let d=r.date||today();if(r.repeat==='monthly'){const x=new Date(d+'T12:00:00'),n=r.monthlyDay||x.getDate();out[0].monthlyDay=n;x.setDate(1);x.setMonth(x.getMonth()+1);x.setDate(Math.min(n,new Date(x.getFullYear(),x.getMonth()+1,0).getDate()));d=date(x)}else d=shift(d,r.repeat==='custom'?Math.max(1,Math.min(365,Math.floor(Number(r.interval)||1))):r.repeat==='weekly'?7:1);const next=uid();out[0].nextOccurrence=next;out.push({...r,monthlyDay:out[0].monthlyDay,id:next,nextOccurrence:null,date:d,done:false,completed:null,alerted:null})}await write(out);render()}finally{completing.delete(completionId)}}let calendarUrls=[];function clearCalendarUrls(){calendarUrls.forEach(u=>URL.revokeObjectURL(u));calendarUrls=[]}
const themes={
  forest:['Forest','#12272d','#203940','#a5dbc5'],
  midnight:['Midnight','#191522','#30273e','#d0b7f5'],
  ocean:['Ocean','#101e30','#203751','#a5cfff'],
  ember:['Ember','#261918','#442c26','#ffbc9c'],
  sakura:['Sakura','#271a29','#442d42','#fac1df'],
  monochrome:['Monochrome','#191a1b','#2d3032','#e1e4e6']
};
function currentTheme(){const theme=localStorage.getItem('hikkiTheme');return Object.hasOwn(themes,theme)?theme:'forest'}
function applyTheme(){
  const theme=currentTheme();
  document.documentElement.dataset.theme=theme;
  document.querySelector('meta[name=theme-color]').content=themes[theme][1];
  const h=document.querySelector('#brand');
  if(h)h.title=themes[theme][0]+' Edition';
}
applyTheme();

const homeSections={
  quick:'Acesso rápido',appointments:'Próximos compromissos',diary:'Diário de hoje',
  study:'Continue aprendendo',notes:'Notas recentes',team:'Meu Time',favorites:'Notas favoritas',
  studySummary:'Resumo de estudos',pending:'Lembretes pendentes'
};
function homePreferences(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem('hikkiHomeLayout'))}catch{}
  const defaults=Object.keys(homeSections);
  const order=Array.isArray(stored?.order)?stored.order.filter(id=>defaults.includes(id)):[];
  return {
    order:[...new Set([...order,...defaults])],
    hidden:Array.isArray(stored?.hidden)?stored.hidden:defaults.slice(6)
  };
}
function personalizeHome(back){
  const prefs=homePreferences();
  const draw=()=>{
    if(back)settingsFrame('Tela inicial',settings);
    else settingsFrame('Personalizar início',()=>dlg.close());
    const list=document.createElement('div');
    list.className='home-order';
    dlg.append(list);
    prefs.order.forEach((key,i)=>{
      const row=document.createElement('div');
      const option=field('home-'+key,homeSections[key],!prefs.hidden.includes(key),'checkbox');
      option.querySelector('input').onchange=e=>{
        prefs.hidden=prefs.hidden.filter(id=>id!==key);
        if(!e.target.checked)prefs.hidden.push(key);
        saveLayout();
      };
      row.append(option);
      for(const [step,label] of [[-1,'Subir'],[1,'Descer']]){
        const move=button(step<0?'↑':'↓',()=>{
          [prefs.order[i],prefs.order[i+step]]=[prefs.order[i+step],prefs.order[i]];
          saveLayout();
          draw();
          dlg.querySelector('[data-move="'+key+'-'+step+'"]')?.focus();
        });
        move.dataset.move=key+'-'+step;
        move.setAttribute('aria-label',label+' '+homeSections[key]);
        move.disabled=!prefs.order[i+step];
        row.append(move);
      }
      list.append(row);
    });
    add(dlg,'Restaurar ordem padrão',()=>{
      localStorage.removeItem('hikkiHomeLayout');
      render();
      personalizeHome(back);
    });
  };
  function saveLayout(){localStorage.setItem('hikkiHomeLayout',JSON.stringify(prefs));render()}
  draw();
}
function tile(parent,html,kind){
  const item=document.createElement('div');
  item.className='card space-tile '+kind;
  item.innerHTML=html;
  parent.append(item);
  return item;
}
function sectionHeader(parent,label,action,run){
  const row=document.createElement('div');
  row.className='section-head';
  const h=document.createElement('h2');
  h.textContent=label;
  row.append(h);
  if(run)add(row,action,run,'text-action');
  parent.append(row);
}
function shortDate(value,options={day:'numeric',month:'long'}){
  return new Date(value+'T12:00:00').toLocaleDateString('pt-BR',options);
}
function lastSubject(){
  const subjects=active('subject');
  return subjects.find(r=>r.id===localStorage.getItem('lastStudySubject'))||
    subjects.sort((a,b)=>(b.updated||0)-(a.updated||0))[0];
}
function enterStudy(record){
  go(4);
  if(!record||!recordVisible(record))return;
  subject=record.id;
  const remembered=get(localStorage.getItem('lastStudyUnit'));
  if(remembered?.parent===subject&&!remembered.deleted)unit=remembered.id;
  render();
}
function openTeam(){
  go(3);
  if(areaNeedsPin(3)&&!pinSession()&&!areaGranted)return;
  teamExpanded=true;
  render();
  main.querySelector('.team-panel')?.scrollIntoView({block:'start'});
}
function homeView(){
  main.replaceChildren();
  const hour=new Date().getHours();
  const greeting=hour<6||hour>=18?'Boa noite':hour<12?'Bom dia':'Boa tarde';
  const hero=document.createElement('section');
  hero.className='space-greeting';
  hero.innerHTML='<div><p>'+esc(new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'}))+
    '</p><h1>'+greeting+'.</h1><small>Seu espaço, seu tempo.</small></div><span aria-hidden="true">'+(hour<6||hour>=18?'☾':hour<12?'◒':'☀')+'</span>';
  main.append(hero);
  add(main,'⌕ Pesquisar no seu espaço...',globalSearch,'home-search');
  const prefs=homePreferences();
  for(const key of prefs.order){
    if(prefs.hidden.includes(key))continue;
    const area=document.createElement('section');
    area.className='home-section home-section-'+key;
    main.append(area);
    if(key==='quick'){
      sectionHeader(area,homeSections[key],'Personalizar',()=>personalizeHome(false));
      const grid=document.createElement('div');
      grid.className='quick-grid';
      for(const [index,label,run] of [
        [1,'Nova nota',()=>{go(1);if(recordVisible({type:'note'}))edit('note')}],
        [2,'Diário',()=>{go(2);if(recordVisible({type:'diary'}))openDiary(today())}],
        [3,'Lembrete',()=>{go(3);if(recordVisible({type:'reminder'}))edit('reminder',{date:today()})}],
        [4,'Estudar',()=>enterStudy(lastSubject())]
      ]){
        const item=button('',run,'quick-action tone-'+index);
        item.innerHTML='<span>'+tabIcon(index)+'</span>'+label;
        grid.append(item);
      }
      area.append(grid);
    }
    if(key==='appointments'||key==='pending'){
      sectionHeader(area,homeSections[key],'Ver todos',()=>go(3));
      const reminders=active('reminder').filter(r=>key==='appointments'?upcoming(r):!r.done&&!r.id.startsWith('football-'))
        .sort((a,b)=>(a.date+' '+(a.time||'')).localeCompare(b.date+' '+(b.time||'')));
      const box=tile(area,'','agenda-preview');
      for(const r of reminders.slice(0,3)){
        const row=button('',()=>edit('reminder',r),'agenda-row');
        row.innerHTML='<span class="date-chip"><strong>'+esc(r.date?.slice(-2)||'—')+'</strong><small>'+
          esc(r.date?shortDate(r.date,{month:'short'}):'')+'</small></span><span><strong>'+esc(title(r))+
          '</strong><small>'+esc((r.source==='ava'?'Unigrande · ':'')+reminderDate(r))+'</small></span><span aria-hidden="true">›</span>';
        box.append(row);
      }
      if(!reminders.length)box.textContent='Nenhum compromisso agendado.';
    }
    if(key==='diary'){
      const entry=diaryEntries(today())[0];
      const box=tile(area,'<div class="tile-label">'+tabIcon(2)+' Meu diário</div><h2>'+
        esc(entry?title(entry):'Como foi seu dia?')+'</h2><p>'+esc(entry?shortPreview(entry.body,115):'Guarde um momento que vale lembrar.')+'</p>','tone-2');
      if(!areaNeedsPin(2))add(box,entry?'✎ Complementar':'✎ Escrever',()=>openDiary(today()),'tile-action');
      add(box,'Meu diário ›',()=>go(2),'tile-action quiet');
    }
    if(key==='study'||key==='studySummary'){
      const record=lastSubject();
      const box=tile(area,'<div class="tile-label">'+tabIcon(4)+' '+homeSections[key]+'</div><h2>'+
        esc(record?title(record):'Aprenda no seu próprio ritmo.')+'</h2>','tone-4');
      if(record){
        const topics=subjectTopics(record.id);
        box.append(progressMeter(topics.filter(x=>x.done).length,topics.length,'Conteúdos estudados'));
      }
      if(key==='studySummary'){
        const minutes=active('session').filter(x=>x.date>=shift(today(),-6)&&x.date<=today()).reduce((sum,x)=>sum+(Number(x.minutes)||0),0);
        const info=document.createElement('p');
        info.textContent=minutes+' min estudados nos últimos sete dias';
        box.append(info);
      }
      add(box,record?'Continuar estudo ›':'Minhas matérias ›',()=>enterStudy(record),'tile-action');
    }
    if(key==='notes'||key==='favorites'){
      sectionHeader(area,homeSections[key],'Ver todas',()=>{notesFilter=key==='favorites'?'Favoritos':'Todos';go(1)});
      const grid=document.createElement('div');
      grid.className='home-notes';
      for(const record of active('note').filter(r=>key!=='favorites'||r.favorite).sort((a,b)=>(b.updated||0)-(a.updated||0)).slice(0,2)){
        const note=button('',()=>edit('note',record),'home-note');
        note.innerHTML=tabIcon(1)+'<strong>'+esc(title(record))+'</strong><small>'+esc(shortPreview(record.body,80))+'</small>';
        grid.append(note);
      }
      if(!grid.children.length)add(grid,'+ Nova nota',()=>{go(1);if(recordVisible({type:'note'}))edit('note')});
      area.append(grid);
    }
    if(key==='team'){
      const live=teamCache().games?.some(game=>game.status==='LIVE'&&liveFresh(game));
      const entry=button('',openTeam,'team-home-entry');
      entry.innerHTML='<span class="tile-label">Meu Time</span><strong>Palmeiras</strong><small>'+
        (live?'Partida ao vivo':'Partidas, resultados e calendário')+'</small>';
      area.append(entry);
    }
  }
  if(prefs.hidden.includes('quick'))add(main,'Personalizar início',()=>personalizeHome(false),'text-action');
}
function tabIcon(index){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[index]+'</svg>';
}
function progressMeter(value,total,label){
  const wrapper=document.createElement('div');
  wrapper.className='progress-meter';
  const bar=document.createElement('progress');
  bar.max=total||1;
  bar.value=value;
  bar.setAttribute('aria-label',label);
  const text=document.createElement('small');
  text.textContent=value+'/'+total+' · '+label;
  wrapper.append(bar,text);
  return wrapper;
}
function subjectTopics(id){
  const units=new Set(active('unit').filter(record=>record.parent===id).map(record=>record.id));
  return active('topic').filter(record=>units.has(record.parent));
}

function render(){clearCalendarUrls();if(locked)return;if(folder&&(!get(folder)||get(folder).deleted||hiddenByParent(get(folder))))folder='';if(subject&&(!get(subject)||get(subject).deleted)){subject='';unit=''}if(unit&&(!get(unit)||get(unit).deleted))unit='';$('#nav').replaceChildren(...tabs.map((t,i)=>{const b=button('',()=>go(i),i===tab?'active':'');b.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[i]}</svg>${t}`;b.setAttribute("aria-current",i===tab?"page":"false");return b}));main.dataset.tab=String(tab);document.documentElement.dataset.area=String(tab);if(areaNeedsPin(tab)&&!pinSession()&&!areaGranted){areaGate();return}heading(tabs[tab],['Seu espaço pessoal','Ideias, projetos e pensamentos','Um espaço para suas memórias','Organize seus compromissos','Acompanhe seu aprendizado'][tab]);if(tab===0){homeView();return}if(tab===1)notesView();if(tab===2)diaryView();if(tab===3){reminderView()}if(tab===4){study()}}
let noteTag='';
const noteKinds={notebook:'Caderninho',list:'Lista',dual:'Dupla'};
function noteCreation(){
  resetDialog();
  const heading=document.createElement('h2');
  heading.textContent='Criar em Notas';
  dlg.append(heading);
  const choices=document.createElement('div');
  choices.className='creation-grid';
  dlg.append(choices);
  add(choices,'Nova pasta',()=>{dlg.close();edit('folder',{parent:folder})});
  for(const [kind,label] of Object.entries(noteKinds)){
    add(choices,label,()=>{dlg.close();edit('note',{parent:folder,noteKind:kind})});
  }
  add(dlg,'Cancelar',()=>dlg.close());
  dlg.showModal();
}
function notesView(){
  search();
  const current=get(folder);
  if(current){
    add(main,'‹ '+(get(current.parent)?title(get(current.parent)):'Minhas pastas'),()=>{
      folder=current.parent||'';
      noteTag='';
      render();
    },'text-action');
    tile(main,folderGlyph(current.folderIcon,current.folderColor)+'<h2>'+esc(title(current))+'</h2>'+
      (current.description?'<p>'+esc(current.description)+'</p>':''),'folder-banner');
  }
  const notes=active('note').filter(record=>query?match(record):(record.parent||'')===folder);
  const folders=active('folder').filter(record=>(record.parent||'')===folder&&match(record));
  if(!query&&['Todos','Pastas'].includes(notesFilter)){
    sectionHeader(main,'Pastas','+ Nova pasta',()=>edit('folder',{parent:folder}));
    const grid=document.createElement('div');
    grid.className='notes-folders-grid';
    for(const record of folders){
      const cell=document.createElement('div');
      cell.className='folder-cell';
      const open=button('',()=>{
        folder=record.id;
        notesFilter='Todos';
        noteTag='';
        query='';
        render();
      },'folder-open');
      const count=active('note').filter(note=>note.parent===record.id).length;
      open.innerHTML=folderGlyph(record.folderIcon,record.folderColor)+'<strong>'+esc(title(record))+'</strong><small>'+
        esc(record.description||count+' '+(count===1?'nota':'notas'))+'</small>';
      cell.append(open);
      const settings=button('⋯',()=>edit('folder',record),'inline-overflow');
      settings.setAttribute('aria-label','Personalizar '+title(record));
      cell.append(settings);
      grid.append(cell);
    }
    if(!folders.length)add(grid,'+ Criar pasta',()=>edit('folder',{parent:folder}),'new-folder');
    main.append(grid);
  }
  segmented(main,[['Todos','Todas'],['Fixados','Fixadas'],['Recentes','Recentes'],['Favoritos','Favoritas'],['Pastas','Pastas']],
    notesFilter,value=>{notesFilter=value;noteTag='';render()});
  const tags=[...new Set(notes.flatMap(note=>Array.isArray(note.tags)?note.tags:[]))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  if(tags.length&&notesFilter!=='Pastas')segmented(main,[['','Todas as etiquetas'],...tags.map(tag=>[tag,tag])],noteTag,value=>{noteTag=value;render()});
  if(notesFilter!=='Pastas'){
    const scope=notesFilter==='Favoritos'?active('note').filter(record=>record.favorite&&match(record)):notes;
    const filtered=scope.filter(record=>(notesFilter!=='Fixados'||record.pin)&&(!noteTag||record.tags?.includes(noteTag)));
    filtered.sort((a,b)=>(notesFilter==='Recentes'?0:Number(!!b.pin)-Number(!!a.pin))||(b.updated||0)-(a.updated||0));
    sectionHeader(main,notesFilter==='Fixados'?'Fixadas':notesFilter==='Recentes'?'Anotações recentes':'Anotações');
    if(!filtered.length)tile(main,'<p>Nenhuma anotação nesta visualização.</p>','notes-empty');
    for(const record of filtered){
      const c=item(record);
      c.classList.add('note-card');
      const actions=c.querySelector('.row');
      actions.firstElementChild.remove();
      actions.remove();
      const titleButton=button(title(record),()=>edit('note',record),'note-card-title');
      titleButton.insertAdjacentHTML('afterbegin',folderGlyph(record.pin?'pin':record.favorite?'star':record.noteKind==='list'?'work':'book'));
      c.querySelector('strong').replaceWith(titleButton);
      const menu=button('⋯',()=>noteMenu(record,actions),'inline-overflow');
      menu.setAttribute('aria-label','Opções da anotação '+title(record));
      c.append(menu);
      const metadata=document.createElement('div');
      metadata.className='note-meta';
      for(const label of [noteKinds[record.noteKind],...(record.tags||[]).map(tag=>'#'+tag),record.attachments?.length?record.attachments.length+' anexo(s)':null].filter(Boolean)){
        const badge=document.createElement('small');
        badge.textContent=label;
        metadata.append(badge);
      }
      if(metadata.children.length)c.append(metadata);
    }
  }
  add(main,'+ Nova nota',noteCreation,'space-fab');
}
function noteMenu(record,links){
  resetDialog();
  dlg.classList.add('note-sheet');
  const heading=document.createElement('h2');
  heading.textContent=title(record);
  dlg.append(heading);
  const group=document.createElement('div');
  group.className='creation-grid';
  dlg.append(group);
  for(const [key,on,off] of [['pin','Fixar','Desafixar'],['favorite','Favoritar','Remover dos favoritos']]){
    add(group,record[key]?off:on,async()=>{await save({...get(record.id),[key]:!record[key]});dlg.close();render()});
  }
  dlg.append(links);
  add(dlg,'Editar ou mover para pasta',()=>{dlg.close();edit('note',get(record.id))});
  add(dlg,'Duplicar anotação',async()=>{
    await save({...get(record.id),id:uid(),created:Date.now()});
    dlg.close();
    render();
  });
  add(dlg,'Mover para lixeira',async()=>{
    if(!await hikkiConfirm('Mover esta nota para a lixeira?'))return;
    await save({...get(record.id),deleted:true});
    dlg.close();
    render();
  },'danger');
  add(dlg,'Fechar',()=>dlg.close());
  dlg.showModal();
}
let diaryMode='calendar';
function calendarSurface(container,shown,selected,changeMonth,selectDate,recordsFor,withPhotos=false){
  const frame=tile(container,'','space-calendar');
  const header=document.createElement('div');
  header.className='calendar-head';
  const move=offset=>changeMonth(new Date(shown.getFullYear(),shown.getMonth()+offset,1));
  const previous=button('‹',()=>move(-1));
  previous.setAttribute('aria-label','Mês anterior');
  const next=button('›',()=>move(1));
  next.setAttribute('aria-label','Próximo mês');
  const name=document.createElement('strong');
  name.textContent=shown.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  header.append(previous,name,next);
  const grid=document.createElement('div');
  grid.className='calendar';
  for(const weekday of ['D','S','T','Q','Q','S','S']){
    const label=document.createElement('small');
    label.textContent=weekday;
    grid.append(label);
  }
  for(let i=0;i<new Date(shown.getFullYear(),shown.getMonth(),1).getDay();i++)grid.append(document.createElement('span'));
  const count=new Date(shown.getFullYear(),shown.getMonth()+1,0).getDate();
  for(let i=1;i<=count;i++){
    const value=date(new Date(shown.getFullYear(),shown.getMonth(),i));
    const records=recordsFor(value);
    const photo=withPhotos?diaryPhoto(records):null;
    const dayButton=button('',()=>selectDate(value),'memory-day');
    dayButton.classList.toggle('selected',selected===value);
    dayButton.classList.toggle('has-entry',!!records.length);
    dayButton.classList.toggle('has-photo',!!photo);
    dayButton.setAttribute('aria-pressed',String(selected===value));
    dayButton.setAttribute('aria-label',value+' — '+records.length+' registro(s)');
    const number=document.createElement('span');
    number.className='day-number';
    number.textContent=i;
    if(photo){
      const url=URL.createObjectURL(photo.blob);
      calendarUrls.push(url);
      const image=document.createElement('img');
      image.src=url;
      image.alt='';
      image.loading='lazy';
      dayButton.append(image);
    }
    dayButton.append(number);
    grid.append(dayButton);
  }
  frame.append(header,grid);
}
function segmented(container,options,current,select){
  const bar=document.createElement('div');
  bar.className='segmented';
  for(const [value,label] of options){
    const option=button(label,()=>select(value),current===value?'selected':'');
    option.setAttribute('aria-pressed',String(current===value));
    bar.append(option);
  }
  container.append(bar);
}
function diaryView(){
  segmented(main,[['calendar','Calendário'],['timeline','Linha do tempo']],diaryMode,value=>{diaryMode=value;render()});
  search();
  const records=active('diary');
  if(diaryMode==='calendar'&&!query)calendarSurface(main,month,day,value=>{month=value;render()},value=>{day=value;render()},diaryEntries,true);
  const entries=records.filter(record=>query?match(record):diaryMode==='timeline'||record.date===day);
  entries.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(a.created||0)-(b.created||0));
  sectionHeader(main,diaryMode==='calendar'&&!query?shortDate(day):'Minhas memórias',diaryEntries(day).length?'Complementar registro':'+ Registro',()=>openDiary(day));
  if(!entries.length){
    tile(main,'<h2>Uma página em branco.</h2><p>Nenhum registro nesta visualização.</p>','diary-empty');
    return;
  }
  for(const record of entries){
    const card=item(record);
    card.classList.add('diary-memory');
    if(diaryMode==='timeline'){
      const stamp=document.createElement('div');
      stamp.className='date-chip';
      stamp.textContent=record.date?shortDate(record.date,{day:'numeric',month:'short'}):'Sem data';
      card.prepend(stamp);
    }
    const photo=diaryPhoto([record]);
    if(photo){
      const image=document.createElement('img');
      image.className='memory-cover';
      image.alt='Capa do registro';
      image.loading='lazy';
      image.src=URL.createObjectURL(photo.blob);
      calendarUrls.push(image.src);
      card.prepend(image);
    }
  }
}
async function prepareAttachment(a){const original=a;const bytes=await original.arrayBuffer();if(!bytes.byteLength)throw Error('Arquivo vazio. Selecione outra imagem.');a=new File([bytes],original.name,{type:original.type});if(!localStorage.getItem('compressImages')||!['image/jpeg','image/png','image/webp'].includes(a.type)||a.size<250000)return {name:a.name,blob:new Blob([bytes],{type:a.type})};try{const im=await createImageBitmap(a);const scale=Math.min(1,1600/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close();const b=await new Promise(ok=>c.toBlob(ok,'image/webp',.85));if(b&&b.type==='image/webp'&&b.size<a.size)return {name:a.name.replace(/\.[^.]+$/,'')+'.webp',blob:b}}catch(e){console.warn(e)}return {name:a.name,blob:new Blob([bytes],{type:a.type})}}function field(name,label,value='',kind='text',options=[]){const l=document.createElement('label');l.textContent=label;const e=document.createElement(kind==='textarea'?'textarea':kind==='select'?'select':'input');e.name=name;if(kind==='select'){for(const [v,t] of options)e.add(new Option(t,v));}else if(kind!=='textarea')e.type=kind;if(kind==='checkbox'){e.checked=!!value;e.className='check'}else e.value=value??'';l.append(e);return l}const folderColors=['#C6ADFA','#8CB6EE','#91C9AA','#E7B47F','#E49EB8','#B5BAC8'];const folderIcons={folder:'M3 6h7l2 3h9v11H3z',code:'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',book:'M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3z',game:'M6.5 7h11a4 4 0 0 1 3.9 3.3l1.1 6a2.7 2.7 0 0 1-4.6 2.4L15 16H9l-2.9 2.7a2.7 2.7 0 0 1-4.6-2.4l1.1-6A4 4 0 0 1 6.5 7zM7.5 10v5M5 12.5h5M16 10.5h.01M19 13.5h.01',music:'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3',heart:'M12 21L3 12C-2 4 8 0 12 7c4-7 14-3 9 5z',work:'M3 7h18v14H3zM8 7V3h8v4M3 13h18',idea:'M9 18h6M10 22h4M8 15a7 7 0 1 1 8 0l-1 3H9z',art:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-4-5-6-9-6zM7 10h.01M11 7h.01M16 8h.01',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',pin:'M8 3h8l-1 7 4 4v2H5v-2l4-4zM12 16v6'};function folderGlyph(key,color){const path=Object.prototype.hasOwnProperty.call(folderIcons,key)?folderIcons[key]:folderIcons.folder;return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="'+(folderColors.includes(color)?color:'currentColor')+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'}function folderStyle(f,r,reminder=false){const box=document.createElement('div');box.className='folder-style';const preview=document.createElement('div');preview.className='folder-preview';box.append(preview);for(const [key,values,labels] of [['folderColor',folderColors,['Lilás','Azul','Verde','Laranja','Rosa','Cinza']],['folderIcon',reminder?['bell','heart','book','game','pill','calendar','code','wallet','cart','cake','dumbbell','moon','money']:Object.keys(folderIcons).slice(0,9),reminder?['Sino','Coração','Livro','Jogos','Remédio','Calendário','Código','Carteira','Compras','Aniversário','Exercício','Lua','Dinheiro']:['Pasta','Código','Livro','Jogos','Música','Coração','Trabalho','Ideia','Arte']]]){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=values.includes(r[key])?r[key]:values[0];box.append(input);const label=document.createElement('p');label.textContent=key==='folderColor'?'Cor':'Ícone';box.append(label);const group=document.createElement('div');group.className='folder-options';box.append(group);values.forEach((v,i)=>{const b=document.createElement('button');b.type='button';b.title=labels[i];b.setAttribute('aria-label',labels[i]);b.dataset.value=v;if(key==='folderColor'){b.className='color-choice';b.style.background=v;b.textContent='✓'}else b.innerHTML=folderGlyph(v);b.onclick=()=>{input.value=v;refresh();input.dispatchEvent(new Event('input',{bubbles:true}))};group.append(b)})}f.append(box);function refresh(){preview.innerHTML=folderGlyph(f.elements.folderIcon.value,f.elements.folderColor.value);const name=document.createElement('strong');name.textContent=f.elements.title.value||(reminder?'Novo lembrete':'Nova pasta');preview.append(name);box.querySelectorAll('.folder-options button').forEach(b=>{const on=b.dataset.value===f.elements.folderColor.value||b.dataset.value===f.elements.folderIcon.value;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))})}f.elements.title.addEventListener('input',refresh);refresh()}function noteToggles(f){const group=document.createElement('div');group.className='note-toggles';for(const [key,icon,on,off] of [['favorite','star','Favoritada','Favoritar'],['pin','pin','Fixada','Fixar']]){const input=f.elements[key];const label=input.closest('label');if(label)label.hidden=true;else input.hidden=true;const b=document.createElement('button');b.type='button';b.className='editor-icon';function refresh(){b.innerHTML=folderGlyph(icon)+'<span class="tool-caption">'+(input.checked?on:off)+'</span>';b.classList.toggle('selected',input.checked);b.setAttribute('aria-pressed',String(input.checked))}b.onclick=()=>{input.checked=!input.checked;refresh();input.dispatchEvent(new Event('input',{bubbles:true}))};refresh();group.append(b)}f.elements.tasks.closest('label')?.before(group);if(!group.isConnected)f.append(group)}
Object.assign(folderIcons,{money:'M12 2v20M17 6H9a4 3 0 0 0 0 6h6a4 3 0 0 1 0 6H7',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',pill:'M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0M9 9l6 6',calendar:'M3 5h18v16H3zM7 2v6M17 2v6M3 10h18',wallet:'M3 5h18v15H3zM21 11h-7v5h7',cart:'M2 3h3l3 13h11l3-10H6M9 21h.01M19 21h.01',cake:'M3 12h18v9H3zM12 12V6M12 2v1M3 16h18',dumbbell:'M2 9v6M6 6v12M18 6v12M22 9v6M6 12h12',moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z'});
let notesFilter='Todos';let reminderFilter='Todos',expandedReminder='';
function reminderDate(r){const tomorrow=shift(today(),1);return [r.date===today()?'Hoje':r.date===tomorrow?'Amanhã':r.date?new Date(r.date+'T12:00:00').toLocaleDateString('pt-BR',{day:'numeric',month:'long'}):'Sem data',r.time].filter(Boolean).join(' · ')}

let teamBusy=false,teamExpanded=false,teamFilter='next',teamAttempt=0,teamError='';
function teamCache(){try{return JSON.parse(localStorage.getItem('hikkiTeamCache')||'{}')}catch{return {}}}
let sportsImageDb;
function openSportsImages(){if(!sportsImageDb)sportsImageDb=new Promise((resolve,reject)=>{const req=indexedDB.open('hikki-sports-images',1);req.onupgradeneeded=()=>req.result.createObjectStore('crests');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}).catch(e=>{sportsImageDb=null;throw e});return sportsImageDb}
async function sportsImageRead(url){const db=await openSportsImages();return new Promise((resolve,reject)=>{const req=db.transaction('crests').objectStore('crests').get(url);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function sportsImageWrite(url,blob){const db=await openSportsImages();return new Promise((resolve,reject)=>{const tx=db.transaction('crests','readwrite'),store=tx.objectStore('crests');store.put({blob,at:Date.now()},url);const req=store.openCursor();let count=0;req.onsuccess=()=>{const c=req.result;if(!c)return;if(Date.now()-c.value.at>30*86400000||++count>150)c.delete();c.continue()};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function cachedSportsImage(url){try{const hit=await sportsImageRead(url);if(hit?.blob&&Date.now()-hit.at<30*86400000)return URL.createObjectURL(hit.blob);const response=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!response.ok)return url;const blob=await response.blob();if(!/^image\/(png|jpeg|webp|gif)$/.test(blob.type)||blob.size>524288||!blob.size)return url;await sportsImageWrite(url,blob);return URL.createObjectURL(blob)}catch{return url}}
const sportsCrestLookups=new Map();
function normalizeClub(name){return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
async function alternateSportsCrest(name){const key=normalizeClub(name);if(!key)return null;if(sportsCrestLookups.has(key))return sportsCrestLookups.get(key);const task=(async()=>{try{const storageKey='hikkiCrestLookup:'+key;let old;try{old=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{}if(old&&Date.now()-old.at<7*86400000)return old.url;const url='https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t='+encodeURIComponent(name);const http=window.Capacitor?.Plugins?.CapacitorHttp;let data;if(window.Capacitor?.isNativePlatform?.()&&http){const res=await http.get({url,connectTimeout:5000,readTimeout:5000,responseType:'json'});if(res.status!==200)return null;data=typeof res.data==='string'?JSON.parse(res.data):res.data}else{const res=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!res.ok)return null;data=await res.json()}const matches=(data.teams||[]).filter(t=>t.strSport==='Soccer'&&/^(Brazil|Brasil)$/i.test(t.strCountry||'')&&[t.strTeam,t.strTeamAlternate].some(n=>normalizeClub(n)===key));const badge=matches.length===1?matches[0].strBadge:null;const safe=typeof badge==='string'&&/^https:\/\/(?:www|r2)\.thesportsdb\.com\//.test(badge)?badge:null;localStorage.setItem(storageKey,JSON.stringify({at:Date.now(),url:safe}));return safe}catch{return null}})();sportsCrestLookups.set(key,task);return task}
function sportsConfig(){try{return JSON.parse(localStorage.getItem('hikkiSportsConfig')||'{}')}catch{return {}}}
async function refreshSportsConfig(){const old=sportsConfig();if(Date.now()-(old.at||0)<86400000)return;try{const url='https://odeiohikki.github.io/Hikki-Notes/sports-config.json';let data;const http=window.Capacitor?.Plugins?.CapacitorHttp;if(window.Capacitor?.isNativePlatform?.()&&http){const r=await http.get({url,connectTimeout:5000,readTimeout:5000,responseType:'json'});if(r.status!==200)return;data=typeof r.data==='string'?JSON.parse(r.data):r.data}else{const r=await fetch(url,{signal:AbortSignal.timeout(5000),cache:'no-store'});if(!r.ok)return;data=await r.json()}if(data.version!==1||!data.crests||typeof data.crests!=='object')return;const crests=Object.fromEntries(Object.entries(data.crests).filter(([k,v])=>k.length<100&&typeof v==='string'&&/^https:\/\/(?:a\.espncdn\.com|upload\.wikimedia\.org|www\.thesportsdb\.com|r2\.thesportsdb\.com)\//.test(v)));localStorage.setItem('hikkiSportsConfig',JSON.stringify({at:Date.now(),crests}))}catch{}}
function sportsCrest(team){return team.logo||team.logos?.[0]?.href||(team.id?'https://a.espncdn.com/i/teamlogos/soccer/500/'+encodeURIComponent(team.id)+'.png':'')}
async function teamRequest(path){const url='https://site.api.espn.com/apis/site/v2/sports/soccer/'+path;const native=window.Capacitor?.isNativePlatform?.();if(native){const http=window.Capacitor?.Plugins?.CapacitorHttp;if(!http?.get)throw Error('Transporte HTTP nativo indisponível.');let res;try{res=await http.get({url,headers:{Accept:'application/json'},connectTimeout:15000,readTimeout:20000,responseType:'json'})}catch(e){throw Error('Falha de conexão nativa com ESPN: '+String(e?.message||e))}if(res.status<200||res.status>=300)throw Error('ESPN: HTTP '+res.status);const data=typeof res.data==='string'?JSON.parse(res.data):res.data;if(!data||typeof data!=='object')throw Error('Resposta inválida da ESPN');return data}const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const res=await fetch(url,{signal:controller.signal});if(!res.ok)throw Error('ESPN: HTTP '+res.status);return await res.json()}catch(e){throw Error('Conexão web com ESPN: '+e.message)}finally{clearTimeout(timer)}}
function teamSettings(){resetDialog();const h=document.createElement('h2');h.textContent='Meu Time · Configurações';dlg.append(h);const p=document.createElement('p');p.textContent='Fonte ESPN';dlg.append(p);const auto=field('teamAuto','Criar lembrete pré-jogo ao sincronizar',localStorage.getItem('hikkiTeamAuto')==='1','checkbox');const lead=field('teamLead','Avisar antes do jogo',localStorage.getItem('hikkiTeamLead')||'30','select',[['0','No início'],['15','15 minutos'],['30','30 minutos'],['60','1 hora']]);auto.classList.add('team-toggle');dlg.append(auto,lead);const sports=window.Capacitor?.Plugins?.HikkiSports;if(sports){const status=document.createElement('p');status.textContent='Consultando notificações ao vivo…';dlg.append(status);const controls=[];for(const [kind,label] of [['start','Início da partida'],['goals','Gols do Palmeiras'],['opponent','Gols do adversário'],['correction','Correções de placar'],['interval','Intervalo'],['second','Segundo tempo'],['end','Fim da partida']]){const push=field('teamPush-'+kind,label,false,'checkbox');push.classList.add('team-toggle');const input=push.querySelector('input');input.disabled=true;dlg.append(push);controls.push([kind,input]);input.addEventListener('change',async()=>{const desired=input.checked;input.disabled=true;try{await sports.setEnabled({kind,enabled:desired});status.textContent='Preferência atualizada.'}catch(e){input.checked=!desired;status.textContent='Não foi possível alterar: '+String(e.message||e)}finally{input.disabled=false}})}sports.status().then(v=>{for(const [kind,input] of controls){input.checked=!!v[kind];input.disabled=false}status.textContent=[
  v.permission?'Notificações autorizadas':'Notificações bloqueadas no Android',
  v.channelEnabled===false?'Canal Meu Time bloqueado':v.channelEnabled?'Canal Meu Time ativo':'Canal desconhecido',
  v.registered===true?'Registro Firebase disponível':v.registered===false?'Registro Firebase indisponível':'Registro Firebase desconhecido',
  v.lastReceivedAt?'Última mensagem observada pelo app: '+new Date(v.lastReceivedAt).toLocaleString('pt-BR'):'Recebimento pelo app: desconhecido'
].join(' · ')}).catch(()=>{status.textContent='Firebase indisponível nesta instalação.'})}const diagnostic=document.createElement('p');diagnostic.className='muted';dlg.append(diagnostic);const diagnose=async()=>{diagnostic.textContent='Verificando servidor…';try{const url='https://hikki-notes-sports.odeiohikki.workers.dev/health';const http=window.Capacitor?.Plugins?.CapacitorHttp;let data;if(window.Capacitor?.isNativePlatform?.()&&http){const r=await http.get({url,connectTimeout:8000,readTimeout:8000,responseType:'json'});if(r.status!==200)throw Error('HTTP '+r.status);data=typeof r.data==='string'?JSON.parse(r.data):r.data}else{const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('HTTP '+r.status);data=await r.json()}if(![2,3,4].includes(data.version)||data.kv!==true)throw Error('Servidor ainda não atualizado');diagnostic.textContent='Servidor online · KV disponível · Firebase: '+(data.firebase===true?'autorização validada':data.firebase===false?'falha de autorização':'aguardando verificação')+(data.checkedAt?' · '+new Date(data.checkedAt).toLocaleString('pt-BR'):'')+
  ' · ESPN no dispositivo: '+(teamError?'falha recente':teamCache().at?'última consulta '+new Date(teamCache().at).toLocaleString('pt-BR'):'desconhecido')+
  ' · Monitor: '+(data.monitor?.at?new Date(data.monitor.at).toLocaleString('pt-BR'):'desconhecido')+
  (data.monitor?.error?' · '+data.monitor.error:'')+
  ' · Último evento: '+sportObservation(data.monitor?.lastDetected)+
  ' · Última aceitação FCM: '+sportObservation(data.monitor?.lastAccepted)}catch(e){diagnostic.textContent='Diagnóstico indisponível: '+String(e.message||e)}};
add(dlg,'Diagnóstico esportivo',diagnose);
if(localStorage.getItem('hikkiDev'))add(dlg,'Copiar diagnóstico esportivo',async()=>{
  await diagnose();
  const native=await sports?.status?.().catch(()=>null);
  const health=native?[
    'Permissão '+String(native.permission),'Canal '+String(native.channelEnabled??'desconhecido'),
    'Registro Firebase '+String(native.registered??'desconhecido'),
    'Recebimento observado '+(native.lastReceivedAt?new Date(native.lastReceivedAt).toISOString():'desconhecido')
  ].join(' · '):'Diagnóstico Android indisponível';
  await navigator.clipboard.writeText(APP_VERSION+' · '+new Date().toISOString()+'\n'+diagnostic.textContent+'\n'+health);
});
add(dlg,'Salvar',async()=>{localStorage.removeItem('hikkiTeamKey');localStorage.removeItem('hikkiTeamQuota');localStorage.setItem('hikkiTeamAuto',auto.querySelector('input').checked?'1':'0');localStorage.setItem('hikkiTeamLead',lead.querySelector('select').value);dlg.close();render();if(auto.querySelector('input').checked)await teamSync(true);await syncNativeAlerts()},'primary');add(dlg,'Fechar',()=>dlg.close());dlg.showModal()}
function sportObservation(event){
  return event?.at?event.kind+' · partida '+event.matchId+' · '+new Date(event.at).toLocaleString('pt-BR'):'desconhecida';
}
function parseEspnGames(events,id){return events.flatMap(e=>{const c=e.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away');if(!h||!a||![h,a].some(x=>String(x.team?.id)===String(id))||!e.id||!Number.isFinite(Date.parse(e.date)))return [];const t=c.status?.type||e.status?.type||{},score=x=>x.score?.value??x.score?.displayValue??x.score??null;return [{id:'espn-'+e.id,date:e.date,status:/POSTPONED|CANCELED|CANCELLED|ABANDONED/i.test(t.name||'')?'OFF':t.state==='in'?'LIVE':t.completed?'FT':t.name==='STATUS_SCHEDULED'?(e.timeValid===false||c.timeValid===false?'TBD':'NS'):'TBD',home:h.team.displayName||h.team.name,away:a.team.displayName||a.team.name,league:e.league?.name||e.league?.displayName||e.leagues?.[0]?.name||e.season?.name||'Futebol',homeLogo:sportsCrest(h.team),awayLogo:sportsCrest(a.team),rawStatus:t.name||'',clock:c.status?.displayClock||e.status?.displayClock||'',detail:t.description||'',leagueId:e.league?.slug||'',goals:{home:score(h),away:score(a)}}]})}
async function teamSync(silent=false){if(teamBusy)return;teamBusy=true;teamError='';teamAttempt=Date.now();if(tab===3&&!dlg.open)render();try{await refreshSportsConfig();const savedId=localStorage.getItem('hikkiEspnTeamId');const list=savedId?null:await teamRequest('bra.1/teams?limit=100&lang=pt&region=br');const team=savedId?{id:savedId}:list.sports?.flatMap(s=>s.leagues||[]).flatMap(l=>l.teams||[]).map(x=>x.team).find(t=>/palmeiras/i.test(t.displayName||t.name||''));if(!team?.id)throw Error('Palmeiras não encontrado na ESPN.');localStorage.setItem('hikkiEspnTeamId',String(team.id));const base='all/teams/'+encodeURIComponent(team.id)+'/schedule?lang=pt&region=br';const espnDay=new Date().toISOString().slice(0,10).replaceAll('-','');
const [future,past,history,scoreboard]=await Promise.allSettled([
  teamRequest(base+'&fixture=true'),teamRequest(base),teamRequest(base+'&fixture=false'),
  teamRequest('all/scoreboard?dates='+espnDay+'&limit=200&lang=pt&region=br')
]);
const events=result=>result.status==='fulfilled'&&Array.isArray(result.value.events)?result.value.events:null;
if(![future,scoreboard,past,history].some(result=>events(result)))throw Error('Não foi possível consultar os próximos jogos na ESPN.');
const parsed=parseEspnGames([...(events(future)||[]),...(events(history)||[]),...(events(past)||[]),...(events(scoreboard)||[])],team.id)
  .map(game=>({...game,observedAt:Date.now()})).sort((a,b)=>Number(a.status==='FT'||a.status==='LIVE')-Number(b.status==='FT'||b.status==='LIVE'));const previous=(teamCache().games||[]).filter(g=>g.status==='FT'||g.status==='LIVE'||(!events(future)||!events(past)&&Date.parse(g.date)<Date.now()));const merged=new Map(previous.map(g=>[g.id,g]));
for(const game of parsed){
  const old=merged.get(game.id);
  if((old?.status==='FT'||old?.status==='LIVE')&&['NS','TBD'].includes(game.status)&&old.date===game.date)continue;
  merged.set(game.id,game);
}
const clean=[...merged.values()].filter(g=>Date.parse(g.date)>Date.now()-30*86400000&&Date.parse(g.date)<Date.now()+90*86400000).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));if(localStorage.getItem('hikkiTeamAuto')==='1'){const changes=[];for(const g of clean){if(g.status!=='NS'){const old=rows.find(r=>r.id==='football-'+g.id);if(old&&!old.deleted&&!old.done&&['OFF','TBD'].includes(g.status)){changes.push({...old,done:true,teamSuspended:true,updated:Date.now()})}continue;}const at=new Date(+new Date(g.date)-Number(localStorage.getItem('hikkiTeamLead')||30)*60000);if(!Number.isFinite(+at)||+at<=Date.now())continue;const id='football-'+g.id;const old=rows.find(r=>r.id===id);if(old?.deleted||(old?.done&&!old.teamSuspended))continue;if(!old?.teamSuspended&&old?.date===at.getFullYear()+'-'+String(at.getMonth()+1).padStart(2,'0')+'-'+String(at.getDate()).padStart(2,'0')&&old?.time===String(at.getHours()).padStart(2,'0')+':'+String(at.getMinutes()).padStart(2,'0')&&old?.title===g.home+' × '+g.away)continue;const date=at.getFullYear()+'-'+String(at.getMonth()+1).padStart(2,'0')+'-'+String(at.getDate()).padStart(2,'0');const time=String(at.getHours()).padStart(2,'0')+':'+String(at.getMinutes()).padStart(2,'0');changes.push({...old,id,type:'reminder',created:old?.created||Date.now(),updated:Date.now(),done:false,teamSuspended:false,title:g.home+' × '+g.away,body:g.league+' · Jogo às '+new Date(g.date).toLocaleString('pt-BR'),category:'Meu Time',date,time,repeat:'none',notificationPrivacy:'public',folderColor:'#91C9AA',folderIcon:'calendar'})}if(changes.length)await write(changes)}localStorage.setItem('hikkiTeamCache',JSON.stringify({games:clean,at:Date.now()}));if(!silent)hikkiAlert('Calendário sincronizado: '+clean.length+' partidas.')}catch(error){teamError='Não foi possível atualizar a ESPN. Confira a conexão e tente novamente.';if(!silent)throw error}finally{teamBusy=false;if(tab===3&&!dlg.open)render()}}
function liveFresh(game){
  return Number.isFinite(game.observedAt)&&Date.now()-game.observedAt<3*60_000;
}
function matchTimeline(root,data){
  const plays=Array.isArray(data.keyEvents)?data.keyEvents:[];
  const minute=p=>{
    const m=/^(\d+)(?:\+(\d+))?/.exec(p.clock?.displayValue||'');
    return m?Number(m[1])+Number(m[2]||0)/100:Infinity;
  };
  const events=plays.filter(p=>p.scoringPlay||/goal|card|gol|cartão/i.test(p.type?.text||'')).sort((a,b)=>minute(a)-minute(b));
  const broadcasts=data.header?.competitions?.[0]?.broadcasts?.flatMap(b=>b.names||[])||[];
  root.replaceChildren();
  if(!events.length)root.textContent='Eventos detalhados indisponíveis.';
  let currentHalf;
  for(const play of events){
    const played=minute(play);
    const half=Number.isFinite(played)?played<46?'Primeiro tempo':played<91?'Segundo tempo':'Tempo adicional':'Tempo não informado';
    if(half!==currentHalf){
      const label=document.createElement('b');
      label.className='timeline-period';
      label.textContent=half;
      root.append(label);
      currentHalf=half;
    }
    const clock=play.clock?.displayValue||'';
    const description=String(play.text||play.type?.text||'');
    const cleaned=clock&&description.startsWith(clock)?description.slice(clock.length).replace(/^[\s’'·:–-]+/,''):description;
    const row=document.createElement('span');
    row.className='match-event';
    row.textContent=[play.scoringPlay?'⚽':/red|vermelho/i.test(play.type?.text||'')?'🟥':'🟨',clock,play.team?.displayName||play.team?.name,cleaned].filter(Boolean).join(' · ');
    root.append(row);
  }
  if(broadcasts.length){
    const broadcast=document.createElement('span');
    broadcast.className='match-event';
    broadcast.textContent='Transmissão informada '+broadcasts.join(', ');
    root.append(broadcast);
  }
}
let pendingMatch=null,openingMatch=false;
window.addEventListener('hikkiBack',()=>{
  const openDialogs=[...document.querySelectorAll('dialog[open]')];
  const current=openDialogs.at(-1);
  if(current){
    if(current.dispatchEvent(new Event('cancel',{cancelable:true})))current.close();
    return;
  }
  if(unit){unit='';render()}
  else if(subject){subject='';render()}
  else if(folder){folder=get(folder)?.parent||'';render()}
  else if(privateView||teamExpanded&&tab===3){privateView=false;teamExpanded=false;render()}
  else if(tab!==0){go(0)}
});
window.addEventListener('hikkiSportsIntent',()=>openNotificationMatch());
dlg.addEventListener('close',()=>openNotificationMatch());
function listenLocalNotification(){
  nativeAlerts()?.addListener?.('localNotificationActionPerformed',event=>{
    const id=event.notification?.extra?.matchId;
    if(typeof id==='string'&&/^\d{1,24}$/.test(id)){pendingMatch=id;openNotificationMatch()}
  });
}
async function openNotificationMatch(){
  const sports=window.Capacitor?.Plugins?.HikkiSports;
  if((!sports?.consumeMatch&&!pendingMatch)||locked||!db||dlg.open||openingMatch)return;
  openingMatch=true;
  try{
    pendingMatch||=(await sports?.consumeMatch?.())?.id;
    if(!pendingMatch)return;
    if(tab!==3)go(3);
    if(areaNeedsPin(3)&&!areaGranted&&!pinSession())return;
    const id=pendingMatch;
    pendingMatch=null;
    const game=teamCache().games?.find(g=>g.id==='espn-'+id);
    if(game?.status==='FT')teamFilter='past';
    else teamFilter='next';
    teamExpanded=true;
    render();
    const match=main.querySelector('[data-match="espn-'+id+'"]');
    if(match){
      match.querySelector('details').open=true;
      match.scrollIntoView({block:'nearest'});
      return;
    }
    resetDialog();
    const heading=document.createElement('h2');
    heading.textContent='Detalhes da partida';
    const info=document.createElement('p');
    info.textContent='Consultando detalhes…';
    dlg.append(heading,info);
    add(dlg,'Fechar',()=>dlg.close());
    dlg.showModal();
    try{
      const data=await teamRequest('all/summary?event='+encodeURIComponent(id)+'&lang=pt&region=br');
      const name=data.header?.competitions?.[0]?.competitors?.map(team=>team.team?.displayName).filter(Boolean).join(' × ');
      if(name)heading.textContent=name;
      matchTimeline(info,data);
    }catch{info.textContent='Detalhes indisponíveis. Confira a conexão e atualize Meu Time.'}
  }catch(error){console.warn('Abertura de Meu Time:',error.message)}
  finally{openingMatch=false}
}
let teamMonth=new Date(),teamDay=today();
function teamPanel(){const cache=teamCache();const c=card();c.classList.add('team-panel');const next=cache.games?.find(g=>g.status==='LIVE'&&liveFresh(g))||cache.games?.find(g=>+new Date(g.date)>Date.now()&&!['FT','OFF'].includes(g.status));const heading=button('',()=>{teamExpanded=!teamExpanded;render()},'team-heading');heading.setAttribute('aria-expanded',String(teamExpanded));heading.innerHTML='<span>⚽ Meu Time · Palmeiras</span><span class="team-chevron" aria-hidden="true"></span>';c.append(heading);const p=document.createElement('p');p.className='muted';p.textContent=next?next.home+' × '+next.away+' · '+new Date(next.date).toLocaleDateString('pt-BR'):'Calendário do Verdão';c.append(p);if(!teamExpanded)return;
c.classList.add('team-central');
heading.textContent='‹ Lembretes';
p.remove();
const last=(cache.games||[]).filter(g=>g.status==='FT').sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
const club=tile(c,'<small>Meu clube</small><h2>Palmeiras</h2><p>Sociedade Esportiva Palmeiras</p>','club-hero');
if(last){
  const result=document.createElement('div');
  result.className='club-result';
  result.innerHTML='<small>Último resultado</small><strong>'+esc(last.home)+' '+esc(last.goals?.home??'—')+' × '+
    esc(last.goals?.away??'—')+' '+esc(last.away)+'</strong>';
  club.append(result);
}
if(next){
  const featured=tile(c,'<small>'+((next.status==='LIVE'&&liveFresh(next))?'Ao vivo':'Próxima partida')+'</small><h2>'+
    esc(next.home+' × '+next.away)+'</h2><p>'+esc(next.status==='TBD'?'Horário a confirmar':
    new Date(next.date).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}))+'</p>','club-featured');
  if(next.status==='LIVE'&&next.goals?.home!=null&&next.goals?.away!=null){
    const score=document.createElement('strong');
    score.className='featured-score';
    score.textContent=next.goals.home+' × '+next.goals.away;
    featured.append(score);
  }
  add(featured,next.status==='LIVE'?'Acompanhar partida ›':'Ver partida ›',()=>{pendingMatch=next.id.replace(/^espn-/,'');openNotificationMatch()});
}
const q=document.createElement('small');q.textContent='Fonte: ESPN · '+(cache.at?'Atualizado '+new Date(cache.at).toLocaleString('pt-BR'):'Ainda não sincronizado');c.append(q);const bar=document.createElement('div');bar.className='row';c.append(bar);add(bar,'Configurar',teamSettings);const sync=button(teamBusy?'Sincronizando…':'Sincronizar',()=>teamSync(false),'primary');
sync.disabled=teamBusy;
bar.append(sync);
if(teamError){const error=document.createElement('p');error.role='status';error.textContent=teamError;c.append(error)}const automatic=active('reminder').filter(r=>r.id.startsWith('football-')).sort((a,b)=>Number(upcoming(b))-Number(upcoming(a))||(b.date||'').localeCompare(a.date||''));
if(automatic.length){
  const reminders=document.createElement('details');
  const label=document.createElement('summary');
  label.textContent='Lembretes pré-jogo ('+automatic.length+')';
  reminders.append(label);
  for(const r of automatic){
    const status=r.teamSuspended?' · Suspenso':r.done?' · Concluído':isOverdue(r)?' · Vencido':'';
    add(reminders,title(r)+' · '+reminderDate(r)+status,()=>edit('reminder',r));
  }
  c.append(reminders);
}
const filters=document.createElement('div');filters.className='row team-filters';c.append(filters);for(const [id,label] of [['next','Próximos'],['past','Resultados'],['calendar','Calendário']])add(filters,label,()=>{teamFilter=id;render()},teamFilter===id?'primary':'');const games=(cache.games||[]).filter(g=>teamFilter==='past'?g.status==='FT':g.status==='LIVE'||g.status==='OFF'||['NS','TBD'].includes(g.status)&&Date.parse(g.date)>=Date.now());if(teamFilter==='past')games.reverse();
if(teamFilter==='calendar'){
  calendarSurface(c,teamMonth,teamDay,value=>{teamMonth=value;render()},value=>{teamDay=value;render()},
    value=>(cache.games||[]).filter(g=>date(g.date)===value));
  games.splice(0,games.length,...(cache.games||[]).filter(g=>date(g.date)===teamDay));
}if(!games.length){const empty=document.createElement('p');empty.textContent=teamFilter==='past'?'Nenhum resultado recente retornado pela ESPN.':'Nenhuma partida nesta categoria.';c.append(empty)}for(const g of games){const el=document.createElement('div');el.className='team-match';el.dataset.match=g.id;const d=document.createElement('small');d.textContent=g.league+' · '+(g.status==='TBD'?new Date(g.date).toLocaleDateString('pt-BR',{timeZone:'UTC'})+' · Horário a confirmar':new Date(g.date).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}));const teams=document.createElement('div');teams.className='team-versus';for(const [name,logo] of [[g.home,g.homeLogo],[g.away,g.awayLogo]]){const side=document.createElement('div');const crest=document.createElement('div');crest.className='team-crest';crest.textContent='⚽';const sources=[sportsConfig().crests?.[name],logo].filter(v=>typeof v==='string'&&/^https:\/\/(?:media\.api-sports\.io|a\.espncdn\.com|upload\.wikimedia\.org|www\.thesportsdb\.com|r2\.thesportsdb\.com)\//.test(v));let alternateTried=false;const tryLogo=()=>{const src=sources.shift();if(!src){crest.textContent='⚽';if(!alternateTried){alternateTried=true;alternateSportsCrest(name).then(url=>{if(url){sources.push(url);tryLogo()}})}return}const img=document.createElement('img');img.alt='';img.loading='eager';let fallback=false;let objectUrl='';img.onload=()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);crest.classList.remove('crest-loading')};img.onerror=async()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);if(!fallback){fallback=true;const value=await cachedSportsImage(src);if(value!==src){objectUrl=value;img.src=value;return}}img.remove();tryLogo()};crest.textContent='';crest.append(img);img.src=src};tryLogo();side.append(crest);const label=document.createElement('strong');label.textContent=name;side.append(label);teams.append(side)}el.append(d,teams);
const state=document.createElement('small');
state.textContent=({NS:'Agendado',OFF:g.detail||'Partida suspensa ou adiada',TBD:'Horário a confirmar',FT:'Final',LIVE:liveFresh(g)?(/HALF_TIME/i.test(g.rawStatus||'')?'Intervalo':'Ao vivo'):'Dados ao vivo desatualizados'})[g.status]||'Estado indisponível';
el.append(state);
if(['LIVE','FT'].includes(g.status)&&g.goals?.home!=null&&g.goals?.away!=null){const score=document.createElement('strong');score.textContent=(g.status==='LIVE'?(liveFresh(g)?(g.clock||'Placar')+' · ':'Último placar conhecido · '):'Placar final · ')+g.goals.home+' × '+g.goals.away;el.append(score)}const details=document.createElement('details');details.className='team-details';const summary=document.createElement('summary');summary.textContent='Detalhes da partida';details.append(summary);let loaded=false;details.addEventListener('toggle',async()=>{if(!details.open||loaded)return;loaded=true;const info=document.createElement('p');info.textContent='Consultando detalhes…';details.querySelectorAll('p').forEach(p=>p.remove());details.append(info);try{const data=await teamRequest('all/summary?event='+encodeURIComponent(g.id.replace(/^espn-/,''))+'&lang=pt&region=br');matchTimeline(info,data);}catch(e){loaded=false;info.textContent='Detalhes indisponíveis nesta fonte.'} });el.append(details);c.append(el)}}

let reminderMode='list',reminderMonth=new Date(),reminderDay=today();
function reminderView(){
  if(teamExpanded&&!privateView){heading('Meu Time','Partidas e resultados do Palmeiras');teamPanel();return}
  search();
  const all=active('reminder').filter(r=>!!r.privateReminder===privateView&&!r.id.startsWith('football-')).filter(match).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'').localeCompare(b.time||''));const metrics=document.createElement('div');
metrics.className='reminder-metrics';
for(const [label,filter,predicate] of [
  ['Hoje','Hoje',r=>!r.done&&r.date===today()],
  ['Próximos','Agendados',upcoming],
  ['Vencidos','Atrasados',r=>!r.done&&isOverdue(r)]
]){
  const metric=button('',()=>{reminderFilter=filter;reminderMode='list';render()});
  metric.innerHTML='<strong>'+all.filter(predicate).length+'</strong><small>'+label+'</small>';
  metrics.append(metric);
}
main.append(metrics);
segmented(main,[['list','Lista'],['calendar','Calendário']],reminderMode,value=>{reminderMode=value;render()});
if(reminderMode==='calendar'){
  calendarSurface(main,reminderMonth,reminderDay,value=>{reminderMonth=value;render()},value=>{reminderDay=value;render()},
    value=>all.filter(record=>record.date===value));
  sectionHeader(main,shortDate(reminderDay));
  const entries=all.filter(record=>record.date===reminderDay);
  if(!entries.length)tile(main,'<p>Nenhum compromisso nesta data.</p>','reminder-empty');
  entries.forEach(item);
  if(!privateView)teamPanel();
  add(main,'+ Lembrete',()=>newReminder(reminderDay),'space-fab');
  return;
}
const fav=all.filter(r=>r.favorite&&!r.done);if(fav.length){section('Favoritos');const grid=document.createElement('div');grid.className='reminder-favorites';main.append(grid);fav.forEach(r=>{const b=button('',()=>{reminderFilter='Todos';expandedReminder=r.id;render();document.getElementById('rem-'+r.id)?.scrollIntoView({block:'nearest'})},'reminder-favorite');b.style.setProperty('--rem-color',folderColors.includes(r.folderColor)?r.folderColor:folderColors[0]);b.innerHTML=folderGlyph(r.folderIcon||'bell',r.folderColor)+'<strong>'+esc(title(r))+'</strong><small>'+esc(reminderDate(r))+'</small>';grid.append(b)})}section('Meus lembretes');const filters=document.createElement('div');filters.className='reminder-filters';main.append(filters);const rules={'Todos':r=>!r.done,'Hoje':r=>!r.done&&r.date===today(),'Agendados':r=>!r.done&&!!r.date&&!isOverdue(r),'Atrasados':r=>!r.done&&isOverdue(r),'Concluídos':r=>r.done};for(const [label,test] of Object.entries(rules)){const b=button(label+' '+all.filter(test).length,()=>{privateView=false;reminderFilter=label;expandedReminder='';render()},!privateView&&reminderFilter===label?'selected':'');b.setAttribute('aria-pressed',String(!privateView&&reminderFilter===label));filters.append(b)}const pb=button('🔒 Privados',()=>{const open=()=>{areaGranted=true;privateView=true;reminderFilter='Todos';render()};if((pinAreas().includes('private')||!localStorage.getItem('pinAreas')&&localStorage.getItem('pin'))&&!pinSession()&&!areaGranted)askAreaPin(open);else open()},privateView?'selected':'');pb.setAttribute('aria-pressed',String(privateView));filters.append(pb);const list=privateView?all:all.filter(rules[reminderFilter]||rules.Todos);if(!list.length)card('<p class="muted">Nenhum lembrete nesta visualização.</p>');list.forEach(r=>{const open=expandedReminder===r.id;const c=card();c.id='rem-'+r.id;c.classList.add('reminder-compact');c.style.setProperty('--rem-color',folderColors.includes(r.folderColor)?r.folderColor:folderColors[0]);const head=document.createElement('div');head.className='reminder-head';c.append(head);const check=button(r.done?'✓':'○',async()=>{if(!r.done)return complete(r);if(r.repeat&&r.repeat!=='none'&&!await hikkiConfirm('A próxima ocorrência continuará existindo. Reabrir esta?'))return;await save({...r,done:false,completed:null,alerted:null});render()},'reminder-check');check.setAttribute('aria-label',r.done?'Reabrir':'Concluir');head.append(check);const toggle=button('',()=>{expandedReminder=open?'':r.id;render()},'reminder-expand');toggle.setAttribute('aria-expanded',String(open));toggle.innerHTML=folderGlyph(r.folderIcon||'bell',r.folderColor)+'<span><strong>'+esc(title(r))+'</strong><small>'+esc(reminderDate(r))+(r.repeat&&r.repeat!=='none'?' · ↻':'')+'</small></span><span>'+ (open?'⌃':'⌄')+'</span>';head.append(toggle);if(open){const details=document.createElement('div');details.className='reminder-details';details.innerHTML='<p>'+formatted(r.body||'Sem descrição')+'</p><small>'+esc([r.category,r.notificationPrivacy==='public'?'Notificação pública':'Notificação privada','Prioridade '+({high:'alta',normal:'normal',low:'baixa'}[r.priority]||'normal'),({daily:'Diária',weekly:'Semanal',monthly:'Mensal',custom:'A cada '+r.interval+' dias'})[r.repeat]].filter(Boolean).join(' · '))+'</small>';c.append(details);const actions=document.createElement('div');actions.className='row';details.append(actions);add(actions,'✎ Editar',()=>edit('reminder',r));if(!r.done)add(actions,'◷ Adiar 1 dia',async()=>{await save({...r,date:shift(r.date,1),alerted:null});render()});if(r.link&&get(r.link)&&recordVisible(get(r.link))&&!get(r.link).deleted&&!hiddenByParent(get(r.link)))add(actions,'Abrir vínculo',()=>{const x=get(r.link);edit(x.type,x)})}});if(!privateView)teamPanel();add(main,'+ Lembrete',()=>newReminder(today()),'space-fab')}
const reminderKinds=[
  ['simple','Lembrete simples','bell'],['task','Tarefa','work'],['event','Evento','calendar'],
  ['routine','Rotina','calendar'],['due','Vencimento','wallet'],['linked','Vinculado','book']
];
function newReminder(value){
  resetDialog();
  const h=document.createElement('h2');
  h.textContent='Novo lembrete';
  dlg.append(h);
  const grid=document.createElement('div');
  grid.className='creation-grid';
  dlg.append(grid);
  for(const [id,label,icon] of reminderKinds){
    const option=button('',()=>{
      dlg.close();
      edit('reminder',{date:value,privateReminder:privateView,reminderKind:id,folderIcon:icon,repeat:id==='routine'?'daily':'none'});
      if(id==='linked'){const link=dlg.querySelector('[name=link]');if(link){link.closest('details').open=true;link.focus()}}
    });
    option.innerHTML=folderGlyph(icon)+'<strong>'+label+'</strong>';
    grid.append(option);
  }
  add(dlg,'Cancelar',()=>dlg.close());
  dlg.showModal();
}
function reminderStyle(f,r){folderStyle(f,r,true);const l=field('favorite','Favoritar',r.favorite,'checkbox');f.append(l);const input=l.querySelector('input');l.hidden=true;const b=button('',()=>{input.checked=!input.checked;refresh();input.dispatchEvent(new Event('input',{bubbles:true}))},'editor-icon');function refresh(){b.innerHTML=folderGlyph('star')+'<span class="tool-caption">'+(input.checked?'Favoritado':'Favoritar')+'</span>';b.classList.toggle('selected',input.checked);b.setAttribute('aria-pressed',String(input.checked))}refresh();f.append(b)}
function edit(type,initial={}){if(!recordVisible({...initial,type}))return hikkiAlert('Área protegida. Abra a área correspondente primeiro.');const r={id:uid(),type,created:Date.now(),body:'',...initial};resetDialog();
dlg.classList.add('space-editor');
dlg.dataset.editor=type;
const editorHead=document.createElement('div');
editorHead.className='screen-head';
const h=document.createElement('h2');
h.textContent=types[type];
const editorStatus=document.createElement('small');
editorStatus.setAttribute('role','status');
editorStatus.textContent=get(r.id)?'Salvo':'';
const back=button('‹',()=>dlg.dispatchEvent(new Event('cancel',{cancelable:true})),'screen-back');
back.setAttribute('aria-label','Voltar');
editorHead.append(back,h,editorStatus);
dlg.append(editorHead);
const f=document.createElement('form');dlg.append(f);const F=(...a)=>f.append(field(...a));F('title',type==='flash'?'Pergunta':'Título',r.title);if(type==='folder')F('description','Descrição (opcional)',r.description);if(type==='folder'||type==='subject')folderStyle(f,r);if(!['folder','subject','unit'].includes(type))F('body',type==='flash'?'Resposta':'Conteúdo',r.body,'textarea');if(['note','diary','topic'].includes(type)){const area=f.elements.body,bar=document.createElement('div');bar.className='row format';area.parentElement.before(bar);for(const [label,mark] of [['Negrito','**'],['Itálico','_']])add(bar,label,()=>{const a=area.selectionStart,b=area.selectionEnd;area.setRangeText(mark+area.value.slice(a,b)+mark,a,b,'select');area.focus();schedule()});const preview=document.createElement('div');preview.className='card';preview.hidden=true;area.parentElement.after(preview);add(bar,'Prévia',()=>{preview.hidden=!preview.hidden;preview.innerHTML=formatted(area.value)});area.addEventListener('input',()=>{if(!preview.hidden)preview.innerHTML=formatted(area.value)})}if(['note','reminder','subject'].includes(type))F('category','Categoria',r.category);if(type==='note'){
  F('noteKind','Tipo de anotação',r.noteKind||'notebook','select',[['notebook','Caderninho'],['list','Lista'],['dual','Dupla']]);
  F('tags','Etiquetas (separe por vírgulas)',Array.isArray(r.tags)?r.tags.join(', '):'');
  F('parent','Pasta',r.parent||'','select',[['','Sem pasta'],...active('folder').map(x=>[x.id,title(x)])]);F('pin','Fixada',r.pin,'checkbox');F('favorite','Favorita',r.favorite,'checkbox');F('tasks','Lista de tarefas (uma por linha; [x] para concluída)',r.tasks,'textarea');noteToggles(f);
  const tasks=f.elements.tasks;
  const checkList=document.createElement('div');
  checkList.className='editor-checklist';
  tasks.parentElement.after(checkList);
  const updateTasks=()=>{
    const lines=tasks.value.split('\n');
    const filled=lines.filter(line=>line.trim());
    checkList.replaceChildren(progressMeter(filled.filter(line=>/^\[x\]/i.test(line)).length,filled.length,'Itens concluídos'));
    lines.forEach((line,index)=>{
      if(!line.trim())return;
      const control=field('',line.replace(/^\[[ x]\]\s*/i,''),/^\[x\]/i.test(line),'checkbox');
      control.querySelector('input').onchange=e=>{
        lines[index]=(e.target.checked?'[x] ':'[ ] ')+line.replace(/^\[[ x]\]\s*/i,'');
        tasks.value=lines.join('\n');
        tasks.dispatchEvent(new Event('input',{bubbles:true}));
      };
      checkList.append(control);
    });
  };
  const updateKind=()=>{
    dlg.dataset.noteKind=f.elements.noteKind.value;
    checkList.hidden=f.elements.noteKind.value==='notebook';
  };
  tasks.addEventListener('input',updateTasks);
  updateTasks();
  f.elements.noteKind.addEventListener('change',updateKind);
  updateKind();
}if(type==='diary'){
  F('date','Data',r.date||today(),'date');
  f.elements.date.required=true;
  const labels=['Ótimo','Bem','Neutro','Triste','Difícil','Saudade','Carinho','Gratidão','Cansaço','Esperança','Tranquilidade','Alegria','Ansiedade',...(r.moodTags||[]).filter(tag=>!['Ótimo','Bem','Neutro','Triste','Difícil','Saudade','Carinho','Gratidão','Cansaço','Esperança','Tranquilidade','Alegria','Ansiedade'].includes(tag))];
  const tags=document.createElement('fieldset');
  tags.className='diary-tags';
  tags.innerHTML='<legend>Sentimentos adicionais</legend>';
  for(const label of labels){
    const option=field('diaryMoodTag',label,(r.moodTags||[]).includes(label),'checkbox');
    option.querySelector('input').value=label;
    tags.append(option);
  }
  f.append(tags);F('customMood','Novo sentimento',r.customMood);F('mood','Humor',r.mood||'','select',[['','Não informado'],['Ótimo','Ótimo'],['Bem','Bem'],['Neutro','Neutro'],['Triste','Triste'],['Difícil','Difícil']])}if(type==='reminder'){F('reminderKind','Tipo',r.reminderKind||'simple','select',reminderKinds.map(([id,label])=>[id,label]));reminderStyle(f,r);F('privateReminder','Lembrete privado',r.privateReminder,'checkbox');F('date','Data',r.date||today(),'date');F('time','Horário',r.time,'time');F('notificationPrivacy','Privacidade da notificação',r.notificationPrivacy==='public'?'public':'private','select',[['private','Privada — ocultar conteúdo'],['public','Pública — mostrar conteúdo']]);const privacyHelp=document.createElement('small');privacyHelp.textContent='O modo público pode mostrar o título e conteúdo na tela bloqueada. Nenhum dado é enviado à internet.';f.append(privacyHelp);F('priority','Prioridade',r.priority||'normal','select',[['low','Baixa'],['normal','Normal'],['high','Alta']]);F('repeat','Repetição',r.repeat||'none','select',[['none','Nenhuma'],['daily','Diária'],['weekly','Semanal'],['monthly','Mensal'],['custom','Personalizada (dias)']]);F('interval','Intervalo em dias (personalizada)',r.interval||1,'number');f.elements.interval.min=1;f.elements.interval.max=365;F('link','Registro vinculado',r.link||'','select',[['','Nenhum'],...rows.filter(x=>!x.deleted&&!hiddenByParent(x)&&recordVisible(x)&&['note','diary','topic','subject'].includes(x.type)).map(x=>[x.id,title(x)])]);
  const timing=document.createElement('div');
  timing.className='reminder-timing';
  for(const name of ['date','time'])timing.append(f.elements[name].parentElement);
  f.elements.repeat.parentElement.before(timing);
  const advanced=document.createElement('details');
  advanced.className='card reminder-advanced';
  const summary=document.createElement('summary');
  summary.textContent='Mais opções';
  advanced.append(summary);
  const options=Array.from(f.children).filter(el=>el.matches('.folder-style,.reminder-style')||el.querySelector('[name=privateReminder],[name=notificationPrivacy],[name=priority],[name=link]'));
  advanced.append(...options,privacyHelp);
  f.append(advanced);
  const preview=document.createElement('div');
  preview.className='card scheduling-preview';
  const updatePreview=()=>{
    const planned=f.elements.date.value;
    const time=f.elements.time.value;
    preview.innerHTML='<small>Prévia do agendamento</small><strong>'+esc(f.elements.title.value||'Novo lembrete')+'</strong><p>'+
      esc(planned?shortDate(planned)+(time?' · '+time:' · Horário não definido'):'Data não definida')+'</p>';
  };
  f.addEventListener('input',updatePreview);
  updatePreview();
  f.append(preview);
}if(type==='topic'){
  F('studyStatus','Situação',r.studyStatus||(r.done?'learned':'new'),'select',
    [['new','Não iniciado'],['studying','Estudando'],['review','Precisa de revisão'],['learned','Aprendido']]);
}if(type==='session'){
  F('subjectId','Matéria',r.subjectId||subject,'select',[['','Sem matéria'],...active('subject').map(record=>[record.id,title(record)])]);
  F('sessionKind','Tipo de estudo',r.sessionKind||'','select',[['','Não informado'],['reading','Leitura'],['class','Aula'],['practice','Prática'],['review','Revisão']]);
  F('minutes','Minutos',r.minutes||0,'number');f.elements.minutes.min=0;F('date','Data',r.date||today(),'date');}let attachments=[...(r.attachments||[])];if(['note','diary','topic'].includes(type)){const list=document.createElement('div');
list.className='editor-attachments';
if(type==='note'){
  F('attachmentView','Visualização das imagens',r.attachmentView||'grid','select',[['grid','Galeria'],['carousel','Carrossel'],['reading','Em sequência']]);
  f.elements.attachmentView.onchange=()=>draw();
}
f.append(list);const draw=()=>{clearDialogUrls();list.dataset.layout=f.elements.attachmentView?.value||'grid';list.replaceChildren();attachments.forEach((a,i)=>{const c=document.createElement('div');c.className='card';const url=URL.createObjectURL(a.blob);dialogUrls.push(url);if(a.blob.type.startsWith('image/')){const im=document.createElement('img');im.loading='lazy';im.src=url;im.alt=a.name;c.append(im);
if(type==='diary'&&i===0){const cover=document.createElement('small');cover.className='cover-label';cover.textContent='Capa';c.append(cover)}}else{const l=document.createElement('a');l.href=url;l.download=a.name;l.textContent=a.name;c.append(l)}add(c,'Remover',()=>{attachments.splice(i,1);draw();schedule()});list.append(c)})};draw();const inp=document.createElement('input');inp.type='file';inp.multiple=true;if(type!=='topic')inp.accept='image/*';inp.onchange=act(async()=>{const files=Array.from(inp.files);inp.value='';pendingAttachments++;try{attachments.push(...await Promise.all(files.map(prepareAttachment)));draw();schedule()}finally{pendingAttachments--}});const pick=document.createElement('button');pick.type='button';pick.textContent=type==='topic'?'Anexos':'Adicionar imagem';if(type==='topic')pick.className='study-attachment';pick.onclick=()=>inp.click();inp.hidden=true;f.append(inp,pick)}let timer,chain=Promise.resolve(),dirty=false,pendingAttachments=0;function snapshot(){const o={...r,...get(r.id),attachments:[...attachments]};for(const e of f.elements)if(e.name&&e.name!=='diaryMoodTag')o[e.name]=e.type==='checkbox'?e.checked:e.value;if(type==='note')o.tags=[...new Set(String(o.tags||'').split(',').map(tag=>tag.trim()).filter(Boolean))].slice(0,20);
if(type==='diary'){
  const previous=get(r.id)||r;
  o.moodTags=[...new Set([
    ...(o.customMood?.trim()?[o.customMood.trim()]:[]),
    ...Array.from(f.querySelectorAll('input[name=diaryMoodTag]:checked'),tag=>tag.value),
    ...(previous.mood&&previous.mood!==o.mood?[previous.mood]:[])
  ])].filter(tag=>tag!==o.mood);
}if(type==='topic')o.done=o.studyStatus==='learned';
if(type==='reminder'&&r.link&&!o.link&&!Array.from(f.elements.link.options).some(option=>option.value===r.link))o.link=r.link;
if(type==='reminder'&&o.privateReminder)o.notificationPrivacy='private';if(type==='reminder'&&o.date!== (get(r.id)||r).date)o.monthlyDay=null;return o}function flush(){if(pendingAttachments)return Promise.reject(Error('Aguarde o processamento dos anexos.'));clearTimeout(timer);if(!dirty)return chain;dirty=false;const o=snapshot();if(!f.checkValidity()){dirty=true;return Promise.reject(Error('Confira os campos do formulário.'))}chain=chain.catch(()=>{}).then(()=>save(o)).then(()=>{editorStatus.textContent='Salvo'}).catch(e=>{dirty=true;editorStatus.textContent='Falha ao salvar';throw e});return chain}function schedule(){dirty=true;editorStatus.textContent='Salvando…';clearTimeout(timer);timer=setTimeout(()=>{if(!pendingAttachments&&f.checkValidity())flush().catch(e=>hikkiAlert(e.message))},500)}f.oninput=schedule;f.onsubmit=e=>e.preventDefault();const controls=document.createElement('div');controls.className='row';dlg.append(controls);add(controls,'Salvar e fechar',async()=>{dirty=true;await flush();dlg.close();render()},'primary');add(controls,'Fechar',async()=>{await flush();dlg.close();render()});if(true){if(type!=='topic')add(controls,'Excluir',async()=>{if(!get(r.id)&&!dirty){dlg.close();render();return}if(!await hikkiConfirm('Mover para a lixeira?'))return;await flush();await save({...r,...get(r.id),deleted:true});dlg.close();render()},'danger');if(['note','diary','subject'].includes(type))add(controls,'+ Lembrete vinculado',async()=>{dirty=true;await flush();dlg.close();edit('reminder',{link:r.id,date:today(),title:title(get(r.id)||r)})});if(type==='reminder'&&get(r.link)&&recordVisible(get(r.link))&&!get(r.link).deleted&&!hiddenByParent(get(r.link)))add(controls,'Abrir vínculo',async()=>{await flush();dlg.close();const x=get(r.link);edit(x.type,x)})}dlg.oncancel=e=>{e.preventDefault();flush().then(()=>{dlg.close();render()}).catch(e=>hikkiAlert(e.message))};const symbols={'Salvar e fechar':'✓','Fechar':'×','Excluir':'trash','+ Lembrete vinculado':'bell','+ Flashcard':'cards','Abrir vínculo':'link','Negrito':'B','Itálico':'I','Prévia':'eye','Adicionar imagem':'image','Anexar arquivo':'clip','Remover':'×'};const paths={trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',cards:'M5 4h14v16H5zM8 8h8M8 12h8',link:'M10 13l4-4M8 16l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 5 0M13 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-5 0',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',image:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M15 7h.01',clip:'M8 13l7-7a3 3 0 0 1 4 4L9 20a5 5 0 0 1-7-7L13 2'};for(const b of dlg.querySelectorAll('button')){const label=b.textContent.trim(),sym=symbols[label];if(!sym)continue;b.title=label;b.setAttribute('aria-label',label);b.classList.add('editor-icon');if(paths[sym])b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[sym]+'"/></svg>';else b.textContent=sym;const caption=document.createElement('span');caption.className='tool-caption';caption.textContent=({'Salvar e fechar':'Salvar','+ Lembrete vinculado':'Lembrete','+ Flashcard':'Flashcard','Adicionar imagem':'Imagem','Anexar arquivo':'Arquivo'})[label]||label;b.append(caption)}controls.classList.add('editor-actions');if(type==='note'){const imageButton=Array.from(f.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='Adicionar imagem');if(imageButton){imageButton.classList.add('editor-image-left');controls.classList.add('note-action-bar');controls.prepend(imageButton)}}if(type==='diary'){const m=f.elements.mood;const group=document.createElement('div');group.className='mood-picker';for(const [v,emoji] of [['','–'],['Ótimo','😄'],['Bem','😊'],['Neutro','😐'],['Triste','😢'],['Difícil','😞']]){const b=document.createElement('button');b.type='button';b.textContent=emoji;b.title=v||'Não informado';b.setAttribute('aria-label',b.title);b.onclick=()=>{
  const previous=Array.from(f.querySelectorAll('input[name=diaryMoodTag]')).find(input=>input.value===m.value);
  if(previous&&m.value!==v)previous.checked=true;
  m.value=v;m.dispatchEvent(new Event('input',{bubbles:true}));sync()};group.append(b)}function sync(){Array.from(group.children).forEach((b,i)=>{const on=m.selectedIndex===i;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))})}m.hidden=true;
m.after(group);
sync();
}dlg.showModal()}

const avaKey='hikkiAvaUrl';let avaBusy=false,avaStatus='';
function parseAva(raw){if(!raw.includes('BEGIN:VCALENDAR')||!raw.includes('END:VCALENDAR'))throw Error('Arquivo não é um calendário válido');const out=[];let e=null;const un=v=>v.replace(/\\[nN]/g,'\n').replace(/\\([,;\\])/g,'$1');for(const line of raw.replace(/\r?\n[ \t]/g,'').split(/\r?\n/)){if(line==='BEGIN:VEVENT'){e={};continue}if(line==='END:VEVENT'){if(e?.UID&&(e.STATUS==='CANCELLED'||e.SUMMARY&&e.DTSTART))out.push(e);e=null;continue}if(!e)continue;const i=line.indexOf(':');if(i<0)continue;const [k,...params]=line.slice(0,i).split(';');
if(['UID','SUMMARY','DESCRIPTION','DTSTART','DTEND','STATUS','URL','RECURRENCE-ID','CATEGORIES'].includes(k)){
  e[k]=un(line.slice(i+1));
  if(k==='DTSTART')e.timezone=params.find(p=>p.startsWith('TZID='))?.slice(5).replace(/^"|"$/g,'');
}}return out}
function avaDate(value,timezone){
  const match=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value||'');
  if(!match)return null;
  const [,year,month,day,hour,minute,second,utc]=match;
  const calendar=year+'-'+month+'-'+day;
  const time=hour?hour+':'+minute:'23:59';
  const stamp=calendar+'T'+time+':'+(second||'00');
  const check=new Date(stamp+'Z');
  if(!Number.isFinite(+check)||check.toISOString().slice(0,19)!==stamp)return null;
  if(!utc&&!timezone||!hour)return {date:calendar,time};
  let instant=+check;
  if(timezone&&!utc){
    let formatter;
    try{formatter=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})}
    catch{return null}
    for(let i=0;i<3;i++){
      const values=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part=>[part.type,part.value]));
      const represented=Date.parse(values.year+'-'+values.month+'-'+values.day+'T'+values.hour+':'+values.minute+':'+values.second+'Z');
      if(represented===+check)break;
      if(i===2)return null;
      instant+=+check-represented;
    }
  }
  const local=new Date(instant);
  return {date:date(local),time:String(local.getHours()).padStart(2,'0')+':'+String(local.getMinutes()).padStart(2,'0')};
}
let avaImportQueue=Promise.resolve();
function importAva(raw,source='Arquivo .ics'){
  const result=avaImportQueue.catch(()=>{}).then(()=>mergeAva(raw,source));
  avaImportQueue=result;
  return result;
}
async function mergeAva(raw,source){
  const events=parseAva(raw);
  const items=new Map();
  let added=0,changed=0,ignored=0;
  for(const event of events){
    const occurrence='ava-'+await hash(event.UID+'|'+(event['RECURRENCE-ID']||''));
    const context=event.CATEGORIES||'';
    const variants=[...rows,...items.values()].filter(record=>record.avaOccurrence===occurrence);
    const root=items.get(occurrence)||get(occurrence);
    const variant=variants.find(record=>record.avaContext===context);
    if(event.STATUS==='CANCELLED'){
      const old=variant||(!context&&variants.length<=1?root:null);
      if(old&&!old.deleted&&!old.done){
        items.set(old.id,{...old,done:true,avaCancelled:true,updated:Date.now()});
        changed++;
      }
      continue;
    }
    const dt=avaDate(event.DTSTART,event.timezone);
    if(!dt){ignored++;continue}
    if(dt.date<today())continue;
    const id=variant?.id||(!root||root.avaContext==null?occurrence:occurrence+'-'+await hash(context));
    const old=items.get(id)||get(id);
    if(old?.deleted)continue;
    const next={...old,id,type:'reminder',title:event.SUMMARY,body:event.DESCRIPTION||'',category:'Unigrande',...dt,
      source:'ava',avaOccurrence:occurrence,avaContext:context,avaCancelled:false,
      notificationPrivacy:'private',folderIcon:'calendar',folderColor:folderColors[1],repeat:'none',
      created:old?.created||Date.now(),updated:Date.now()};
    if(old?.avaCancelled)next.done=false;
    if(!old){added++;items.set(id,next)}
    else if(['title','body','date','time','avaContext','avaCancelled'].some(key=>old[key]!==next[key])){
      changed++;
      items.set(id,{...next,alerted:null});
    }
  }
  if(items.size)await write([...items.values()]);
  avaStatus=added+' novos · '+changed+' atualizados'+(ignored?' · '+ignored+' com data ou fuso inválido':'');
  localStorage.setItem('avaLast',new Date().toLocaleString('pt-BR'));
  localStorage.setItem('avaSource',source);
  return avaStatus;
}

async function syncAva(manual=false){if(avaBusy||locked||!db||!localStorage.getItem(avaKey))return;avaBusy=true;try{const u=new URL(localStorage.getItem(avaKey));if(u.protocol!=='https:'||u.hostname!=='ava.unigrande.edu.br')throw Error('Endereço inválido');const res=await fetch(u.href,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('Falha HTTP');await importAva(await res.text(),'Calendário Unigrande')}catch(e){avaStatus='Não foi possível sincronizar diretamente. Importe o arquivo .ics ou tente novamente.'}finally{avaBusy=false;if(tab===4&&!dlg.open&&!locked)render();if(manual)hikkiAlert(avaStatus)}}
let avaExpanded=false;
function avaPanel(){const c=card();c.classList.add('ava-panel');const events=active('reminder').filter(r=>r.source==='ava'&&upcoming(r)).sort((a,b)=>(a.date+' '+(a.time||'')).localeCompare(b.date+' '+(b.time||'')));const head=document.createElement('div');head.className='ava-head';c.append(head);const toggle=button('',()=>{avaExpanded=!avaExpanded;render()},'ava-toggle');toggle.innerHTML=folderGlyph('calendar',folderColors[0])+'<span><strong>Minha faculdade</strong><small>Unigrande</small></span><span>'+(avaExpanded?'⌃':'⌄')+'</span>';toggle.setAttribute('aria-expanded',String(avaExpanded));head.append(toggle);add(head,'↗ AVA',()=>window.open('https://ava.unigrande.edu.br/avaunigrande/my/','_blank','noopener'),'ava-small');const next=events[0];const preview=button('',()=>{avaExpanded=!avaExpanded;render()},'ava-next');preview.innerHTML='<small>Próximo evento</small><strong>'+esc(next?title(next).replace(/^Início (da |das |de )?/i,'In. ')+' · '+new Date(next.date+'T12:00:00').toLocaleDateString('pt-BR',{day:'numeric',month:'short'}):'Nenhum evento próximo')+'</strong>';c.append(preview);const status=document.createElement('small');status.className='ava-status';status.textContent=[
  localStorage.getItem('avaSource'),
  localStorage.getItem('avaLast')?'Última importação '+localStorage.getItem('avaLast'):'Calendário não conectado',
  avaStatus,
  events.length+' eventos'
].filter(Boolean).join(' · ');c.append(status);if(avaExpanded){const details=document.createElement('div');details.className='ava-details';c.append(details);for(const r of events){const b=button('',()=>edit('reminder',r),'ava-event');b.innerHTML=folderGlyph('calendar',folderColors[0])+'<span><strong>'+esc(title(r))+'</strong><small>'+esc(reminderDate(r))+'</small></span>';details.append(b)}const foot=document.createElement('div');foot.className='ava-head';details.append(foot);add(foot,'⚙ Configurar',()=>{resetDialog();const h=document.createElement('h2');h.textContent='Calendário acadêmico';dlg.append(h);const p=document.createElement('p');p.textContent='Exporte o calendário .ics no AVA e importe aqui. Se tiver dificuldades, consulte o ChatGPT para orientação.';dlg.append(p);const f=document.createElement('input');f.type='file';f.accept='.ics,text/calendar';f.onchange=act(async()=>{if(!f.files[0])return;await importAva(await f.files[0].text());dlg.close();render();hikkiAlert(avaStatus)});f.hidden=true;dlg.append(f);add(dlg,'Importar calendário (.ics)',()=>f.click(),'primary');add(dlg,'Fechar',()=>dlg.close());dlg.showModal()},'ava-small')}}
function studyWeek(){
  const sessions=active('session');
  const days=Array.from({length:7},(_,i)=>shift(today(),i-6));
  const values=days.map(day=>sessions.filter(record=>record.date===day).reduce((sum,record)=>sum+(Number(record.minutes)||0),0));
  const total=values.reduce((sum,n)=>sum+n,0);
  const graph=tile(main,'<div class="section-head"><h2>Minha semana</h2><small>'+total+' min</small></div>','study-overview');
  const grid=document.createElement('div');
  grid.className='study-chart';
  for(const [index,day] of days.entries()){
    const cell=document.createElement('div');
    const bar=document.createElement('span');
    const minutes=values[index];
    bar.style.setProperty('--amount',Math.round(minutes/Math.max(1,...values)*100)+'%');
    bar.title=minutes+' min';
    const label=document.createElement('small');
    label.textContent=shortDate(day,{weekday:'short'}).slice(0,3);
    cell.setAttribute('aria-label',label.textContent+', '+minutes+' minutos');
    cell.append(bar,label);
    grid.append(cell);
  }
  graph.append(grid);
}
function openStudyUnit(record){
  unit=record.id;
  localStorage.setItem('lastStudyUnit',record.id);
  render();
}
function studyHistory(){
  settingsFrame('Meu aprendizado',()=>dlg.close());
  const sessions=active('session').sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  const total=sessions.reduce((sum,r)=>sum+(Number(r.minutes)||0),0);
  tile(dlg,'<div class="section-head"><h2>'+total+' min</h2><strong>'+sessions.length+' sessões</strong></div>','study-overview');
  for(const r of sessions){
    const row=button('',()=>{dlg.close();edit('session',r)},'settings-row');
    row.innerHTML=tabIcon(4)+'<span><strong>'+esc(title(r))+'</strong><small>'+
      esc((r.date?shortDate(r.date):'Sem data')+' · '+r.minutes+' min')+'</small></span>';
    dlg.append(row);
  }
  if(!sessions.length)tile(dlg,'<p>Nenhuma sessão registrada.</p>','study-overview');
}
function studyTimer(){
  if(!localStorage.getItem('studyStart'))localStorage.setItem('studyStart',Date.now());
  settingsFrame('Modo estudo',()=>dlg.close());
  dlg.dataset.editor='session';
  const timer=tile(dlg,'<div class="study-clock"><small>Tempo de estudo</small><strong id="studyElapsed"></strong></div>','study-timer-screen');
  const draw=()=>{
    const paused=Number(localStorage.getItem('studyPaused'));
    const controls=document.createElement('div');
    controls.className='row';
    timer.querySelector('.row')?.remove();
    add(controls,paused?'Retomar':'Pausar',()=>{
      if(paused){
        localStorage.setItem('studyStart',Number(localStorage.getItem('studyStart'))+Date.now()-paused);
        localStorage.removeItem('studyPaused');
      }else localStorage.setItem('studyPaused',Date.now());
      draw();
    });
    add(controls,'Finalizar',async()=>{
      const start=Number(localStorage.getItem('studyStart'));
      const end=Number(localStorage.getItem('studyPaused'))||Date.now();
      await save({id:uid(),type:'session',title:'Sessão de estudo',subjectId:subject,minutes:Math.max(0,Math.round((end-start)/60000)),date:today()});
      localStorage.removeItem('studyStart');
      localStorage.removeItem('studyPaused');
      dlg.close();
      render();
    },'primary');
    timer.append(controls);
    updateClock();
  };
  draw();
}
function study(){
  const course=get(subject),module=get(unit);
  if(!course){
    avaPanel();
    const recent=lastSubject();
    if(recent){
      const box=tile(main,'<div class="tile-label">'+tabIcon(4)+' Continue aprendendo</div><h2>'+esc(title(recent))+'</h2>','study-resume tone-4');
      const topics=subjectTopics(recent.id);
      box.append(progressMeter(topics.filter(r=>r.done).length,topics.length,'Conteúdos estudados'));
      add(box,'Continuar estudo ›',()=>enterStudy(recent),'tile-action');
    }
    studyWeek();
    sectionHeader(main,'Minhas matérias','+ Matéria',()=>edit('subject'));
    for(const record of active('subject')){
      const topics=subjectTopics(record.id);
      const c=tile(main,'','course-row');
      const open=button('',()=>{
        subject=record.id;
        localStorage.setItem('lastStudySubject',subject);
        render();
      },'course-open');
      open.innerHTML=folderGlyph(record.folderIcon||'book',record.folderColor)+'<span><strong>'+esc(title(record))+
        '</strong><small>'+topics.filter(r=>r.done).length+'/'+topics.length+' conteúdos estudados</small></span><span>›</span>';
      open.setAttribute('aria-label','Abrir '+title(record));
      c.append(open);
      const editButton=button('⋯',()=>edit('subject',record),'inline-overflow');
      editButton.setAttribute('aria-label','Editar '+title(record));
      c.append(editButton);
    }
    const actions=document.createElement('div');
    actions.className='study-tool-grid';
    for(const [label,action] of [
      [localStorage.getItem('studyStart')?'Retomar cronômetro':'Estudar agora',studyTimer],
      ['Registrar sessão',()=>edit('session')],['Flashcards',flashReview],['Histórico',studyHistory]
    ])add(actions,label,action);
    main.append(actions);
    return;
  }
  add(main,'‹ '+(module?title(course):'Minhas matérias'),()=>{if(module)unit='';else subject='';render()},'text-action');
  const contents=module?active('topic').filter(r=>r.parent===module.id):subjectTopics(course.id);
  const hero=tile(main,'<h2>'+esc(title(module||course))+'</h2>','course-hero tone-4');
  hero.append(progressMeter(contents.filter(x=>x.done).length,contents.length,'Conteúdos estudados'));
  if(!module){
    sectionHeader(main,'Unidades','+ Unidade',()=>edit('unit',{parent:course.id}));
    for(const record of active('unit').filter(x=>x.parent===course.id)){
      const topics=contents.filter(x=>x.parent===record.id);
      const c=tile(main,'','course-row');
      const open=button('',()=>openStudyUnit(record),'course-open');
      open.setAttribute('aria-label','Abrir '+title(record));
      open.innerHTML=tabIcon(4)+'<span><strong>'+esc(title(record))+'</strong><small>'+
        topics.filter(x=>x.done).length+'/'+topics.length+' conteúdos estudados</small></span><span>›</span>';
      c.append(open);
      const editButton=button('⋯',()=>edit('unit',record),'inline-overflow');
      editButton.setAttribute('aria-label','Editar '+title(record));
      c.append(editButton);
    }
  }else{
    sectionHeader(main,'Meus conteúdos','+ Conteúdo',()=>edit('topic',{parent:module.id}));
    for(const record of contents)topicCard(record);
    const actions=document.createElement('div');
    actions.className='study-tool-grid';
    add(actions,'Estudar agora',studyTimer);
    add(actions,'Lixeira da unidade',()=>unitTrash(module.id));
    main.append(actions);
  }
}
function flashReview(answered=false){
  const cards=active('flash');
  settingsFrame('Revisão',()=>dlg.close());
  dlg.dataset.editor='topic';
  if(!cards.length){
    tile(dlg,'<p>Nenhum flashcard criado.</p>','flash-card');
    return;
  }
  const index=review%cards.length;
  const record=cards[index];
  dlg.append(progressMeter(index+1,cards.length,'Flashcards'));
  const preview=tile(dlg,'<small>'+(answered?'Resposta':'Pergunta')+'</small><h2>'+
    esc(answered?record.body:title(record))+'</h2>','flash-card');
  add(preview,answered?'Mostrar pergunta':'Mostrar resposta',()=>flashReview(!answered),'tile-action');
  add(dlg,'Próximo',()=>{review++;flashReview()},'primary');
}
function globalSearch(){
  settingsFrame('Pesquisa global',()=>dlg.close());
  const input=document.createElement('input');
  input.placeholder='Pesquisar todos os registros';
  input.setAttribute('aria-label','Pesquisar todos os registros');
  dlg.append(input);
  const filter=document.createElement('div');
  const results=document.createElement('div');
  results.className='global-results';
  dlg.append(filter,results);
  const areas=[[],['note','folder'],['diary'],['reminder'],['subject','unit','topic','flash','session']];
  let scope=0;
  const update=()=>{
    filter.replaceChildren();
    segmented(filter,[[0,'Tudo'],...tabs.slice(1).map((label,i)=>[i+1,label])],scope,value=>{scope=value;update()});
    results.replaceChildren();
    if(!input.value.trim())return;
    const matchesQuery=rows.filter(r=>!r.deleted&&!hiddenByParent(r)&&recordVisible(r)&&!r.privateReminder&&matches(r,input.value));
    let count=0;
    for(const [j,kinds] of areas.entries()){
      if(!j||scope&&j!==scope)continue;
      const records=matchesQuery.filter(r=>kinds.includes(r.type));
      if(!records.length)continue;
      sectionHeader(results,tabs[j]);
      for(const r of records){
        const row=button('',()=>{dlg.close();edit(r.type,r)},'search-result');
        row.innerHTML=tabIcon(j)+'<span><strong>'+esc(title(r))+'</strong><small>'+
          esc(shortPreview(r.body,95))+'</small></span><span>›</span>';
        results.append(row);
        count++;
      }
    }
    if(!count)results.textContent='Nenhum registro encontrado.';
  };
  input.oninput=update;
  update();
  add(dlg,'Fechar',()=>dlg.close());
  input.focus();
}
let backupBusy=false;async function backup(verified=false){if(localStorage.getItem('pin')&&verified!==true){askAreaPin(()=>backup(true));return}if(backupBusy)return hikkiAlert('Já existe um backup em andamento.');backupBusy=true;try{const data=[];for(const r of rows){const attachments=[];for(const a of r.attachments||[]){const b=new Uint8Array(await a.blob.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));attachments.push({name:a.name,type:a.blob.type,data:btoa(s)})}data.push({...r,attachments});await new Promise(resolve=>setTimeout(resolve,0))}const blob=new Blob([packBackup(JSON.stringify({format:'hikki-notes',version:1,items:data}))],{type:'application/zip'});const name='hikki-backup-'+today()+'-'+Date.now()+'.zip';if(window.Capacitor?.isNativePlatform?.()){const plugin=window.Capacitor.Plugins.HikkiBackup;if(!plugin)throw Error('Seletor nativo indisponível (R45)');await plugin.begin();for(let offset=0;offset<blob.size;offset+=196608){const bytes=new Uint8Array(await blob.slice(offset,offset+196608).arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));await plugin.append({data:btoa(raw)});await new Promise(resolve=>setTimeout(resolve,0))}const result=await plugin.save({name});if(result?.bytes!==blob.size||blob.size<22)throw Error('Gravação não confirmada');localStorage.setItem('lastBackup',today());hikkiAlert('Backup salvo e verificado: '+name+' ('+result.bytes+' bytes)')}else{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);hikkiAlert('Download solicitado. Confira o arquivo na pasta de downloads.')}}catch(e){hikkiAlert('Não foi possível exportar o backup: '+(e.message||e))}finally{backupBusy=false}}async function restore(file,verified=false){if(!file||file.size===0)throw Error('Arquivo vazio (0 bytes). Gere um novo backup.');if(localStorage.getItem('pin')&&!verified){askAreaPin(()=>restore(file,true));return}const b=JSON.parse(await unpackBackup(file));if(b.format!=='hikki-notes'||b.version!==1||!Array.isArray(b.items))throw Error('Backup incompatível');const ids=new Set();const items=b.items.map(r=>{if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||!Object.hasOwn(types,r.type)|| (r.attachments!=null&&!Array.isArray(r.attachments)))throw Error('Registro inválido');ids.add(r.id);if(r.tags!=null&&(!Array.isArray(r.tags)||r.tags.some(tag=>typeof tag!=='string')))throw Error('Etiquetas inválidas');if(r.moodTags!=null&&(!Array.isArray(r.moodTags)||r.moodTags.some(tag=>typeof tag!=='string')))throw Error('Sentimentos inválidos');for(const k of ['title','body','category','date','time','tasks','parent','link','mood'])if(r[k]!=null&&typeof r[k]!=='string')throw Error('Campo inválido: '+k);return {...r,attachments:(r.attachments||[]).map(a=>{if(!a||typeof a.name!=='string'||typeof a.data!=='string'||typeof a.type!=='string')throw Error('Anexo inválido');return {name:a.name,blob:new Blob([Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))],{type:a.type})}})}});if(!await hikkiConfirm('Mesclar backup com os dados atuais? Registros com o mesmo ID serão substituídos.'))return;if(items.some(r=>r.privateReminder)&&!localStorage.getItem('pin'))return hikkiAlert('Configure um PIN antes de restaurar este backup com lembretes privados.');await write(items);dlg.close();render();hikkiAlert('Backup restaurado com sucesso: '+items.length+' registro(s).')}
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')}function lock(){clearCalendarUrls();privateView=false;areaGranted=false;locked=true;main.dataset.tab='0';dlg.close();$('#nav').replaceChildren();main.innerHTML='<h1>Hikki Notes</h1><p>Digite seu PIN</p>';const i=document.createElement('input');i.type='password';main.append(i);add(main,'Desbloquear',async()=>{if(await hash(i.value)===localStorage.getItem('pin')){grantPinSession();locked=false;render();openNotificationMatch()}else hikkiAlert('PIN incorreto')},'primary')}
function updateClock(){const e=$('#studyElapsed'),start=Number(localStorage.getItem('studyStart'));if(e&&start){const n=Math.max(0,Math.floor(((Number(localStorage.getItem('studyPaused'))||Date.now())-start)/1000));e.textContent=[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')}}setInterval(updateClock,1000);function notificationPayload(r){const linked=get(r.link);
const linkedArea=({note:1,diary:2,subject:4,unit:4,topic:4,flash:4})[linked?.type];
const visible=r.notificationPrivacy==='public'&&!r.privateReminder&&!areaNeedsPin(3)&&!areaNeedsPin(linkedArea)&&!pinAreas().includes('all');return [visible?(r.title||'Lembrete'):'Hikki Notes',{body:visible?(r.body||'Você tem um lembrete pendente.'):'Você tem um lembrete pendente. Abra o aplicativo para visualizar.',tag:r.id,icon:'./icon-192.png',timestamp:Date.now()}]}let checkingAlerts=false;async function checkAlerts(){if(nativeAlerts())return;if(!db||checkingAlerts||!localStorage.getItem('reminderAlerts')||!('Notification'in window)||Notification.permission!=='granted')return;checkingAlerts=true;try{const now=new Date();for(const r of rows.filter(r=>r.type==='reminder'&&!r.deleted&&(!r.id.startsWith('football-')||localStorage.getItem('hikkiTeamAuto')==='1'))){if(r.done||!r.date||!r.time)continue;const due=new Date(r.date+'T'+r.time);const key=r.date+'T'+r.time;if(!Number.isFinite(+due)||due>now||r.alerted===key)continue;const reg=await navigator.serviceWorker?.getRegistration();if(!reg)continue;const latest=get(r.id);if(!latest||latest.deleted||latest.done||latest.date+'T'+latest.time!==key)continue;await reg.showNotification(...notificationPayload(latest));const current=get(r.id);if(current&&!current.deleted&&current.date+'T'+current.time===key)await save({...current,alerted:key})}}catch(e){console.warn(e)}finally{checkingAlerts=false}}setInterval(checkAlerts,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkAlerts()});
function settingsFrame(title,back){
  resetDialog();
  dlg.classList.add('space-screen','settings-screen');
  const header=document.createElement('div');
  header.className='screen-head';
  const close=button('‹',back,'screen-back');
  dlg.oncancel=event=>{event.preventDefault();back()};
  close.setAttribute('aria-label','Voltar');
  const h=document.createElement('h2');
  h.textContent=title;
  header.append(close,h);
  dlg.append(header);
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0;
  return h;
}
let aboutCount=0,aboutAt=0;
function openAbout(){
  const now=Date.now();
  aboutCount=now-aboutAt>1800?1:aboutCount+1;
  aboutAt=now;
  if(aboutCount===3){
    aboutCount=0;
    localStorage.setItem('hikkiDev','1');
    developerPanel();
    return;
  }
  if(dlg.dataset.page==='about')return;
  settingsFrame('Sobre o Hikki Notes',settings);
  dlg.dataset.page='about';
  const tap=button('Sobre o Hikki Notes',openAbout,'about-tap');
  dlg.querySelector('.screen-head h2').replaceChildren(tap);
  const hero=tile(dlg,'<img src="./icon-192.png" alt=""><h2>Hikki Notes.</h2><p>'+
    esc(APP_VERSION+' · '+themes[currentTheme()][0]+' Edition')+'</p><small>Seu espaço, seu tempo.</small>','settings-brand');
  const detail=document.createElement('p');
  detail.textContent='Desenvolvido por Hikki Studio.';
  hero.append(detail);
}
function organizeSettings(){
  const nodes=[...dlg.children];
  const find=text=>nodes.find(node=>node.tagName==='BUTTON'&&node.textContent.includes(text));
  settingsFrame('Ajustes',()=>dlg.close());
  tile(dlg,'<img src="./icon-192.png" alt=""><div><strong>Hikki Notes</strong><small>'+
    esc(APP_VERSION+' · '+themes[currentTheme()][0]+' Edition')+'</small></div>','settings-brand');
  function group(label){
    const title=document.createElement('h3');
    title.textContent=label;
    dlg.append(title);
    const list=document.createElement('div');
    list.className='settings-group';
    dlg.append(list);
    return list;
  }
  function entry(group,title,description,icon,action){
    const row=button('',action,'settings-row');
    row.innerHTML=tabIcon(icon)+'<span class="settings-copy"><strong>'+esc(title)+'</strong><small>'+
      esc(description)+'</small></span><span aria-hidden="true">›</span>';
    group.append(row);
  }
  function page(title,...children){
    settingsFrame(title,settings);
    const list=group('Preferências');
    list.classList.add('settings-content');
    list.append(...children.filter(Boolean));
    return list;
  }
  const appearance=()=>{
    settingsFrame('Aparência',settings);
    const gallery=document.createElement('div');
    gallery.className='theme-gallery';
    for(const [id,[name,bg,card,accent]] of Object.entries(themes)){
      const choice=button('',()=>{
        localStorage.setItem('hikkiTheme',id);
        applyTheme();
        render();
        appearance();
        dlg.querySelector('[data-theme-choice="'+id+'"]')?.focus();
      },'theme-swatch');
      choice.dataset.themeChoice=id;
      choice.setAttribute('aria-pressed',String(currentTheme()===id));
      choice.style.cssText='--swatch-bg:'+bg+';--swatch-card:'+card+';--swatch-accent:'+accent;
      choice.innerHTML='<span class="swatch-preview"><strong>Hikki Notes</strong><i></i><i></i></span><strong>'+name+
        ' Edition</strong><small>'+(currentTheme()===id?'Selecionado':'Selecionar')+'</small>';
      gallery.append(choice);
    }
    dlg.append(gallery);
    const motion=find('animações');
    if(motion)add(dlg,motion.textContent,()=>{motion.click();appearance()},'settings-switch-action');
  };
  let list=group('Personalização');
  entry(list,'Aparência','Temas e animações',0,appearance);
  entry(list,'Tela inicial','Ordem e visibilidade dos cartões',0,()=>personalizeHome(true));
  list=group('Preferências');
  entry(list,'Notificações','Avisos e permissões',3,()=>{
    const content=page('Notificações',find('notificações'));
    showLocalAlertStatus(content);
  });
  entry(list,'Privacidade e segurança','PIN, áreas protegidas e bloqueio automático',2,()=>page('Privacidade e segurança',
    find('Configurar PIN'),find('Remover PIN'),find('Áreas protegidas'),find('Bloqueio automático')));
  entry(list,'Meu Time','Clube e preferências esportivas',3,()=>{dlg.close();teamSettings()});
  list=group('Dados e armazenamento');
  entry(list,'Backup e restauração','Exportar e importar registros',1,()=>{
    const file=nodes.find(node=>node.tagName==='INPUT');
    file.hidden=true;
    page('Backup e restauração',nodes.find(node=>node.tagName==='P'),find('Exportar backup'),
      button('Restaurar backup',()=>file.click()),file);
  });
  entry(list,'Armazenamento','Estimativa de uso, persistência e imagens',1,()=>page('Armazenamento',
    find('Consultar armazenamento'),find('Solicitar armazenamento'),find('redução de imagens')));
  entry(list,'Lixeira','Recuperar registros excluídos',1,()=>find('Lixeira').click());
  list=group('Aplicativo');
  if(!window.Capacitor?.isNativePlatform?.())entry(list,'Instalar aplicativo','Adicionar à tela inicial',0,installHikki);
  entry(list,'Verificar atualizações','Consultar a versão disponível',0,()=>find('Verificar atualizações').click());
  entry(list,'Sobre o Hikki Notes','Versão e créditos',0,openAbout);
  if(localStorage.getItem('hikkiDev')){
    list=group('Central do desenvolvedor');
    entry(list,'Testes de notificações','Permissões e avisos de teste',3,developerPanel);
    entry(list,'Diagnóstico esportivo','ESPN, monitor e Firebase',3,()=>{dlg.close();teamSettings()});
    entry(list,'Simulação esportiva','Partida fictícia e notificações locais',3,sportsSimulator);
    entry(list,'Desativar modo desenvolvedor','Recolher as ferramentas de teste',0,()=>{
      window.Capacitor?.Plugins?.HikkiSports?.setRemoteTest?.({enabled:false})?.catch(console.warn);
      localStorage.removeItem('hikkiDev');
      settings();
    });
  }
}
function trashPage(area=0){
  settingsFrame('Lixeira',settings);
  const typeByArea=[
    [],['note','folder'],['diary'],['reminder'],['subject','unit','topic','flash','session']
  ];
  segmented(dlg,[[0,'Todos'],...tabs.slice(1).map((label,i)=>[i+1,label])],area,trashPage);
  const deleted=rows.filter(r=>r.deleted&&recordVisible(r)&&(!area||typeByArea[area].includes(r.type)));
  const count=document.createElement('p');
  count.className='muted';
  count.textContent=deleted.length+' registro(s) nesta visualização';
  dlg.append(count);
  for(const record of deleted){
    const row=tile(dlg,'<small>'+esc(types[record.type]||'Registro')+'</small><h2>'+esc(title(record))+'</h2>','trash-record');
    add(row,'Restaurar',async()=>{
      if(hiddenByParent(record))return hikkiAlert('Restaure primeiro a pasta ou o registro que contém este item.');
      await save({...record,deleted:false});
      render();
      trashPage(area);
    },'tile-action');
  }
}
function settings(){if(locked)return;resetDialog();const h=document.createElement('h2');h.textContent='Ajustes';dlg.append(h);const version=document.createElement('small');version.textContent=themes[currentTheme()][0]+' Edition · '+APP_VERSION;dlg.append(version);add(dlg,'🌿 Forest Edition',()=>{localStorage.setItem('hikkiTheme','forest');applyTheme();dlg.close();render();settings()});add(dlg,'☾ Midnight Edition',()=>{localStorage.setItem('hikkiTheme','midnight');applyTheme();dlg.close();render();settings()});add(dlg,'↻ Verificar atualizações',async()=>{if(nativeAlerts())return hikkiAlert('Para atualizar a versão Android, instale o novo APK com a mesma assinatura. Faça um backup antes.');const reg=await navigator.serviceWorker?.getRegistration();if(!reg)return hikkiAlert('Atualização indisponível');await reg.update();if(reg.waiting){dlg.close();document.querySelector('#updateNotice')?.click()}else hikkiAlert(reg.installing?'Atualização em preparação. Aguarde o aviso.':'Nenhuma atualização pronta no momento.')});add(dlg,localStorage.getItem('noMotion')?'Ativar animações':'Desativar animações',()=>{if(localStorage.getItem('noMotion'))localStorage.removeItem('noMotion');else localStorage.setItem('noMotion','1');dlg.close();settings()});const p=document.createElement('p');p.textContent='Backup completo local (ZIP). Último backup: '+(localStorage.getItem('lastBackup')||'Nunca');dlg.append(p);add(dlg,'Exportar backup',backup,'primary');add(dlg,localStorage.getItem('reminderAlerts')?'Desativar notificações':'Ativar notificações',async()=>{if(localStorage.getItem('reminderAlerts'))localStorage.removeItem('reminderAlerts');else if(nativeAlerts()){if(!await nativePermission())return hikkiAlert('Permissão não concedida');localStorage.setItem('reminderAlerts','1')}else{if(!('Notification'in window))return hikkiAlert('Notificações indisponíveis neste navegador');if(await Notification.requestPermission()!=='granted')return hikkiAlert('Permissão não concedida');localStorage.setItem('reminderAlerts','1');await checkAlerts()}await syncNativeAlerts();dlg.close();settings()});add(dlg,'Consultar armazenamento',async()=>{const e=await navigator.storage?.estimate?.();if(!e)return hikkiAlert('Estimativa indisponível');const mb=n=>(n/1048576).toFixed(1)+' MB';hikkiAlert('Uso estimado: '+mb(e.usage||0)+'\nCota estimada: '+mb(e.quota||0)+'\nRegistros ativos: '+rows.filter(r=>!r.deleted).length+'\nNa lixeira: '+rows.filter(r=>r.deleted).length)});const i=document.createElement('input');i.type='file';i.accept='.zip,.json,application/zip,application/x-zip-compressed,application/json,application/octet-stream';i.onchange=act(async()=>{const file=i.files[0];i.value='';if(!file)return;await restore(file)});dlg.append(i);add(dlg,'Solicitar armazenamento persistente',async()=>hikkiAlert(await navigator.storage?.persist?.()?'Armazenamento persistente concedido':'Não concedido pelo navegador'));add(dlg,localStorage.getItem('compressImages')?'Desativar redução de imagens':'Ativar redução de imagens',()=>{if(localStorage.getItem('compressImages'))localStorage.removeItem('compressImages');else localStorage.setItem('compressImages','1');dlg.close();settings()});add(dlg,'Configurar PIN',pinSettings);if(localStorage.getItem('pin')){add(dlg,'Remover PIN',removePin);add(dlg,'Áreas protegidas',()=>askAreaPin(showPinAreas));add(dlg,'Bloqueio automático · '+pinMinutes()+' min',()=>askAreaPin(pinTimeoutSettings))}add(dlg,'Lixeira',()=>trashPage());add(dlg,'Fechar',()=>dlg.close());organizeSettings();if(!dlg.open)dlg.showModal()}
$('#settings').onclick=settings;(async()=>{try{const open=indexedDB.open('hikki-notes',1);open.onupgradeneeded=()=>open.result.createObjectStore('items',{keyPath:'id'});db=await req(open);await load();syncNativeAlerts().catch(console.warn);if(pinAreas().includes('all')&&!pinSession())lock();else render();if(window.Capacitor?.isNativePlatform?.()&&'serviceWorker'in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.unregister()));if(window.caches){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('hikki-1.0.')).map(k=>caches.delete(k))) }if(navigator.serviceWorker.controller){location.reload();return}}else if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{let requested=false;const offer=()=>{if(!reg.waiting||!navigator.serviceWorker.controller||document.querySelector('#updateNotice'))return;const b=button('Nova versão disponível · Atualizar agora',async()=>{if(dlg.open){hikkiAlert('Feche o editor e salve seus registros antes de atualizar.');return}if(!await hikkiConfirm('Atualizar o Hikki Notes agora? Seus registros serão preservados.'))return;requested=true;reg.waiting?.postMessage({type:'SKIP_WAITING'})});b.id='updateNotice';document.body.prepend(b)};navigator.serviceWorker.addEventListener('controllerchange',()=>{if(requested)location.reload()});const watch=()=>{reg.installing?.addEventListener('statechange',offer);offer()};watch();reg.addEventListener('updatefound',watch);const check=()=>{reg.update().then(offer).catch(()=>{})};check();document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});setInterval(()=>{if(!document.hidden)check()},300000)}).catch(console.error);checkAlerts();listenLocalNotification();openNotificationMatch();if(localStorage.getItem(avaKey))syncAva().catch(console.warn)}catch(e){main.textContent='Erro ao iniciar: '+e.message}})();

let hikkiInstallPrompt=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();hikkiInstallPrompt=e});window.addEventListener('appinstalled',()=>{hikkiInstallPrompt=null});async function installHikki(){if(window.matchMedia('(display-mode: standalone)').matches||navigator.standalone)return hikkiAlert('O Hikki Notes já está aberto como aplicativo.');if(hikkiInstallPrompt){const p=hikkiInstallPrompt;hikkiInstallPrompt=null;await p.prompt();await p.userChoice;return}hikkiAlert('No Chrome, abra o menu de três pontos e escolha Instalar aplicativo ou Adicionar à tela inicial. Se já instalou, abra pelo ícone do Hikki Notes.');}

let devTimer=null;
function permissionLabel(state){
  return ({granted:'autorizado',denied:'negado',prompt:'aguardando solicitação','prompt-with-rationale':'aguardando autorização',default:'aguardando solicitação'})[state]||'desconhecido';
}
function developerPanel(){if(!localStorage.getItem('hikkiDev'))return;settingsFrame('Modo desenvolvedor',settings);const status=document.createElement('p');status.className='muted';status.setAttribute('role','status');dlg.append(status);const report=async()=>{const p=nativeAlerts();if(p){try{const permission=await p.checkPermissions();const pending=await p.getPending();const exact=p.checkExactNotificationSetting?await p.checkExactNotificationSetting():null;status.textContent='Modo: Android nativo · Permissão: '+permissionLabel(permission.display)+' · Alarmes exatos: '+permissionLabel(exact?.exact_alarm)+' · Agendados: '+pending.notifications.length;return}catch(e){status.textContent='Falha no diagnóstico: '+e.message;return}}const reg=await navigator.serviceWorker?.getRegistration();status.textContent='Permissão: '+permissionLabel('Notification'in window?Notification.permission:null)+' · Service worker: '+(reg?.active?'ativo':'inativo')+' · Lembretes: '+(localStorage.getItem('reminderAlerts')?'ativados':'desativados')+' · Modo: '+(matchMedia('(display-mode: standalone)').matches?'app instalado':'navegador')};const log=document.createElement('p');log.setAttribute('role','status');log.className='dev-log';const send=async(priv)=>{try{if(nativeAlerts()){if(!await nativePermission())throw Error('Permissão não concedida');const [title,opts]=notificationPayload({title:'Lembrete de teste',body:'Aviso de teste',notificationPrivacy:priv?'private':'public'});await nativeAlerts().schedule({notifications:[{id:99,title,body:opts.body,smallIcon:'ic_stat_reminder',schedule:{at:new Date(Date.now()+1000)}}]});log.textContent='Teste nativo agendado.';return}if(!('Notification'in window))throw Error('API indisponível');if(Notification.permission!=='granted')throw Error('Autorize as notificações primeiro');const reg=await navigator.serviceWorker?.getRegistration();if(!reg?.active)throw Error('Service worker inativo');const payload=notificationPayload({id:'dev-test-'+Date.now(),title:'Lembrete de teste',body:'Este é um aviso de teste do Hikki Notes.',privacy:priv?'private':'public',notificationPrivacy:priv?'private':'public'});await reg.showNotification(payload[0],{...payload[1],tag:'hikki-dev-'+Date.now()});log.textContent='Solicitação aceita pelo navegador às '+new Date().toLocaleTimeString('pt-BR')+'. Confira a bandeja de notificações.'}catch(e){log.textContent='Falha: '+e.message}};add(dlg,'Solicitar permissão',async()=>{try{if(nativeAlerts()){await nativePermission();await report();return}if(!('Notification'in window))throw Error('API indisponível');await Notification.requestPermission();await report()}catch(e){log.textContent=e.message}});add(dlg,'Testar notificação pública',()=>send(false));add(dlg,'Testar notificação privada',()=>send(true));add(dlg,'Testar em 10 segundos',()=>{if(nativeAlerts()){(async()=>{
  if(!await nativePermission())throw Error('Permissão não concedida');
  await nativeAlerts().schedule({notifications:[{id:98,title:'Hikki Notes',body:'Teste nativo de 10 segundos',smallIcon:'ic_stat_general',schedule:{at:new Date(Date.now()+10000),allowWhileIdle:true}}]});
  log.textContent='Teste agendado. Alarmes inexatos podem atrasar.';
})().catch(e=>{log.textContent=e.message});return}clearTimeout(devTimer);log.textContent='Teste agendado para 10 segundos. O navegador pode suspender o temporizador em segundo plano.';devTimer=setTimeout(()=>{devTimer=null;send(false)},10000)});add(dlg,'Cancelar teste agendado',()=>{clearTimeout(devTimer);devTimer=null;nativeAlerts()?.cancel({notifications:[{id:98},{id:99}]}).catch(console.warn);log.textContent='Teste cancelado.'});if(nativeAlerts()?.changeExactNotificationSetting)add(dlg,'Configurar alarmes exatos',async()=>{await nativeAlerts().changeExactNotificationSetting();await report()});add(dlg,'Atualizar diagnóstico',report);add(dlg,'Copiar diagnóstico',async()=>{await report();await navigator.clipboard.writeText(APP_VERSION+' · '+new Date().toISOString()+'\n'+status.textContent);log.textContent='Diagnóstico copiado.'});dlg.append(log);add(dlg,'Voltar aos ajustes',()=>{dlg.close();settings()});report()}

function hikkiAlert(message){const d=document.createElement('dialog');d.className='hikki-message';const h=document.createElement('h2');h.textContent=String(message)==='PIN incorreto'?'PIN incorreto':'Hikki Notes';const p=document.createElement('p');p.textContent=String(message)==='PIN incorreto'?'Confira seu PIN e tente novamente.':String(message);const b=document.createElement('button');b.className='primary';b.textContent='Entendido';b.onclick=()=>d.close();d.append(h,p,b);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal()}

function notificationIcon(r){
  if(r.id?.startsWith('football-'))return 'ic_stat_sports';
  const type=get(r.link)?.type;
  if(type==='diary')return 'ic_stat_diary';
  if(['subject','unit','topic','flash','session'].includes(type)||r.source==='ava')return 'ic_stat_study';
  return 'ic_stat_reminder';
}
function nativeAlerts(){return window.Capacitor?.isNativePlatform?.()?window.Capacitor.Plugins.LocalNotifications:null}
async function nativePermission(){const p=nativeAlerts();if(!p)return false;return (await p.requestPermissions()).display==='granted'}
let nativeQueue=Promise.resolve();
function syncNativeAlerts(){
  nativeQueue=nativeQueue.catch(console.warn).then(async()=>{
    const plugin=nativeAlerts();
    if(!plugin)return;
    const allowed=localStorage.getItem('reminderAlerts')&&(await plugin.checkPermissions()).display==='granted';
    const exact=(await plugin.checkExactNotificationSetting?.())?.exact_alarm||'unknown';
    const auto=localStorage.getItem('hikkiTeamAuto')==='1';
    const now=Date.now();
    const pending=new Map((await plugin.getPending()).notifications.filter(n=>n.id>=100000&&n.id<2000000000).map(n=>[n.id,n]));
    const notifications=[];
    const used=new Set();
    if(allowed)for(const r of rows){
      if(r.type!=='reminder'||r.deleted||r.done||!r.date||!r.time)continue;
      const match=/^football-espn-(\d{1,24})$/.exec(r.id)?.[1];
      if(match&&!auto)continue;
      const at=new Date(r.date+'T'+r.time);
      if(!Number.isFinite(+at))continue;
      let id=100000+([...r.id].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,0)%1999800000);
      while(used.has(id))id++;
      used.add(id);
      const [title,opts]=notificationPayload(r);
      const smallIcon=notificationIcon(r);
      const old=pending.get(id);
      const extra={recordId:r.id,at:+at,smallIcon,exact,...(match?{matchId:match}:{})};
      if(old?.title===title&&old?.body===opts.body&&old.extra?.recordId===r.id&&old.extra?.at===+at&&
         old.extra?.smallIcon===smallIcon&&old.extra?.exact===exact){
        pending.delete(id);
        continue;
      }
      // Keep an already scheduled inexact notification eligible to fire after its target time.
      if(+at>now)notifications.push({id,title,body:opts.body,smallIcon,extra,schedule:{at,allowWhileIdle:true}});
    }
    if(pending.size)await plugin.cancel({notifications:[...pending.keys()].map(id=>({id}))});
    if(notifications.length)await plugin.schedule({notifications});
  });
  return nativeQueue;
}

async function showLocalAlertStatus(container){
  const plugin=nativeAlerts();
  if(!plugin)return;
  const text=document.createElement('p');
  text.className='muted';
  try{
    const permission=(await plugin.checkPermissions()).display;
    const exact=(await plugin.checkExactNotificationSetting?.())?.exact_alarm;
    text.textContent=(permission==='granted'?'Notificações autorizadas.':'Notificações aguardando autorização no Android.')+
      (exact==='denied'?' Alarmes exatos bloqueados. Lembretes podem atrasar.':exact==='granted'?' Alarmes exatos autorizados.':' Estado dos alarmes exatos desconhecido.');
    container.append(text);
    if(exact==='denied'&&plugin.changeExactNotificationSetting){
      add(container,'Configurar alarmes exatos',()=>plugin.changeExactNotificationSetting());
    }
  }catch{ text.textContent='Estado das notificações indisponível.';container.append(text) }
}

function pinSettings(){const old=localStorage.getItem('pin');const open=()=>{const d=document.createElement('dialog');d.className='hikki-message';const h=document.createElement('h2');h.textContent=old?'Mudar PIN':'Configurar PIN';d.append(h);const a=field('newPin','Novo PIN','','password'),b=field('repeatPin','Confirmar PIN','','password');d.append(a,b);add(d,'Salvar',async()=>{const v=a.querySelector('input').value;if(v.length<4||v!==b.querySelector('input').value)return hikkiAlert('Use pelo menos quatro caracteres e confirme o mesmo PIN.');localStorage.setItem('pin',await hash(v));grantPinSession();syncNativeAlerts().catch(console.warn);d.close();dlg.close();settings()},'primary');add(d,'Cancelar',()=>d.close());document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal()};if(old)askAreaPin(open);else open()}
function removePin(){askAreaPin(async()=>{if(!await hikkiConfirm('Remover a proteção por PIN?'))return;localStorage.removeItem('pin');localStorage.removeItem('pinSessionAt');localStorage.removeItem('pinAreas');syncNativeAlerts().catch(console.warn);dlg.close();settings()})}

var privateView=false,areaGranted=false;
function pinAreas(){if(!localStorage.getItem('pin'))return [];try{return JSON.parse(localStorage.getItem('pinAreas')||'["all"]')}catch{return ['all']}}
function areaNeedsPin(i){return pinAreas().includes(String(i))}
function recordVisible(r){if(r.privateReminder)return !locked&&tab===3&&privateView&&(!areaNeedsPin(3)||areaGranted);const i=({note:1,folder:1,diary:2,reminder:3,subject:4,unit:4,topic:4,flash:4,session:4})[r.type];return !areaNeedsPin(i)||(tab===i&&(areaGranted||pinSession()))}
function askAreaPin(done,required=false){const d=document.createElement('dialog');d.className='hikki-message';const h=document.createElement('h2');h.textContent='Área protegida';const i=document.createElement('input');i.type='password';i.placeholder='Digite seu PIN';d.append(h,i);add(d,'Desbloquear',async()=>{if(await hash(i.value)!==localStorage.getItem('pin'))return hikkiAlert('PIN incorreto');grantPinSession();d.close();await done()},'primary');if(!required)add(d,'Cancelar',()=>d.close());else d.addEventListener('cancel',e=>e.preventDefault());document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal()}
function areaGate(){clearCalendarUrls();main.replaceChildren();heading('Área protegida','Informe seu PIN para continuar.');add(main,'Desbloquear',()=>askAreaPin(()=>{areaGranted=true;render();openNotificationMatch()}),'primary');add(main,'Voltar ao início',()=>go(0))}
function showPinAreas(){resetDialog();const h=document.createElement('h2');h.textContent='Áreas protegidas';dlg.append(h);const fields=[];for(const [v,t] of [['all','Aplicativo inteiro'],['1','Notas'],['2','Diário'],['3','Lembretes'],['4','Estudos'],['private','Lembretes privados']]){const l=field(v,t,pinAreas().includes(v),'checkbox');l.className='pin-area-row';const input=l.querySelector('input');fields.push(input);input.onchange=()=>{if(input.checked){if(v==='all')fields.forEach(x=>{if(x!==input)x.checked=false});else fields[0].checked=false}};dlg.append(l)}add(dlg,'Salvar preferências',()=>{const values=fields.filter(i=>i.checked).map(i=>i.name);localStorage.setItem('pinAreas',JSON.stringify(values.includes('all')?['all']:values));syncNativeAlerts().catch(console.warn);areaGranted=false;privateView=false;dlg.close();go(0);if(values.includes('all')&&!pinSession())lock()},'primary');add(dlg,'Cancelar',()=>{dlg.close();settings()})}

let resumeProtected=false;
function pinMinutes(){const n=Number(localStorage.getItem('pinMinutes')??20);return [0,5,10,20,30,60].includes(n)?n:20}
function pinSession(){const t=Number(localStorage.getItem('pinSessionAt'));return !!localStorage.getItem('pin')&&pinMinutes()>0&&t>0&&Date.now()>=t&&Date.now()-t<pinMinutes()*60000}
function grantPinSession(){localStorage.setItem('pinSessionAt',String(Date.now()))}
function pinTimeoutSettings(){resetDialog();const h=document.createElement('h2');h.textContent='Bloqueio automático';dlg.append(h);const l=field('timeout','Tempo de inatividade',String(pinMinutes()),'select',[[0,'Imediatamente'],[5,'5 minutos'],[10,'10 minutos'],[20,'20 minutos'],[30,'30 minutos'],[60,'1 hora']]);dlg.append(l);add(dlg,'Salvar',()=>{localStorage.setItem('pinMinutes',l.querySelector('select').value);grantPinSession();dlg.close();settings()},'primary');add(dlg,'Cancelar',()=>{dlg.close();settings()})}
function expirePin(){if(!localStorage.getItem('pin')||locked||pinSession()||resumeProtected)return;const protectedNow=pinAreas().includes('all')||areaNeedsPin(tab)||privateView&&pinAreas().includes('private');if(!protectedNow){areaGranted=false;return}const wasPrivate=privateView;areaGranted=false;privateView=false;if(dlg.open){resumeProtected=true;document.documentElement.classList.add('privacy-cover');askAreaPin(()=>{resumeProtected=false;areaGranted=true;privateView=tab===3&&wasPrivate;document.documentElement.classList.remove('privacy-cover')},true)}else if(pinAreas().includes('all'))lock();else render()}
for(const event of ['pointerdown','keydown','touchstart'])document.addEventListener(event,()=>{if(pinSession()&&!document.hidden)grantPinSession()},true);
setInterval(()=>{if(!document.hidden&&pinMinutes()>0)expirePin()},15000);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(pinMinutes()===0){areaGranted=false;localStorage.removeItem('pinSessionAt')}if(localStorage.getItem('pin')&&(pinAreas().includes('all')||areaNeedsPin(tab)||privateView))document.documentElement.classList.add('privacy-cover')}else{document.documentElement.classList.remove('privacy-cover');if(!pinSession()){areaGranted=false;expirePin()}}});

function hikkiConfirm(message){return new Promise(resolve=>{const d=document.createElement('dialog');d.className='hikki-message';const h=document.createElement('h2');h.textContent='Confirmar ação';const p=document.createElement('p');p.textContent=message;d.append(h,p);let yes=false;add(d,'Confirmar',()=>{yes=true;d.close()},'primary');add(d,'Cancelar',()=>d.close());document.body.append(d);d.addEventListener('close',()=>{d.remove();resolve(yes)},{once:true});d.showModal()})}

function topicCard(r){const c=card('');c.classList.add('study-topic');const top=document.createElement('div');top.className='study-topic-top';c.append(top);const open=button(title(r),()=>edit('topic',r),'study-topic-title');top.append(open);const menu=document.createElement('details');menu.className='study-topic-menu';const summary=document.createElement('summary');summary.textContent='⋯';summary.setAttribute('aria-label','Opções do conteúdo');menu.append(summary);top.append(menu);const actions=document.createElement('div');actions.className='study-topic-actions';menu.append(actions);add(actions,r.done?'Marcar não estudado':'Marcar estudado',async()=>{await save({...get(r.id),done:!r.done,studyStatus:r.done?'new':'learned'});render()});add(actions,'Criar lembrete',()=>edit('reminder',{link:r.id,date:today(),title:title(r)}));add(actions,'Criar flashcard',()=>edit('flash',{parent:r.id}));add(actions,'Mover para lixeira',async()=>{if(await hikkiConfirm('Mover este conteúdo para a lixeira?')){await save({...get(r.id),deleted:true});render()}},'danger');const flashes=active('flash').filter(x=>x.parent===r.id);const meta=document.createElement('small');meta.textContent=(({new:'Não iniciado',studying:'Estudando',review:'Precisa de revisão',learned:'Aprendido'})[r.studyStatus]||(r.done?'Aprendido':'Não iniciado'))+' · '+flashes.length+' flashcard(s)';c.append(meta);if(flashes.length){const group=document.createElement('details');group.className='study-flash-group';const label=document.createElement('summary');label.textContent='Flashcards';group.append(label);flashes.forEach(x=>add(group,title(x),()=>edit('flash',x)));c.append(group)}}
function unitTrash(id){resetDialog();const h=document.createElement('h2');h.textContent='Lixeira da unidade';dlg.append(h);const items=rows.filter(r=>r.type==='topic'&&r.parent===id&&r.deleted&&recordVisible(r));if(!items.length){const p=document.createElement('p');p.textContent='Nenhum conteúdo na lixeira.';dlg.append(p)}for(const r of items)add(dlg,'Restaurar: '+title(r),async()=>{await save({...get(r.id),deleted:false});unitTrash(id);render()});add(dlg,'Fechar',()=>dlg.close());if(!dlg.open)dlg.showModal()}

function teamAutoTick(){if(document.hidden||locked||teamBusy||dlg.open||!document.querySelector('.team-panel')&&tab===3)return;const cache=teamCache(),now=Date.now();const live=tab===3&&teamExpanded&&(cache.games||[]).some(g=>g.status==='LIVE'||g.status==='NS'&&now>=Date.parse(g.date)-60000&&now<Date.parse(g.date)+3*3600000);const interval=live?60000:86400000;if(now-Math.max(cache.at||0,teamAttempt)<interval)return;teamSync(true).catch(e=>console.warn('Meu Time:',e.message))}setInterval(teamAutoTick,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){teamAutoTick();openNotificationMatch();syncNativeAlerts().catch(console.warn)}});

function sportsSimulator(){
 if(!localStorage.getItem('hikkiDev'))return;
 resetDialog();let h=0,a=0,state='pre';const heading=document.createElement('h2');heading.textContent='Simulação esportiva';dlg.append(heading);
 const info=document.createElement('p');info.textContent='TESTE LOCAL — não altera partidas, lembretes ou dados reais. Não utiliza Firebase.';dlg.append(info);
 const score=document.createElement('h2');score.className='card';dlg.append(score);
 const status=document.createElement('p');status.setAttribute('role','status');dlg.append(status);
 const controls=[];function refresh(){score.textContent='Palmeiras '+h+' × '+a+' Adversário · '+({pre:'Não iniciado',in:'Ao vivo',interval:'Intervalo',second:'Segundo tempo',post:'Encerrado'}[state]);for(const [b,valid] of controls)b.disabled=!valid()}
 async function notify(title){refresh();const body='Palmeiras '+h+' × '+a+' Adversário';const p=nativeAlerts();if(p){if(!await nativePermission())throw Error('Permissão negada');await p.schedule({notifications:[{id:97,smallIcon:'ic_stat_sports',title:'[TESTE] '+title,body,schedule:{at:new Date(Date.now()+15000),allowWhileIdle:true}}]});status.textContent='Aviso local agendado para 15 segundos. Você pode minimizar o app.'}else{const reg=await navigator.serviceWorker?.getRegistration();if(!reg||!('Notification' in window)||await Notification.requestPermission()!=='granted')throw Error('Notificações indisponíveis');await reg.showNotification('[TESTE] '+title,{body,tag:'sports-simulation'});status.textContent='Aviso local solicitado.'}}
 function control(label,valid,fn){const b=button(label,async()=>{if(!valid())return;await fn()});controls.push([b,valid]);dlg.append(b)}
 control('Iniciar partida',()=>state==='pre',async()=>{state='in';await notify('Começou a partida')});
 control('Gol do Palmeiras',()=>['in','second'].includes(state),async()=>{h++;await notify('GOOOOL DO VERDÃO!')});
 control('Gol do adversário',()=>['in','second'].includes(state),async()=>{a++;await notify('Gol do adversário')});
 control('Intervalo',()=>state==='in',async()=>{state='interval';await notify('Intervalo de jogo')});
 control('Segundo tempo',()=>state==='interval',async()=>{state='second';await notify('Começou o segundo tempo!')});
 control('Anular gol do Palmeiras',()=>['in','second'].includes(state)&&h>0,async()=>{h--;await notify('Placar corrigido')});
 control('Anular gol do adversário',()=>['in','second'].includes(state)&&a>0,async()=>{a--;await notify('Placar corrigido')});
 control('Encerrar partida',()=>['in','second'].includes(state),async()=>{state='post';await notify('Fim de jogo — '+(h>a?'vitória do Verdão!':h<a?'derrota do Verdão':'empate'))});
 add(dlg,'Reiniciar simulação',async()=>{if(nativeAlerts())await nativeAlerts().cancel({notifications:[{id:97}]});h=a=0;state='pre';status.textContent='';refresh()});
 const sports=window.Capacitor?.Plugins?.HikkiSports;
 if(sports?.setRemoteTest){
   const target=document.createElement('p');
   target.role='status';
   add(dlg,'Ativar teste remoto autenticado',async()=>{
     const result=await sports.setRemoteTest({enabled:true});
     target.textContent='Tópico temporário para envio autenticado no projeto Firebase hikki-notes: '+result.topic;
   });
   add(dlg,'Encerrar teste remoto',async()=>{
     await sports.setRemoteTest({enabled:false});
     target.textContent='Inscrição de teste encerrada.';
   });
   dlg.append(target);
 }
 add(dlg,'Voltar',()=>{dlg.close();settings()});refresh();if(!dlg.open)dlg.showModal();
}

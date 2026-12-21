'use strict';

const APP_VERSION='2.0.0-rc.3';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dialog');const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const date=d=>{d=new Date(d??Date.now());return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};const today=()=>date();const uid=()=>crypto.randomUUID();let db,rows=[],tab=0,day=today(),month=new Date(),query='',folder='',subject='',unit='',review=0,locked=false,favoritesOnly=false;const tabs=['Início','Notas','Diário','Lembretes','Estudos'],icons=['<path d="M3 10 12 3l9 7v11h-6v-7H9v7H3z"/>','<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 3v18M12 8h5m-5 4h5"/>','<path d="M12 5v16M12 5C8 2 4 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-2-1-6-2-10 1z"/>','<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9M10 21h4"/>','<path d="m2 9 10-5 10 5-10 5zM6 11v6c4 3 8 3 12 0v-6M22 9v7"/>'];const types={note:'Anotação',diary:'Registro',reminder:'Lembrete',college:'Faculdade',material:'Material',assessment:'Avaliação',subject:'Matéria',unit:'Unidade',topic:'Conteúdo',flash:'Flashcard',folder:'Pasta',session:'Sessão',noteLabel:'Etiqueta',diaryFeeling:'Sentimento'};const active=t=>rows.filter(r=>r.type===t&&!r.deleted&&!hiddenByParent(r)&&recordVisible(r));function hiddenByParent(r){const seen=new Set([r.id]);while(r.parent){if(seen.has(r.parent))return true;seen.add(r.parent);r=get(r.parent);if(!r||r.deleted)return true}return false};const get=id=>rows.find(r=>r.id===id);const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});async function load(){rows=await req(db.transaction('items').objectStore('items').getAll())}async function write(items){await new Promise((ok,no)=>{const tx=db.transaction('items','readwrite');items.forEach(r=>tx.objectStore('items').put(r));tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error)});await load();syncNativeAlerts().catch(console.warn)}async function save(r){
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
}function act(fn){return async()=>{try{await fn()}catch(e){hikkiAlert('Não foi possível concluir: '+e.message)}}}let dialogUrls=[];function clearDialogUrls(){dialogUrls.forEach(u=>URL.revokeObjectURL(u));dialogUrls=[]}function resetDialog(){dlg.classList.remove('settings-screen','space-editor','space-screen','note-sheet','notes-editor','notes-folder-editor','notes-reminder-editor','diary-screen','diary-reader','diary-editor','reminder-screen','study-screen','home-dialog','global-search-screen','sport-screen','sport-simulation','app-settings');delete dlg.dataset.editor;delete dlg.dataset.page;delete dlg.dataset.noteKind;clearDialogUrls();dlg.oncancel=null;dlg.replaceChildren()}dlg.addEventListener('close',()=>{if(!dlg.open)clearDialogUrls()});function button(t,fn,cls=''){const b=document.createElement('button');b.type='button';b.textContent=t;b.className=cls;b.onclick=act(fn);return b}function add(el,t,fn,cls){el.append(button(t,fn,cls))}function section(t){const h=document.createElement('h2');h.textContent=t;main.append(h)}function card(html=''){const c=document.createElement('div');c.className='card';c.innerHTML=html;main.append(c);return c}function heading(t,s=''){main.innerHTML=`<h1>${esc(t)}</h1><p class="muted">${esc(s)}</p>`}let tabMotion;function go(i){if(i!==2)diarySearch=false;privateView=false;teamExpanded=false;areaGranted=pinSession();const previous=tab;tabMotion?.cancel();tab=i;query='';folder='';subject='';unit='';render();if(previous===i)return;window.scrollTo(0,0);if(!localStorage.getItem('noMotion')&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&main.animate){const direction=i>previous?1:-1;tabMotion=main.animate([{transform:'translateX('+(direction*48)+'px)',opacity:.45},{transform:'translateX(0)',opacity:1}],{duration:260,easing:'cubic-bezier(.22,.7,.25,1)'});}}function search(){const i=document.createElement('input');i.placeholder='Pesquisar';i.value=query;i.oninput=()=>{query=i.value;render();const n=main.querySelector('input');n.focus();n.setSelectionRange(query.length,query.length)};main.append(i)}const normalizeSearch=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();function matches(r,q){const hay=normalizeSearch([r.title,r.body,r.category,r.tasks,r.mood,r.date,...(r.tags||[]),...(r.moodTags||[])].join(' '));return normalizeSearch(q).trim().split(/\s+/).every(t=>hay.includes(t))}function match(r){return matches(r,query)}function title(r){return r.title||types[r.type]||'Sem título'}function formatted(text){return esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>').replace(/\n/g,'<br>')}function shortPreview(text,limit){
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
function openDiary(d){diaryEditor(diaryEntries(d)[0]||{date:d})}
function upcoming(r){return !r.done&&!!r.date&&!isOverdue(r)}
function item(r){const c=card(`<strong>${esc(title(r))}</strong><p class="muted">${formatted(shortPreview(r.body,160))}</p><small>${esc(r.type==='diary'?[r.date,...new Set([r.mood,...(r.moodTags||[])].filter(Boolean))].join(' · '):r.category||r.date||'')}</small>`);const a=document.createElement('div');a.className='row';c.append(a);add(a,'Abrir',()=>edit(r.type,r));if(['note','diary','topic','subject'].includes(r.type)){add(a,'+ Lembrete',()=>edit('reminder',{link:r.id,date:today(),title:title(r)}));const related=active('reminder').filter(x=>!x.privateReminder&&x.link===r.id);if(related.length)add(a,'Lembretes ('+related.length+')',()=>{resetDialog();related.forEach(x=>add(dlg,title(x),()=>{dlg.close();edit('reminder',x)}));add(dlg,'Fechar',()=>dlg.close());dlg.showModal()})}if(r.type==='note'&&r.tasks){const list=document.createElement('div');r.tasks.split('\n').filter(Boolean).forEach((line,i)=>{const label=document.createElement('label'),cb=document.createElement('input');cb.type='checkbox';cb.className='check';cb.checked=/^\[x\]/i.test(line);label.append(cb,document.createTextNode(' '+line.replace(/^\[[ x]\]\s*/i,'')));cb.onchange=act(async()=>{const latest=get(r.id);const lines=latest.tasks.split('\n').filter(Boolean);lines[i]=(cb.checked?'[x] ':'[ ] ')+lines[i].replace(/^\[[ x]\]\s*/i,'');await save({...latest,tasks:lines.join('\n')});render()});list.append(label)});c.append(list)}if(r.type==='reminder'){const meta=document.createElement('p');meta.className='muted';meta.textContent=[r.date,r.time,r.notificationPrivacy==='public'?'Notificação pública':'Notificação privada',({high:'Prioridade alta',normal:'Prioridade normal',low:'Prioridade baixa'})[r.priority],r.link&&get(r.link)&&recordVisible(get(r.link))&&!hiddenByParent(get(r.link))&&!get(r.link).deleted?'Vinculado: '+title(get(r.link)):''].filter(Boolean).join(' · ');c.append(meta);if(r.link&&get(r.link)&&recordVisible(get(r.link))&&!get(r.link).deleted&&!hiddenByParent(get(r.link)))add(a,'Abrir vínculo',()=>{const x=get(r.link);edit(x.type,x)});}if(r.type==='reminder'&&r.done)add(a,'Reabrir',async()=>{if(r.repeat&&r.repeat!=='none'&&!await hikkiConfirm('A próxima ocorrência continuará existindo. Reabrir esta?'))return;await save({...r,done:false,completed:null,alerted:null});render()});if(r.type==='reminder'&&!r.done){add(a,'Concluir',()=>complete(r));add(a,'Adiar 1 dia',async()=>{await save({...r,date:shift(r.date,1)});render()})}return c}function isOverdue(r){return !!r.date&&(r.date<today()||(r.date===today()&&!!r.time&&new Date(r.date+'T'+r.time)<new Date()))}function shift(d,n){const x=new Date((d||today())+'T12:00:00');x.setDate(x.getDate()+n);return date(x)}function nextReminderOccurrence(r){
  const day=r.date||today();
  if(r.repeat==='annual'){
    const anchor=r.annualAnchor||day.slice(5);
    const [month,number]=anchor.split('-').map(Number);
    const year=Number(day.slice(0,4))+1;
    const last=new Date(year,month,0).getDate();
    return {date:date(new Date(year,month-1,Math.min(number,last),12)),annualAnchor:anchor};
  }
  if(r.repeat==='monthly'){
    const month=new Date(day+'T12:00:00');
    const monthlyDay=r.monthlyDay||month.getDate();
    month.setDate(1);
    month.setMonth(month.getMonth()+1);
    const last=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
    month.setDate(Math.min(monthlyDay,last));
    return {date:date(month),monthlyDay};
  }
  const days=r.repeat==='custom'?Math.max(1,Math.min(365,Math.floor(Number(r.interval)||1))):r.repeat==='weekly'?7:1;
  return {date:shift(day,days)};
}
const completing=new Set();
async function complete(r){
  const id=r.id;
  if(completing.has(id))return;
  completing.add(id);
  try{
    r=get(id);
    if(!r||r.done||r.deleted)return;
    const completed={...r,done:true,completed:Date.now()};
    const changes=[completed];
    if(r.repeat&&r.repeat!=='none'&&!r.nextOccurrence){
      const next=nextReminderOccurrence(r);
      completed.monthlyDay=next.monthlyDay??r.monthlyDay;
      completed.annualAnchor=next.annualAnchor??r.annualAnchor;
      completed.nextOccurrence=uid();
      changes.push({...r,...next,id:completed.nextOccurrence,nextOccurrence:null,done:false,completed:null,alerted:null});
    }
    await write(changes);
    render();
  }finally{completing.delete(id)}
}
let calendarUrls=[];function clearCalendarUrls(){calendarUrls.forEach(u=>URL.revokeObjectURL(u));calendarUrls=[]}
const themes={
  forest:['Forest','#12272d','#203940','#a5dbc5'],
  midnight:['Midnight','#191522','#30273e','#d0b7f5'],
  ocean:['Ocean','#101e30','#203751','#a5cfff'],
  ember:['Ember','#261918','#442c26','#ffbc9c'],
  sakura:['Sakura','#271a29','#442d42','#fac1df'],
  monochrome:['Monochrome','#191a1b','#2d3032','#e1e4e6'],
  harmony:['Harmony','#11171e','#283542','#c3d5e7'],
  custom:['Custom','#19232e','#243445','#b8d8fb']
};
const customThemeKey='hikkiCustomTheme';
const customDefaults={background:'#19232e',surface:'#243445',accent:'#b8d8fb'};
function normalizeCustomTheme(value){
  return Object.fromEntries(Object.entries(customDefaults).map(([key,fallback])=>{
    const color=value?.[key];
    return [key,typeof color==='string'&&/^#[\da-f]{6}$/i.test(color)?color.toLowerCase():fallback];
  }));
}
function readCustomTheme(){
  try{return normalizeCustomTheme(JSON.parse(localStorage.getItem(customThemeKey)||'null'))}
  catch{return {...customDefaults}}
}
function colorLuminance(color){
  const [r,g,b]=color.slice(1).match(/../g).map(pair=>{
    const value=parseInt(pair,16)/255;
    return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b;
}
function colorContrast(a,b){
  const values=[colorLuminance(a),colorLuminance(b)].sort((x,y)=>y-x);
  return (values[0]+0.05)/(values[1]+0.05);
}
function customThemeValid(palette){
  const text='#f2f6fb';
  return [palette.background,palette.surface].every(color=>colorContrast(text,color)>=4.5&&colorContrast(palette.accent,color)>=4.5);
}
function activeCustomTheme(){
  const colors=readCustomTheme();
  return customThemeValid(colors)?colors:customDefaults;
}
function customThemeEditor(back){
  settingsFrame('Custom Edition',back);
  dlg.classList.add('app-settings');
  const form=document.createElement('form');
  form.className='custom-theme-form';
  const heading=document.createElement('p');
  heading.textContent='Escolha duas superfícies escuras e um destaque com contraste suficiente.';
  form.append(heading);
  const original=activeCustomTheme();
  for(const [key,label] of [['background','Fundo'],['surface','Superfícies'],['accent','Destaque']]){
    form.append(field(key,label,original[key],'color'));
  }
  const preview=tile(form,'<small>PRÉVIA</small><strong>Bom dia.</strong><p>Seu espaço, seu tempo.</p><span>Meu diário</span>','custom-theme-preview');
  const result=document.createElement('p');
  result.setAttribute('role','status');
  const saveButton=document.createElement('button');
  saveButton.type='submit';saveButton.className='primary';saveButton.textContent='Salvar e aplicar';
  form.append(result,saveButton);
  const colors=()=>normalizeCustomTheme(Object.fromEntries(new FormData(form)));
  const draw=()=>{
    const palette=colors();
    for(const [key,value] of Object.entries(palette))preview.style.setProperty('--demo-'+key,value);
    const valid=customThemeValid(palette);
    result.textContent=valid?'Contraste adequado para texto e destaques.':'Escolha superfícies mais escuras ou um destaque mais claro.';
    saveButton.disabled=!valid;
  };
  form.oninput=draw;
  form.onsubmit=event=>{
    event.preventDefault();
    if(!customThemeValid(colors()))return;
    localStorage.setItem(customThemeKey,JSON.stringify(colors()));
    localStorage.setItem('hikkiTheme','custom');
    applyTheme();render();back();
  };
  add(form,'Restaurar cores iniciais',()=>{
    for(const [key,color] of Object.entries(customDefaults))form.elements[key].value=color;
    draw();
  });
  dlg.append(form);draw();
}
function currentTheme(){const theme=localStorage.getItem('hikkiTheme');return Object.hasOwn(themes,theme)?theme:'forest'}
function applyTheme(){
  const theme=currentTheme();
  const root=document.documentElement;
  root.dataset.theme=theme;
  const custom=activeCustomTheme();
  for(const [key,value] of Object.entries(custom))root.style.setProperty('--custom-'+key,value);
  document.querySelector('meta[name=theme-color]').content=theme==='custom'?custom.background:themes[theme][1];
  const h=document.querySelector('#brand');
  if(h)h.title=themes[theme][0]+' Edition';
}
applyTheme();

const homeSections={
  quick:'Acesso rápido',appointments:'Próximos compromissos',diary:'Diário de hoje',
  study:'Continue aprendendo',notes:'Notas recentes',team:'Meu Time',favorites:'Notas favoritas',
  studySummary:'Resumo de estudos',pending:'Lembretes pendentes'
};
const homeModules=Object.keys(homeSections);
const homeQuick={
  note:[1,'Nova nota',()=>homeAction(1,noteCreation)],
  diary:[2,'Diário',()=>homeAction(2,()=>{
    const entry=diaryEntries(today())[0];
    if(entry)diaryReader(entry.id);else openDiary(today());
  })],
  reminder:[3,'Lembrete',()=>homeAction(3,()=>newReminder(today()))],
  study:[4,'Estudar',()=>homeAction(4,studyTimer)],
  flash:[4,'Flashcards',()=>homeAction(4,()=>studyFlashcards())],
  calendar:[3,'Calendário',()=>homeAppointments()],
  favorites:[1,'Favoritos',()=>homeNotes(true)],
  team:[3,'Meu Time',()=>homeTeamAction()]
};
const homePreferenceKey='hikkiHomeLayout';
const homeDefaults=()=>({order:[...homeModules],hidden:homeModules.slice(6),quick:Object.keys(homeQuick).slice(0,4)});
function normalizeHome(stored){
  const defaults=homeDefaults();
  const valid=(value,keys,fallback)=>Array.isArray(value)?[...new Set(value.filter(id=>keys.includes(id)))]:fallback;
  return {
    order:[...new Set([...valid(stored?.order,homeModules,[]),...defaults.order])],
    hidden:valid(stored?.hidden,homeModules,defaults.hidden),
    quick:valid(stored?.quick,Object.keys(homeQuick),defaults.quick).slice(0,4)
  };
}
function homePreferences(){
  let stored;
  try{stored=JSON.parse(localStorage.getItem(homePreferenceKey))}catch{}
  return normalizeHome(stored);
}
function homeAction(area,run){
  go(area);
  if(areaNeedsPin(area)&&!areaGranted&&!pinSession()){
    askAreaPin(()=>{areaGranted=true;render();run()});
    return;
  }
  run();
}
function homeNotes(favorites){
  homeAction(1,()=>{notesFilter=favorites?'Favoritos':'Recentes';noteTag='';render()});
}
function homeAppointments(pending=false){
  homeAction(3,()=>{
    if(pending)setReminderFilter('Pendentes');
    else{
      reminderMode='calendar';reminderMonth=new Date();reminderDay=today();render();
    }
  });
}
function personalizeHome(back=false,showQuick=false){
  let draft=homePreferences();
  let baseline=JSON.stringify(draft);
  const leave=async()=>{
    if(JSON.stringify(draft)!==baseline&&!await hikkiConfirm('Descartar as alterações da organização?'))return;
    if(back)settings();else dlg.close();
  };
  settingsFrame(back?'Tela inicial':'Personalizar início',leave);
  dlg.classList.add('home-dialog');
  const form=document.createElement('div');
  form.className='home-config';
  dlg.append(form);
  const draw=()=>{
    form.replaceChildren();
    const list=document.createElement('div');
    list.className='home-config-list';
    const symbols=[0,3,2,4,1,3,1,4,3];
    for(const [index,key] of draft.order.entries()){
      const row=document.createElement('div');
      row.className='home-config-row';
      const label=field('home-'+key,homeSections[key],!draft.hidden.includes(key),'checkbox');
      label.insertAdjacentHTML('afterbegin',tabIcon(symbols[homeModules.indexOf(key)]));
      label.querySelector('input').onchange=event=>{
        draft.hidden=draft.hidden.filter(id=>id!==key);
        if(!event.target.checked)draft.hidden.push(key);
        drawPreview();
      };
      row.append(label);
      appendMoves(row,draft.order,index,key,homeSections[key]);
      list.append(row);
    }
    const preview=document.createElement('ol');
    preview.className='home-order-preview';
    const drawPreview=()=>{
      preview.replaceChildren(...draft.order.filter(key=>!draft.hidden.includes(key)).map(key=>{
        const li=document.createElement('li');li.textContent=homeSections[key];return li;
      }));
      if(!preview.children.length){const li=document.createElement('li');li.textContent='Nenhum módulo visível.';preview.append(li)}
    };
    const quick=document.createElement('details');
    quick.open=showQuick;
    quick.innerHTML='<summary>Atalhos do acesso rápido</summary><p>Escolha até quatro atalhos e ajuste sua ordem.</p>';
    for(const key of [...draft.quick,...Object.keys(homeQuick).filter(id=>!draft.quick.includes(id))]){
      const index=draft.quick.indexOf(key);
      const row=document.createElement('div');
      row.className='home-config-row';
      const label=field('quick-'+key,homeQuick[key][1],index>=0,'checkbox');
      const input=label.querySelector('input');
      input.disabled=index<0&&draft.quick.length===4;
      input.onchange=()=>{
        showQuick=true;
        draft.quick=input.checked?[...draft.quick,key]:draft.quick.filter(item=>item!==key);
        draw();
        form.querySelector('[name="quick-'+key+'"]')?.focus();
      };
      row.append(label);
      if(index>=0)appendMoves(row,draft.quick,index,key,'atalho '+homeQuick[key][1],true);
      quick.append(row);
    }
    function appendMoves(row,order,index,key,label,isQuick=false){
      for(const [step,caption] of [[-1,'Subir'],[1,'Descer']]){
        const move=button(step<0?'↑':'↓',()=>{
          [order[index],order[index+step]]=[order[index+step],order[index]];
          showQuick=isQuick||quick.open;
          draw();
          form.querySelector('[data-home-move="'+(isQuick?'quick-':'')+key+'-'+step+'"]')?.focus();
        });
        move.disabled=!order[index+step];
        move.dataset.homeMove=(isQuick?'quick-':'')+key+'-'+step;
        move.setAttribute('aria-label',caption+' '+label);
        row.append(move);
      }
    }
    form.append(list,quick);
    sectionHeader(form,'Prévia da organização');
    drawPreview();
    form.append(preview);
    add(form,'Salvar organização',()=>{
      localStorage.setItem(homePreferenceKey,JSON.stringify(draft));
      baseline=JSON.stringify(draft);
      render();
      if(back)settings();else dlg.close();
    },'primary');
    add(form,'Restaurar padrão',()=>{draft=homeDefaults();draw()});
  };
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
  const subjects=studyItems('subject');
  return subjects.find(r=>r.id===localStorage.getItem('lastStudySubject'))||
    subjects.sort((a,b)=>(b.updated||0)-(a.updated||0))[0];
}
function enterStudy(record){
  go(4);
  if(!record||!recordVisible(record))return;
  subject=record.id;
  const remembered=rememberedUnit(record);
  if(remembered){openStudyUnit(remembered);return}
  render();
}
function openTeam(){
  homeAction(3,()=>{
    teamExpanded=true;
    render();
    main.querySelector('.team-panel')?.scrollIntoView({block:'start'});
  });
}
const homeSun={
  morning:'<path d="M3 19h18M5 15h14M8 15a4 4 0 0 1 8 0m-4-11v5m-5.5.5L5 8m12.5 1.5L19 8"/>',
  day:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  night:'<path d="M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Zm-2-11v6m-3-3h6"/>'
};
function homeGreeting(now=new Date()){
  const hour=now.getHours();
  return hour>=5&&hour<12?['Bom dia','morning']:hour>=12&&hour<18?['Boa tarde','day']:['Boa noite','night'];
}
function homeUpdateGreeting(now=new Date()){
  const hero=main.querySelector('.home-greeting-new');
  if(!hero)return;
  const [message,light]=homeGreeting(now);
  const stamp=date(now)+'-'+light;
  if(hero.dataset.stamp===stamp)return;
  hero.dataset.stamp=stamp;
  hero.innerHTML='<div><p>'+esc(now.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'}))+
    '</p><h1>'+message+'.</h1><small>Seu espaço, seu tempo.</small></div><span class="home-light" data-light="'+light+'">'+
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+homeSun[light]+'</svg></span>';
}
function homeTeamInfo(){
  const cache=teamCache();
  const id=localStorage.getItem('hikkiEspnTeamId');
  if(!id)return null;
  if(String(cache.team?.id)===id&&cache.team.name)return cache.team;
  for(const game of cache.games||[]){
    if(String(game.homeId)===id)return {name:game.home,crest:game.homeLogo};
    if(String(game.awayId)===id)return {name:game.away,crest:game.awayLogo};
  }
  return null;
}
function homeTeamAction(){
  if(localStorage.getItem('hikkiEspnTeamId'))openTeam();
  else homeAction(3,teamSettings);
}
function homeEvents(){
  if(areaNeedsPin(3))return [];
  const reminders=active('reminder').filter(upcoming);
  const games=(teamCache().games||[]).filter(g=>g.status==='NS'&&Date.parse(g.date)>Date.now()&&/^espn-\d+$/.test(g.id));
  const gamesById=new Map(games.map(g=>['football-'+g.id,g]));
  return [
    ...reminders.filter(r=>!gamesById.has(r.id)).map(r=>({id:r.id,date:r.date,time:r.time,
      title:title(r),meta:(r.source==='ava'?'Faculdade':'Lembrete')+' · '+(r.source==='ava'?academicDate(r):reminderDate(r)),
      tone:r.source==='ava'?4:r.id.startsWith('football-')?5:3,open:()=>homeAction(3,()=>edit('reminder',r))})),
    ...[...gamesById.values()].map(g=>{
      const when=new Date(g.date);
      const time=when.toTimeString().slice(0,5);
      return {id:g.id,date:date(when),time,title:g.home+' × '+g.away,meta:'Meu Time · '+time,tone:5,
        open:()=>homeAction(3,()=>{pendingMatch=g.id.slice(5);openNotificationMatch()})};
    })
  ].sort((a,b)=>reminderOrder(a,b));
}
function homeProtected(area,index,label){
  if(!areaNeedsPin(index))return false;
  const box=tile(area,'<p>Conteúdo protegido por PIN.</p>','home-empty');
  add(box,label,()=>homeAction(index,()=>{}),'tile-action');
  return true;
}
function homeView(){
  main.replaceChildren();
  const hero=document.createElement('section');
  hero.className='home-greeting-new';
  main.append(hero);
  homeUpdateGreeting();
  const toolbar=document.createElement('div');
  toolbar.className='home-toolbar';
  add(toolbar,'⌕  Pesquisar no seu espaço…',()=>globalSearch(),'home-search');
  add(toolbar,'Personalizar início',()=>personalizeHome(),'home-personalize');
  main.append(toolbar);
  const prefs=homePreferences();
  for(const key of prefs.order){
    if(prefs.hidden.includes(key))continue;
    const area=document.createElement('section');
    area.className='home-section home-section-'+key;
    main.append(area);
    homeRenderers[key](area,prefs);
  }
}
const homeRenderers={
  quick(area,prefs){
    sectionHeader(area,homeSections.quick,'Editar atalhos',()=>personalizeHome(false,true));
    const grid=document.createElement('div');
    grid.className='quick-grid home-shortcuts';
    for(const key of prefs.quick){
      const [index,label,run]=homeQuick[key];
      const item=button('',run,'quick-action tone-'+index);
      item.innerHTML='<span>'+tabIcon(index)+'</span>'+label;
      grid.append(item);
    }
    if(!prefs.quick.length)tile(area,'<p>Nenhum atalho selecionado.</p>','home-empty');
    else area.append(grid);
  },
  appointments(area){
    sectionHeader(area,homeSections.appointments,'Ver todos',()=>homeAppointments());
    if(homeProtected(area,3,'Abrir lembretes'))return;
    const events=homeEvents().slice(0,3);
    for(const event of events){
      const row=button('',event.open,'home-event tone-'+event.tone);
      row.innerHTML='<span class="home-date-chip"><strong>'+esc(event.date.slice(-2))+'</strong><small>'+
        esc(shortDate(event.date,{month:'short'}).replace('.',''))+'</small></span><span><strong>'+esc(event.title)+
        '</strong><small>'+esc(event.meta)+'</small></span><span aria-hidden="true">›</span>';
      area.append(row);
    }
    if(!events.length)tile(area,'<p>Nenhum compromisso agendado.</p>','home-empty');
  },
  pending(area){
    sectionHeader(area,homeSections.pending,'Ver todos',()=>homeAppointments(true));
    if(homeProtected(area,3,'Abrir lembretes'))return;
    const count=active('reminder').filter(r=>!r.done&&!r.id.startsWith('football-')).length;
    tile(area,'<p>'+count+' lembrete'+(count===1?' pendente':'s pendentes')+'</p>','home-empty tone-3');
  },
  diary(area){
    if(homeProtected(area,2,'Abrir diário'))return;
    const entry=diaryEntries(today())[0];
    const box=tile(area,'<div class="home-module-label">'+tabIcon(2)+' Meu diário <small>Hoje</small></div><h2>'+
      esc(entry?title(entry):'Como foi seu dia?')+'</h2><p>'+esc(entry?shortPreview(entry.body,105):'Guarde um momento que vale lembrar.')+'</p>','home-module tone-2');
    if(entry){
      for(const name of [entry.mood,...diaryFeelings(entry)].filter(Boolean)){
        const chip=document.createElement('span');
        chip.className='home-diary-chip';chip.textContent=name;box.append(chip);
      }
      add(box,'Ler',()=>diaryReader(entry.id),'tile-action');
    }
    add(box,entry?'Continuar escrevendo':'Escrever',()=>openDiary(today()),'tile-action');
  },
  study(area){
    if(homeProtected(area,4,'Abrir estudos'))return;
    const checkpoint=homeStudyTarget();
    const box=tile(area,'<div class="home-module-label">'+tabIcon(4)+' Continue aprendendo</div><h2>'+
      esc(checkpoint.course?title(checkpoint.course):'Aprenda no seu próprio ritmo.')+'</h2>','home-module tone-4');
    studyResume(box,checkpoint.course);
    if(checkpoint.topic)tile(box,'<small>Retomar · '+esc(title(checkpoint.topic))+'</small>','home-study-target');
    if(checkpoint.review)tile(box,'<small>Retomar · Revisão de flashcards</small>','home-study-target');
    add(box,checkpoint.course||checkpoint.review?'Continuar estudo ›':'Começar a estudar',()=>homeResumeStudy(checkpoint),'tile-action');
  },
  studySummary(area){
    sectionHeader(area,homeSections.studySummary,'Histórico',()=>homeAction(4,studyHistory));
    if(homeProtected(area,4,'Abrir estudos'))return;
    const days=studyWeekDays();
    const sessions=active('session').filter(r=>days.includes(r.date));
    const box=tile(area,'<strong>'+esc(studyDuration(studyTotal(sessions)))+'</strong>','home-module tone-4');
    studyGraph(box,sessions,days,true);
  },
  notes(area){homeNoteCards(area,false)},
  favorites(area){homeNoteCards(area,true)},
  team(area){
    const team=homeTeamInfo();
    const sports=areaNeedsPin(3)?{}:teamGames();
    const game=sports.live||sports.next?.[0]||sports.past?.[0];
    const detail=game?.status==='LIVE'?
      (liveFresh(game)?'Ao vivo · '+sportsState(game):'Último placar conhecido')+' · '+sportsScore(game)+
        (liveFresh(game)&&game.lastEvent?.text?' · '+shortPreview(game.lastEvent.text,60):''):
      game?.status==='FT'?[teamOutcome(game),sportsScore(game),game.league].filter(Boolean).join(' · '):
      game?[teamOpponent(game),matchStamp(game),teamScheduled(game)?teamReminderState(game):''].filter(Boolean).join(' · '):
      'Partidas, resultados e notícias';
    const entry=button('',()=>game?homeAction(3,()=>{teamExpanded=true;render();return teamDetails(game)}):homeTeamAction(),'home-team home-module tone-5');
    entry.innerHTML='<div class="home-module-label">'+folderGlyph('trophy')+' Meu Time</div><span class="home-team-line">'+
      '<span class="home-team-crest"></span><span><strong>'+esc(team?.name||
      (localStorage.getItem('hikkiEspnTeamId')?'Palmeiras':'Configurar meu time'))+'</strong><small>'+esc(detail)+'</small></span><span aria-hidden="true">›</span></span>';
    entry.querySelector('.home-team-crest').append(sportCrest(team?.name,team?.crest));
    if(game?.status==='LIVE'&&liveFresh(game))entry.dataset.sportLive='true';
    area.append(entry);

  }
};
function homeNoteCards(area,favorites){
  sectionHeader(area,favorites?homeSections.favorites:homeSections.notes,'Ver todas',()=>homeNotes(favorites));
  if(homeProtected(area,1,'Abrir notas'))return;
  const list=active('note').filter(r=>!r.archived&&(!favorites||r.favorite))
    .sort((a,b)=>(b.updated||b.created||0)-(a.updated||a.created||0)||a.id.localeCompare(b.id)).slice(0,2);
  const grid=document.createElement('div');
  grid.className='home-note-grid';
  for(const r of list){
    const [icon,color]=noteStyle[kindOf(r)];
    const item=button('',()=>edit('note',r),'home-note-new tone-1');
    item.style.setProperty('--note-mark',color);
    item.innerHTML=folderGlyph(icon)+'<strong>'+esc(title(r))+'</strong><small>'+esc(shortPreview(r.body||r.tasks,84))+'</small>';
    grid.append(item);
  }
  if(!list.length)tile(area,'<p>'+(favorites?'Nenhuma nota favorita.':'Nenhuma nota recente.')+'</p>','home-empty');
  else area.append(grid);
}
const homeStudyKey='hikkiStudyCheckpoint';
function rememberStudyPoint(kind,details){
  if(tab===4)localStorage.setItem(homeStudyKey,JSON.stringify({kind,...details}));
}
function homeStudyTarget(){
  if(areaNeedsPin(4))return {};
  let point;
  try{point=JSON.parse(localStorage.getItem(homeStudyKey))}catch{}
  const course=studyItems('subject').find(r=>r.id===localStorage.getItem('lastStudySubject'));
  const module=course&&rememberedUnit(course);
  if(point?.kind==='review'){
    const cards=(Array.isArray(point.ids)?point.ids:[]).map(get).filter(r=>r?.type==='flash'&&!r.deleted&&!hiddenByParent(r));
    if(cards.length)return {course,review:cards};
  }
  const topic=point?.kind==='topic'&&module&&!unitComplete(module)&&studyItems('topic',module.id)
    .find(r=>r.id===point.id&&!r.done&&r.studyStatus!=='learned');
  const activity=module&&!unitComplete(module)&&(studyTasks(module).find(task=>!task.done&&point?.kind==='activity'&&point.id===module.id&&point.activity===task.id)||
    studyTasks(module).find(task=>!task.done));
  return {course,module,topic,activity};
}
function homeResumeStudy(target){
  if(target.review)return homeAction(4,()=>studyReview(target.review,()=>studyFlashcards()));
  if(!target.course)return homeAction(4,()=>{});
  homeAction(4,()=>{
    subject=target.course.id;
    const module=target.module&&!unitComplete(target.module)?target.module:studyUnits(subject).find(r=>!unitComplete(r));
    if(module)openStudyUnit(module);else render();
    if(target.topic&&module?.id===target.topic.parent)edit('topic',target.topic);
    else if(target.activity&&module?.id===target.module?.id){
      const control=[...main.querySelectorAll('[data-study-activity]')].find(input=>input.dataset.studyActivity===target.activity.id);
      control?.focus();
      control?.scrollIntoView({block:'nearest'});
    }
  });
}
function homeRefresh(){
  if(tab!==0||locked||dlg.open)return;
  const hero=main.querySelector('.home-greeting-new');
  if(hero?.dataset.stamp?.slice(0,10)!==today()||main.querySelector('[data-sport-live]')&&!liveFresh(teamGames().live||{}))render();
  else homeUpdateGreeting();
}
setInterval(homeRefresh,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)homeRefresh()});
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
function render(){clearCalendarUrls();main.classList.remove('notes-space','diary-space','sport-space');if(locked)return;if(folder&&(!get(folder)||get(folder).deleted||hiddenByParent(get(folder))))folder='';if(subject&&(!get(subject)||get(subject).deleted)){subject='';unit=''}if(unit&&(!get(unit)||get(unit).deleted))unit='';$('#nav').replaceChildren(...tabs.map((t,i)=>{const b=button('',()=>go(i),i===tab?'active':'');b.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[i]}</svg>${t}`;b.setAttribute("aria-current",i===tab?"page":"false");if(i===4&&readStudyTimer())b.classList.add('study-nav-active');return b}));main.dataset.tab=String(tab);document.documentElement.dataset.area=String(tab);if(areaNeedsPin(tab)&&!pinSession()&&!areaGranted){areaGate();return}heading(tabs[tab],['Seu espaço pessoal','Ideias, projetos e pensamentos','Um espaço para suas memórias','Organize seus compromissos','Acompanhe seu aprendizado'][tab]);if(tab===0){homeView();return}if(tab===1)notesView();if(tab===2)diaryView();if(tab===3){reminderView()}if(tab===4){study()}}
let noteTag='';
const noteKinds={notebook:'Caderninho',list:'Lista',dual:'Dupla',board:'Mural',table:'Tabela',script:'Roteiro'};
const noteStyle={
  notebook:['book','#a0dbc6'],list:['work','#cbbaef'],dual:['folder','#efd09a'],
  board:['art','#a9ccff'],table:['code','#d4b8ef'],script:['music','#f4bddc']
};
const labelDefault='#a0dbc6';
const safeColor=(color,fallback=labelDefault)=>/^#[0-9a-f]{6}$/i.test(color||'')?color:fallback;
const kindOf=record=>Object.hasOwn(noteKinds,record.noteKind)?record.noteKind:'notebook';
const notesTags=record=>Array.isArray(record.tags)?record.tags:[];
const labelRecord=name=>rows.find(r=>r.type==='noteLabel'&&!r.deleted&&r.title===name);
const labelNames=()=>[...new Set([
  ...active('note').flatMap(notesTags),...active('noteLabel').map(r=>r.title)
])].sort((a,b)=>a.localeCompare(b,'pt-BR'));
function labelTone(element,name){
  element.classList.add('notes-tag');
  element.style.setProperty('--label-color',safeColor(labelRecord(name)?.color));
  return element;
}
function notesSubdialog(title){
  const panel=document.createElement('dialog');
  panel.className='notes-subdialog';
  const header=document.createElement('div');
  header.className='notes-panel-head';
  const heading=document.createElement('h2');
  heading.textContent=title;
  const close=button('×',()=>panel.close(),'notes-icon');
  close.setAttribute('aria-label','Fechar');
  header.append(heading,close);
  panel.append(header);
  panel.addEventListener('close',()=>panel.remove(),{once:true});
  document.body.append(panel);
  panel.showModal();
  return panel;
}
function labelManager(selection,change,global=false,heading='Etiquetas da anotação'){
  const panel=notesSubdialog(global?'Gerenciar etiquetas':heading);
  if(heading==='Etiquetas do lembrete')panel.classList.add('reminder-panel');
  const list=document.createElement('div');
  list.className='notes-label-list';
  const form=document.createElement('form');
  form.className='notes-label-create';
  const input=document.createElement('input');
  input.setAttribute('aria-label','Nova etiqueta');
  input.placeholder='Criar nova etiqueta';
  input.maxLength=60;
  const color=document.createElement('input');
  color.type='color';
  color.value=labelDefault;
  color.setAttribute('aria-label','Cor da nova etiqueta');
  const create=document.createElement('button');
  create.textContent='Criar';
  create.className='primary';
  form.append(input,color,create);
  const selected=new Set(selection);
  function draw(){
    list.replaceChildren();
    for(const name of [...new Set([...labelNames(),...selected])]){
      const row=document.createElement('div');
      const tag=labelTone(button(name,async()=>{
        if(global)return;
        if(selected.has(name))selected.delete(name);
        else selected.add(name);
        await change([...selected]);
        draw();
      }),name);
      if(global){tag.disabled=true;tag.style.opacity='1'}
      else tag.setAttribute('aria-pressed',String(selected.has(name)));
      const picker=document.createElement('input');
      picker.type='color';
      picker.value=safeColor(labelRecord(name)?.color);
      picker.setAttribute('aria-label','Cor de '+name);
      picker.onchange=act(async()=>{
        await save({...labelRecord(name),id:labelRecord(name)?.id||uid(),type:'noteLabel',title:name,color:picker.value});
        tag.style.setProperty('--label-color',picker.value);
        if(tab===1)render();
      });
      row.append(tag,picker);
      if(global)add(row,'Excluir',async()=>{
        if(!await hikkiConfirm('Excluir a etiqueta “'+name+'” de todas as anotações?'))return;
        const registry=labelRecord(name);
        const updates=rows.filter(r=>r.type==='note'&&notesTags(r).includes(name)).map(r=>({...r,tags:notesTags(r).filter(tag=>tag!==name)}));
        if(registry)updates.push({...registry,deleted:true});
        await write(updates);
        if(noteTag===name)noteTag='';
        draw();
        if(tab===1)render();
      });
      list.append(row);
    }
  }
  form.onsubmit=event=>{
    event.preventDefault();
    createLabel();
  };
  const createLabel=act(async()=>{
    const name=input.value.trim();
    if(!name)return;
    if(!labelNames().includes(name))await save({id:uid(),type:'noteLabel',title:name,color:color.value});
    if(!global){selected.add(name);await change([...selected])}
    input.value='';
    draw();
    if(tab===1)render();
  });
  panel.append(list,form);
  draw();
  return panel;
}
function noteCreation(){
  const panel=notesSubdialog('Criar em Notas');
  panel.classList.add('notes-create-panel');
  if(localStorage.getItem('noMotion'))panel.classList.add('notes-no-motion');
  const choices=document.createElement('div');
  choices.className='notes-create-options';
  const preferred=get(folder)?.defaultNoteKind;
  for(const [kind,label] of [['folder','Nova pasta'],...Object.entries(noteKinds)]){
    const entry=button('',()=>{
      panel.close();
      if(kind==='folder')edit('folder',{parent:folder});
      else edit('note',{parent:folder,noteKind:kind});
    });
    const [icon,color]=noteStyle[kind]||['folder',labelDefault];
    entry.innerHTML='<span>'+label+(kind===preferred?' <small>· Sugerido</small>':'')+'</span>'+folderGlyph(icon);
    entry.style.setProperty('--kind-color',color);
    choices.append(entry);
  }
  panel.append(choices);
}
function noteFolderTrail(record){
  const trail=[];
  let current=record;
  const seen=new Set();
  while(current&&!seen.has(current.id)){
    seen.add(current.id);
    trail.unshift(current);
    current=get(current.parent);
  }
  return trail;
}
function navigateNotes(id=''){
  folder=id;
  notesFilter='Todos';
  noteTag='';
  query='';
  render();
  window.scrollTo(0,0);
}
function folderCount(id){return active('note').filter(r=>r.parent===id).length}
function notesOptions(){
  const panel=notesSubdialog('Organizar anotações');
  const layout=field('layout','Visualização das pastas',localStorage.getItem('hikkiFolderLayout')||'grid','select',[['grid','Grade'],['list','Lista']]);
  const sort=field('sort','Ordenação',localStorage.getItem('hikkiNotesSort')||'updated','select',[['updated','Última atualização'],['title','Título'],['created','Criadas recentemente']]);
  const change=(key,event)=>{localStorage.setItem(key,event.target.value);render()};
  layout.onchange=event=>change('hikkiFolderLayout',event);
  sort.onchange=event=>change('hikkiNotesSort',event);
  panel.append(layout,sort);
  add(panel,'Gerenciar etiquetas',()=>{panel.close();labelManager([],()=>{},true)});
}
function noteSummary(record){
  const kind=kindOf(record);
  if(kind==='list'||kind==='dual'){
    const items=taskLines(record.tasks).filter(x=>!x.section);
    return items.filter(x=>x.done).length+' de '+items.length+' itens concluídos';
  }
  if(kind==='board')return (record.attachments?.length||0)+' imagens';
  if(kind==='table'){
    const table=noteTable(record);
    return table.rows.length+' linhas · '+table.headers.length+' colunas';
  }
  if(kind==='script')return scriptBlocks(record).length+' blocos';
  return record.attachments?.length?record.attachments.length+' imagens':'';
}
function renderNoteCard(record){
  const kind=kindOf(record);
  const [icon,color]=noteStyle[kind];
  const c=document.createElement('article');
  c.className='notes-entry';
  c.style.setProperty('--kind-color',color);
  const open=button('',()=>edit('note',record),'notes-entry-open');
  open.innerHTML=folderGlyph(icon)+'<span><strong>'+esc(title(record))+'</strong>'+
    (record.body?'<small>'+esc(shortPreview(record.body,112))+'</small>':'')+'</span>';
  c.append(open);
  const menu=button('⋯',()=>noteMenu(record),'notes-entry-menu notes-icon');
  menu.setAttribute('aria-label','Opções da anotação '+title(record));
  c.append(menu);
  const meta=document.createElement('div');
  meta.className='notes-entry-meta';
  const info=document.createElement('small');
  info.textContent=[noteKinds[kind],noteSummary(record),record.favorite?'Favorita':''].filter(Boolean).join(' · ');
  meta.append(info);
  for(const name of notesTags(record)){
    const tag=labelTone(button(name,()=>{noteTag=name;notesFilter='Todos';render()}),name);
    meta.append(tag);
  }
  c.append(meta);
  main.append(c);
}
function notesView(){
  main.classList.add('notes-space');
  main.replaceChildren();
  const current=get(folder);
  if(current){
    const trail=document.createElement('div');
    trail.setAttribute('role','navigation');
    trail.className='notes-trail';
    trail.setAttribute('aria-label','Caminho da pasta');
    add(trail,'‹ Notas',()=>navigateNotes());
    for(const ancestor of noteFolderTrail(current).slice(0,-1))add(trail,title(ancestor),()=>navigateNotes(ancestor.id));
    main.append(trail);
    const banner=document.createElement('div');
    banner.className='notes-folder-banner';
    banner.innerHTML=folderGlyph(current.folderIcon,current.folderColor)+'<span><h1>'+esc(title(current))+
      '</h1><small>'+esc([current.description,folderCount(folder)+' nota(s)'].filter(Boolean).join(' · '))+'</small></span>';
    const editFolder=button('⋯',()=>edit('folder',current),'notes-icon');
    editFolder.setAttribute('aria-label','Personalizar pasta');
    banner.append(editFolder);
    main.append(banner);
  }else{
    const head=document.createElement('div');
    head.className='notes-heading';
    head.innerHTML='<h1>Notas.</h1>';
    const settings=button('☷',notesOptions,'notes-icon');
    settings.setAttribute('aria-label','Ordenação e preferências de Notas');
    head.append(settings);
    main.append(head);
  }
  search();
  main.querySelector('input').placeholder='Pesquisar anotações…';
  const all=active('note');
  const scoped=all.filter(record=>query||noteTag?match(record):(record.parent||'')===folder);
  const folders=active('folder').filter(record=>(record.parent||'')===folder);
  if(!query&&!noteTag&&['Todos','Pastas'].includes(notesFilter)){
    sectionHeader(main,current?'Subpastas':'Minhas pastas',localStorage.getItem('hikkiFolderLayout')==='list'?'Grade':'Lista',()=>{
      localStorage.setItem('hikkiFolderLayout',localStorage.getItem('hikkiFolderLayout')==='list'?'grid':'list');
      render();
    });
    const grid=document.createElement('div');
    grid.className='notes-folder-grid';
    if(localStorage.getItem('hikkiFolderLayout')==='list')grid.classList.add('is-list');
    for(const record of folders){
      const cell=document.createElement('div');
      const open=button('',()=>navigateNotes(record.id),'notes-folder-open');
      open.innerHTML=folderGlyph(record.folderIcon,record.folderColor)+'<span><strong>'+esc(title(record))+
        '</strong><small>'+esc(record.description||folderCount(record.id)+' nota(s)')+'</small></span>';
      const options=button('⋯',()=>edit('folder',record),'notes-icon');
      options.setAttribute('aria-label','Personalizar '+title(record));
      cell.append(open,options);
      grid.append(cell);
    }
    const create=button('',()=>edit('folder',{parent:folder}),'notes-folder-new');
    create.innerHTML=folderGlyph('folder')+'<strong>Nova pasta</strong>';
    grid.append(create);
    main.append(grid);
  }
  segmented(main,[['Todos','Todas'],['Fixados','Fixadas'],['Recentes','Recentes'],['Favoritos','Favoritas'],['Pastas','Pastas'],['Arquivo','Arquivo']],
    notesFilter,value=>{notesFilter=value;noteTag='';render()});
  if(notesFilter!=='Pastas'){
    const tags=labelNames();
    if(tags.length){
      const bag=document.createElement('div');
      bag.className='notes-label-filters';
      for(const name of ['',...tags]){
        const tag=button(name||'Todas as etiquetas',()=>{noteTag=name;render()});
        if(name)labelTone(tag,name);
        tag.setAttribute('aria-pressed',String(name===noteTag));
        bag.append(tag);
      }
      main.append(bag);
    }
    const filtered=(notesFilter==='Favoritos'?all.filter(match):scoped).filter(record=>
      !!record.archived===(notesFilter==='Arquivo')&&(!noteTag||notesTags(record).includes(noteTag))&&
      (notesFilter!=='Fixados'||record.pin)&&(notesFilter!=='Favoritos'||record.favorite));
    const sort=localStorage.getItem('hikkiNotesSort');
    filtered.sort((a,b)=>sort==='title'?title(a).localeCompare(title(b),'pt-BR'):
      sort==='created'?(b.created||0)-(a.created||0):(b.updated||0)-(a.updated||0));
    const sections=[];
    if(notesFilter==='Todos'&&!query&&!noteTag){
      sections.push(['Fixadas',filtered.filter(r=>r.pin)],['Anotações recentes',filtered.filter(r=>!r.pin)]);
    }else sections.push([({Fixados:'Fixadas',Recentes:'Anotações recentes',Favoritos:'Favoritas',Arquivo:'Arquivo'})[notesFilter]||'Anotações',filtered]);
    for(const [heading,notes] of sections){
      if(!notes.length&&heading==='Fixadas'&&notesFilter==='Todos')continue;
      sectionHeader(main,heading);
      for(const note of notes)renderNoteCard(note);
    }
    if(!filtered.length)tile(main,'<p>Nenhuma anotação nesta visualização.</p>','notes-empty');
  }
  const create=button('+',noteCreation,'space-fab notes-fab');
  create.setAttribute('aria-label','+ Nova nota');
  main.append(create);
}
function sheetField(titleText,control,saveValue){
  const panel=notesSubdialog(titleText);
  panel.append(control);
  add(panel,'Salvar',async()=>{
    await saveValue(control.querySelector('input,select').value);
    panel.close();
  },'primary');
}
function shareNote(record){
  const table=kindOf(record)==='table'?noteTable(record):null;
  const text=[title(record),record.body,record.tasks,
    table?[table.headers,...table.rows].map(row=>row.join(' · ')).join('\n'):'',
    kindOf(record)==='script'?scriptBlocks(record).map(block=>[block.heading,block.text,block.reference].filter(Boolean).join('\n')).join('\n\n'):''
  ].filter(Boolean).join('\n\n');
  const files=(record.attachments||[]).map(image=>new File([image.blob],image.name,{type:image.blob.type}));
  if(navigator.share){
    const payload={title:title(record),text};
    if(files.length&&navigator.canShare?.({files}))payload.files=files;
    return navigator.share(payload).catch(error=>{if(error.name!=='AbortError')throw error});
  }
  return navigator.clipboard.writeText(text).then(()=>hikkiAlert('Anotação copiada.'));
}
function noteMenu(record,options={}){
  const panel=notesSubdialog('Opções da anotação');
  panel.classList.add('notes-menu-panel');
  const subtitle=document.createElement('p');
  subtitle.className='muted';
  subtitle.textContent=title(record);
  panel.append(subtitle);
  const row=document.createElement('div');
  row.className='notes-action-grid';
  panel.append(row);
  const update=async(patch)=>{
    if(options.update)return options.update(patch);
    await save({...get(record.id),...patch});
    if(tab===1)render();
  };
  for(const [icon,label,action] of [
    ['pin',record.pin?'Desafixar':'Fixar',()=>update({pin:!record.pin})],
    ['star',record.favorite?'Remover favorito':'Favorito',()=>update({favorite:!record.favorite})],
    ['calendar','Lembrete',()=>{panel.close();openNoteReminder(get(record.id)||record,options.leave)}],
    ['code','Compartilhar',()=>shareNote(record)]
  ]){
    const control=button('',async()=>{await action();if(panel.open)panel.close()});
    control.innerHTML=folderGlyph(icon)+'<span>'+label+'</span>';
    row.append(control);
  }
  const actions=document.createElement('div');
  actions.className='notes-menu-rows';
  panel.append(actions);
  const outcome=fn=>()=>{panel.close();return fn()};
  add(actions,'Etiquetas',outcome(()=>labelManager(notesTags(record),tags=>update({tags}))));
  add(actions,'Mover para pasta',outcome(()=>sheetField('Mover para pasta',field('parent','Destino',record.parent||'','select',
    [['','Sem pasta'],...active('folder').map(x=>[x.id,title(x)])]),parent=>update({parent}))));
  add(actions,'Alterar categoria',outcome(()=>sheetField('Alterar categoria',field('category','Categoria',record.category),category=>update({category}))));
  add(actions,'Duplicar anotação',outcome(async()=>{
    const copy={...record,id:uid(),created:Date.now()};
    await save(copy);
    if(tab===1)render();
  }));
  add(actions,'Alterar tipo de nota',outcome(()=>sheetField('Alterar tipo de nota',
    field('kind','Tipo',kindOf(record),'select',Object.entries(noteKinds)),noteKind=>update({noteKind}))));
  add(actions,record.archived?'Desarquivar':'Arquivar',outcome(()=>update({archived:!record.archived})));
  add(actions,'Mover para lixeira',outcome(async()=>{
    if(!await hikkiConfirm('Mover esta nota para a lixeira?'))return;
    await update({deleted:true});
    if(options.leave)await options.leave();
  }),'danger');
}
function taskLines(value){
  return String(value||'').split('\n').filter(line=>line.trim()).map(line=>{
    if(line.startsWith('## '))return {section:true,text:line.slice(3)};
    const mark=/^\[([ xX])\]\s*/.exec(line);
    return {done:mark?.[1].toLowerCase()==='x',text:mark?line.slice(mark[0].length):line};
  });
}
function encodeTasks(tasks){
  return tasks.map(item=>item.section?'## '+item.text:(item.done?'[x] ':'[ ] ')+item.text).join('\n');
}
function noteTable(record){
  const data=record.noteTable;
  const headers=Array.isArray(data?.headers)&&data.headers.length?data.headers.map(String):['Coluna 1','Coluna 2'];
  return {headers,rows:Array.isArray(data?.rows)?data.rows.filter(Array.isArray).map(row=>headers.map((_,i)=>String(row[i]??''))):[]};
}
function scriptBlocks(record){
  return Array.isArray(record.scriptBlocks)?record.scriptBlocks.map(block=>({
    heading:String(block?.heading||''),text:String(block?.text||''),reference:String(block?.reference||'')
  })):[];
}
function renderNoteMarkdown(text){
  const inline=value=>esc(value)
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>');
  return String(text||'').split('\n').map(line=>{
    if(/^#{1,3} /.test(line))return '<h3>'+inline(line.replace(/^#{1,3} /,''))+'</h3>';
    if(/^- /.test(line))return '<div class="notes-text-bullet">'+inline(line.slice(2))+'</div>';
    return inline(line);
  }).join('<br>');
}
function openNoteReminder(record,leave){
  return Promise.resolve(leave?.()).then(result=>{
    if(result===false)return;
    dlg.close();
    edit('reminder',{link:record.id,date:today(),title:title(record),notificationPrivacy:'private',reminderKind:'linked'});
  });
}
function noteEditor(initial){
  const draft={id:uid(),type:'note',created:Date.now(),body:'',...initial};
  draft.noteKind=kindOf(draft);
  draft.tags=[...notesTags(draft)];
  draft.attachments=(draft.attachments||[]).map(image=>({...image}));
  const tasks=taskLines(draft.tasks);
  const table=noteTable(draft);
  const blocks=scriptBlocks(draft);
  const original=draft.body;
  const undo=[];
  let timer,dirty=false,queue=Promise.resolve(),pending=0,reading=!!(initial.id&&initial.body),closed=false,tasksDirty=false;
  let shownUrls=[];
  resetDialog();
  dlg.classList.add('space-editor','notes-editor');
  dlg.dataset.editor='note';
  const head=document.createElement('header');
  head.className='notes-editor-head';
  const returnButton=button('‹',()=>leave(),'notes-icon');
  returnButton.setAttribute('aria-label','Voltar');
  const status=document.createElement('span');
  status.role='status';
  status.textContent=get(draft.id)?'Salvo automaticamente':'Nova anotação';
  const pin=button('',()=>{draft.pin=!draft.pin;schedule();drawHead()},'notes-icon');
  const favorite=button('',()=>{draft.favorite=!draft.favorite;schedule();drawHead()},'notes-icon');
  const menu=button('⋯',async()=>{
    if(!await flush())return;
    noteMenu(draft,{update:async patch=>{
      Object.assign(draft,patch);
      schedule();
      if(!await flush())throw Error('Alteração não salva.');
      draw();
    },leave});
  },'notes-icon');
  menu.setAttribute('aria-label','Opções da anotação');
  head.append(returnButton,status,pin,favorite,menu);

  const page=document.createElement('div');
  page.className='notes-editor-page';
  const kind=document.createElement('small');
  kind.className='notes-editor-kind';
  const heading=document.createElement('textarea');
  heading.rows=1;
  heading.name='title';
  heading.placeholder='Título da anotação';
  heading.setAttribute('aria-label','Título da anotação');
  heading.value=draft.title||'';
  heading.oninput=()=>{draft.title=heading.value;schedule()};
  const meta=document.createElement('small');
  meta.className='notes-editor-meta';
  const tags=document.createElement('div');
  tags.className='notes-editor-tags';
  const linked=document.createElement('div');
  linked.className='notes-linked';
  const content=document.createElement('div');
  content.className='notes-editor-content';
  const body=document.createElement('textarea');
  body.className='notes-writing';
  body.name='body';
  body.placeholder='Escreva sua anotação…';
  body.setAttribute('aria-label','Conteúdo');
  body.value=draft.body;
  let beforeInput=null;
  body.addEventListener('beforeinput',()=>{beforeInput=body.value});
  body.oninput=()=>{
    if(beforeInput!==null&&beforeInput!==body.value)undo.push(beforeInput);
    beforeInput=null;
    draft.body=body.value;
    resizeBody();
    schedule();
  };
  const toolbar=document.createElement('div');
  toolbar.className='notes-toolbar';
  const picker=document.createElement('input');
  picker.type='file';
  picker.accept='image/*';
  picker.multiple=true;
  picker.hidden=true;
  picker.onchange=act(async()=>{
    const files=[...picker.files];
    picker.value='';
    if(!files.length)return;
    pending++;
    status.textContent='Processando imagens…';
    try{
      const results=await Promise.all(files.map(prepareAttachment));
      draft.attachments.push(...results);
      schedule();
      draw();
    }finally{
      pending--;
      if(dirty)schedule();
      else status.textContent='Nenhuma imagem adicionada';
    }
  });
  page.append(kind,heading,meta,tags,linked,content,picker);
  dlg.append(head,page,toolbar);
  function finish(){
    if(dlg.open&&dlg.contains(page))return;
    dlg.removeEventListener('close',finish);
    document.removeEventListener('visibilitychange',persistWhenHidden);
    closed=true;
    clearTimeout(timer);
    shownUrls.forEach(URL.revokeObjectURL);
  }
  function persistWhenHidden(){if(document.hidden&&dirty&&!pending)flush()}
  dlg.addEventListener('close',finish);
  document.addEventListener('visibilitychange',persistWhenHidden);
  dlg.oncancel=event=>{event.preventDefault();leave()};

  function schedule(){
    if(closed)return;
    dirty=true;
    status.textContent='Salvando…';
    clearTimeout(timer);
    timer=setTimeout(()=>flush(),350);
  }
  function flush(force=false){
    clearTimeout(timer);
    if(pending){
      hikkiAlert('Aguarde o processamento das imagens.');
      return Promise.resolve(false);
    }
    if(!dirty&&!force)return queue;
    const snapshot={
      ...draft,tasks:tasksDirty?encodeTasks(tasks):draft.tasks,noteTable:table,scriptBlocks:blocks
    };
    const ready=structuredClone(snapshot);
    dirty=false;
    if(!get(draft.id)&&!force&&!ready.title?.trim()&&!ready.body?.trim()&&!tasks.length&&!table.rows.length&&!blocks.length&&!ready.attachments.length&&!ready.tags.length){
      status.textContent='Nova anotação';
      return queue;
    }
    queue=queue.catch(()=>false).then(()=>save(ready)).then(()=>{
      if(!dirty&&!closed)status.textContent='Salvo automaticamente';
      return true;
    },error=>{
      dirty=true;
      status.textContent='Falha ao salvar';
      hikkiAlert(error.message||'Não foi possível salvar a anotação.');
      return false;
    });
    return queue;
  }
  async function leave(force=false){
    const ok=await flush(force);
    if(ok===false)return false;
    dlg.close();
    render();
    return true;
  }
  function drawHead(){
    for(const [control,name,icon,selected] of [[pin,draft.pin?'Desafixar':'Fixar','pin',draft.pin],[favorite,draft.favorite?'Remover dos favoritos':'Favoritar','star',draft.favorite]]){
      control.innerHTML=folderGlyph(icon);
      control.setAttribute('aria-label',name);
      control.setAttribute('aria-pressed',String(!!selected));
    }
  }
  function resizeBody(){
    if(!body.isConnected)return;
    body.style.height='auto';
    body.style.height=Math.max(112,body.scrollHeight+2)+'px';
  }
  function drawTags(){
    tags.replaceChildren();
    for(const name of draft.tags){
      const tag=labelTone(button(name,openTags),name);
      tags.append(tag);
    }
    add(tags,draft.tags.length?'Editar etiquetas':'+ Etiquetas',openTags,'notes-text-action');
  }
  function openTags(){
    const panel=labelManager(draft.tags,values=>{draft.tags=values;drawTags();schedule()});
    panel.addEventListener('close',drawTags,{once:true});
  }
  function drawLinked(){
    linked.replaceChildren();
    const reminders=active('reminder').filter(r=>r.link===draft.id&&!r.done);
    for(const r of reminders){
      const item=document.createElement('div');
      const info=document.createElement('span');
      info.innerHTML='<strong>Lembrete agendado</strong><small>'+esc([r.date?shortDate(r.date):'',r.time].filter(Boolean).join(' · '))+'</small>';
      const control=button('⋯',()=>{
        const actions=notesSubdialog('Lembrete agendado');
        add(actions,'Editar lembrete',async()=>{
          actions.close();
          if(await leave(true))edit('reminder',get(r.id));
        });
        add(actions,'Cancelar lembrete',async()=>{
          if(!await hikkiConfirm('Cancelar o lembrete vinculado?'))return;
          await save({...get(r.id),deleted:true});
          actions.close();
          drawLinked();
        },'danger');
      },'notes-icon');
      control.setAttribute('aria-label','Opções do lembrete');
      item.append(info,control);
      linked.append(item);
    }
  }
  function noteInput(value,label,action,multiline=false){
    const el=document.createElement(multiline?'textarea':'input');
    el.value=value;
    el.setAttribute('aria-label',label);
    el.placeholder=label;
    el.oninput=()=>{action(el.value);schedule()};
    return el;
  }
  function drawTasks(){
    const section=document.createElement('section');
    section.className='notes-checklist editor-checklist';
    const meter=document.createElement('div');
    const list=document.createElement('div');
    section.append(meter,list);
    const refresh=()=>{
      const entries=tasks.filter(item=>!item.section);
      const complete=entries.filter(item=>item.done).length;
      meter.replaceChildren(progressMeter(complete,entries.length,'Itens concluídos'));
    };
    function move(index,step){
      [tasks[index],tasks[index+step]]=[tasks[index+step],tasks[index]];
      tasksDirty=true;
      schedule();
      draw();
    }
    tasks.forEach((item,index)=>{
      const row=document.createElement('div');
      row.className=item.section?'notes-task-section':'notes-task-row';
      if(!item.section){
        const check=document.createElement('input');
        check.type='checkbox';
        check.checked=!!item.done;
        check.setAttribute('aria-label','Marcar '+(item.text||'item '+(index+1)));
        check.onchange=()=>{item.done=check.checked;tasksDirty=true;refresh();schedule()};
        row.append(check);
      }
      row.append(noteInput(item.text,item.section?'Título da seção':'Item '+(index+1),text=>{item.text=text;tasksDirty=true}));
      const actions=button('⋯',()=>{
        const panel=notesSubdialog(item.section?'Opções da seção':'Opções do item');
        if(index>0)add(panel,'Mover para cima',()=>{move(index,-1);panel.close()});
        if(index<tasks.length-1)add(panel,'Mover para baixo',()=>{move(index,1);panel.close()});
        add(panel,'Remover',()=>{tasks.splice(index,1);tasksDirty=true;schedule();panel.close();draw()},'danger');
      },'notes-icon');
      actions.setAttribute('aria-label','Opções do item '+(index+1));
      row.append(actions);
      list.append(row);
    });
    const append=sectionItem=>{
      tasks.push(sectionItem);
      tasksDirty=true;
      schedule();
      draw();
      content.querySelector('.notes-checklist input[aria-label="'+(sectionItem.section?'Título da seção':'Item '+tasks.length)+'"]:last-of-type')?.focus();
    };
    add(section,'+ Adicionar item',()=>append({text:'',done:false}),'notes-text-action');
    add(section,'+ Seção',()=>append({text:'',section:true}),'notes-text-action');
    refresh();
    content.append(section);
  }
  function drawTable(){
    const area=document.createElement('div');
    area.className='notes-table-scroll';
    area.tabIndex=0;
    area.setAttribute('aria-label','Tabela com rolagem horizontal');
    const grid=document.createElement('table');
    const header=document.createElement('tr');
    table.headers.forEach((value,i)=>{
      const cell=document.createElement('th');
      cell.scope='col';
      cell.append(noteInput(value,'Cabeçalho '+(i+1),text=>{table.headers[i]=text}));
      header.append(cell);
    });
    const thead=document.createElement('thead');
    thead.append(header);
    grid.append(thead);
    const tbody=document.createElement('tbody');
    table.rows.forEach((row,i)=>{
      const line=document.createElement('tr');
      row.forEach((value,j)=>{
        const cell=document.createElement('td');
        cell.append(noteInput(value,'Linha '+(i+1)+', coluna '+(j+1),text=>{row[j]=text}));
        line.append(cell);
      });
      const removeCell=document.createElement('td');
      const remove=button('×',async()=>{
        if(!await hikkiConfirm('Remover esta linha?'))return;
        table.rows.splice(i,1);schedule();draw();
      },'notes-icon');
      remove.setAttribute('aria-label','Remover linha '+(i+1));
      removeCell.append(remove);
      line.append(removeCell);
      tbody.append(line);
    });
    grid.append(tbody);
    area.append(grid);
    content.append(area);
    add(content,'+ Linha',()=>{table.rows.push(table.headers.map(()=>''));schedule();draw()},'notes-text-action');
    add(content,'+ Coluna',()=>{
      table.headers.push('Coluna '+(table.headers.length+1));table.rows.forEach(row=>row.push(''));schedule();draw();
    },'notes-text-action');
    if(table.headers.length>1)add(content,'Remover coluna',()=>sheetField('Remover coluna',field('column','Coluna','0','select',
      table.headers.map((name,i)=>[String(i),name||'Coluna '+(i+1)])),async value=>{
      if(!await hikkiConfirm('Remover o cabeçalho e as células desta coluna?'))return;
      table.headers.splice(Number(value),1);table.rows.forEach(row=>row.splice(Number(value),1));schedule();draw();
    }),'notes-text-action');
  }
  function duration(text){return Math.ceil(text.trim().split(/\s+/).filter(Boolean).length/130*60)}
  function teleprompter(){
    const panel=notesSubdialog('Teleprompter');
    panel.classList.add('notes-teleprompter');
    const text=document.createElement('div');
    const controls=document.createElement('div');
    text.textContent=blocks.map(block=>[block.heading,block.text].filter(Boolean).join('\n')).join('\n\n')||'Nenhum bloco de narração.';
    panel.append(controls,text);
    let frame;
    let position=0;
    function stop(){cancelAnimationFrame(frame);frame=undefined}
    function step(now){
      if(position)panel.scrollTop+=(now-position)*0.035;
      position=now;
      frame=requestAnimationFrame(step);
    }
    add(controls,'Reproduzir',()=>{if(!frame){position=0;frame=requestAnimationFrame(step)}});
    add(controls,'Pausar',stop);
    panel.addEventListener('close',stop,{once:true});
  }
  function drawScript(){
    const timing=document.createElement('p');
    timing.className='notes-editor-meta';
    const refresh=()=>{timing.textContent='Duração estimada · '+duration(blocks.map(x=>x.text).join(' '))+' s'};
    content.append(timing);
    blocks.forEach((block,i)=>{
      const card=document.createElement('section');
      card.className='notes-script-block';
      card.append(noteInput(block.heading,'Título do bloco '+(i+1),value=>{block.heading=value}),
        noteInput(block.text,'Narração',value=>{block.text=value;refresh()},true),
        noteInput(block.reference,'Referência visual',value=>{block.reference=value}));
      add(card,'Remover bloco',async()=>{
        if(!await hikkiConfirm('Remover este bloco de roteiro?'))return;
        blocks.splice(i,1);schedule();draw();
      },'notes-text-action');
      content.append(card);
    });
    refresh();
    add(content,'+ Adicionar bloco',()=>{blocks.push({heading:'',text:'',reference:''});schedule();draw()},'notes-text-action');
    add(content,'Teleprompter',teleprompter,'notes-text-action');
  }
  function picture(image,index,url){
    const box=document.createElement('figure');
    const img=document.createElement('img');
    img.src=url;
    img.alt=image.caption||image.name;
    img.loading='lazy';
    const enlarge=button('',()=>{
      const panel=notesSubdialog(image.caption||image.name);
      panel.classList.add('notes-enlarged');
      const full=document.createElement('img');
      full.src=url;
      full.alt=img.alt;
      panel.append(full);
    },'notes-figure-image');
    enlarge.setAttribute('aria-label','Ampliar '+(image.caption||image.name));
    enlarge.append(img);
    const controls=button('⋯',()=>imageOptions(image,index),'notes-icon');
    controls.setAttribute('aria-label','Opções da imagem '+(index+1));
    box.append(enlarge,controls);
    if(image.caption){
      const caption=document.createElement('figcaption');
      caption.textContent=image.caption;
      box.append(caption);
    }
    return box;
  }
  function imageOptions(image,index){
    const panel=notesSubdialog('Opções da imagem');
    const editCaption=noteInput(image.caption||'','Legenda',value=>{image.caption=value});
    panel.append(editCaption);
    if(draft.attachmentView==='reading'){
      const parts=String(draft.body||'').split(/\n\s*\n/);
      const position=field('paragraph','Após o parágrafo',String(image.paragraph||1),'select',parts.map((_,i)=>[String(i+1),String(i+1)]));
      position.onchange=()=>{image.paragraph=Number(position.querySelector('select').value);schedule()};
      panel.append(position);
    }
    const shiftImage=offset=>{
      [draft.attachments[index],draft.attachments[index+offset]]=[draft.attachments[index+offset],draft.attachments[index]];
      schedule();panel.close();draw();
    };
    if(index>0)add(panel,'Mover para trás',()=>shiftImage(-1));
    if(index<draft.attachments.length-1)add(panel,'Mover para frente',()=>shiftImage(1));
    add(panel,'Remover imagem',async()=>{
      if(!await hikkiConfirm('Remover a imagem desta anotação?'))return;
      draft.attachments.splice(index,1);schedule();panel.close();draw();
    },'danger');
    add(panel,'Concluir',()=>{panel.close();draw()},'primary');
  }
  function drawImages(){
    const images=draft.attachments;
    if(!images.length&&draft.noteKind!=='board')return;
    if(draft.noteKind==='board'||images.length)segmented(content,[['grid','Galeria'],['carousel','Carrossel'],['reading','No texto']],
      draft.attachmentView||'grid',value=>{draft.attachmentView=value;schedule();draw()});
    const area=document.createElement('div');
    area.className='notes-images';
    area.dataset.layout=draft.attachmentView||'grid';
    if(!images.length){
      const empty=document.createElement('p');
      empty.textContent='Adicione imagens para montar seu mural.';
      area.append(empty);
    }
    const figures=images.map((image,i)=>{
      const url=URL.createObjectURL(image.blob);
      shownUrls.push(url);
      return picture(image,i,url);
    });
    if(area.dataset.layout==='reading'){
      const paragraphs=String(draft.body||'').split(/\n\s*\n/);
      paragraphs.forEach((text,index)=>{
        if(text.trim()){
          const part=document.createElement('div');
          part.className='notes-reading';
          part.innerHTML=renderNoteMarkdown(text);
          area.append(part);
        }
        figures.forEach((figure,i)=>{
          const position=Math.min(paragraphs.length,Math.max(1,images[i].paragraph||i+1));
          if(position===index+1)area.append(figure);
        });
      });
    }else area.append(...figures);
    content.append(area);
  }
  function format(type,value){
    if(!body.isConnected){
      reading=false;
      draw();
    }
    body.focus();
    const start=body.selectionStart,end=body.selectionEnd;
    undo.push(body.value);
    const selection=body.value.slice(start,end);
    if(type==='wrap')body.setRangeText(value+selection+value,start,end,'select');
    if(type==='prefix'){
      const line=body.value.lastIndexOf('\n',start-1)+1;
      body.setRangeText(value,line,line,'preserve');
    }
    if(type==='link'){
      body.setRangeText('['+(selection||'Link')+']('+value+')',start,end,'end');
    }
    draft.body=body.value;
    resizeBody();
    schedule();
  }
  function drawToolbar(){
    toolbar.replaceChildren();
    if(!['list','table','script'].includes(draft.noteKind)||draft.body){
      for(const [text,label,type,mark] of [['B','Negrito','wrap','**'],['I','Itálico','wrap','_'],['H','Título','prefix','## '],['≡','Lista de texto','prefix','- ']]){
        const control=button(text,()=>format(type,mark),'notes-icon');
        control.setAttribute('aria-label',label);
        control.onpointerdown=event=>event.preventDefault();
        toolbar.append(control);
      }
      const link=button('↗',()=>sheetField('Inserir link',field('url','Endereço HTTPS','','url'),value=>{
        if(!/^https?:\/\/[^\s)]+$/i.test(value))throw Error('Informe um endereço HTTP ou HTTPS válido.');
        format('link',value);
      }),'notes-icon');
      link.setAttribute('aria-label','Inserir link');
      const previous=button('↶',()=>{
        const value=undo.pop();
        if(value===undefined)return;
        draft.body=body.value=value;
        resizeBody();
        schedule();draw();
      },'notes-icon');
      previous.setAttribute('aria-label','Desfazer');
      toolbar.append(link,previous);
    }
    const image=button('▧',()=>picker.click(),'notes-icon');
    image.setAttribute('aria-label','Adicionar imagem');
    const preview=button(reading?'Editar texto':'Ler texto',()=>{reading=!reading;draw()},'notes-text-action');
    toolbar.append(image,preview);
    const commit=button('✓',()=>leave(true),'primary notes-icon');
    commit.setAttribute('aria-label','Salvar e fechar');
    toolbar.append(commit);
  }
  function draw(){
    shownUrls.forEach(URL.revokeObjectURL);
    shownUrls=[];
    const [icon,color]=noteStyle[draft.noteKind];
    dlg.style.setProperty('--kind-color',color);
    kind.innerHTML=folderGlyph(icon)+' '+noteKinds[draft.noteKind];
    meta.textContent=[draft.created?shortDate(date(draft.created)):'',draft.category].filter(Boolean).join(' · ');
    drawHead();drawTags();drawLinked();
    content.replaceChildren();
    const hasText=['notebook','dual','board'].includes(draft.noteKind)||draft.body||original;
    if(hasText&&!reading)content.append(body);
    if(hasText&&reading&&draft.attachmentView!=='reading'){
      const article=document.createElement('article');
      article.className='notes-reading';
      article.innerHTML=renderNoteMarkdown(draft.body);
      content.append(article);
    }
    if(draft.noteKind==='list'||draft.noteKind==='dual')drawTasks();
    if(draft.noteKind==='table')drawTable();
    if(draft.noteKind==='script')drawScript();
    drawImages();
    drawToolbar();
    resizeBody();
  }
  const reminder=button('+ Adicionar lembrete',()=>openNoteReminder(draft,()=>leave(true)),'notes-text-action');
  page.append(reminder);
  if(!dlg.open)dlg.showModal();
  draw();
  resizeBody();
}
let diaryMode='calendar';
function calendarSurface(container,shown,selected,changeMonth,selectDate,recordsFor,withPhotos=false,decorateDay){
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
    const mood=withPhotos?diaryMoods.find(([name])=>name===records[0]?.mood):null;
    const dayButton=button('',()=>selectDate(value),'memory-day');
    dayButton.classList.toggle('selected',selected===value);
    dayButton.classList.toggle('has-entry',!!records.length);
    dayButton.classList.toggle('has-photo',!!photo);
    dayButton.setAttribute('aria-pressed',String(selected===value));
    dayButton.setAttribute('aria-label',value+' — '+records.length+' registro(s)'+(mood?' — '+mood[0]:''));
    if(mood)dayButton.style.setProperty('--mood',mood[2]);
    const number=document.createElement('span');
    number.className='day-number';
    number.textContent=i;
    if(photo){
      const image=document.createElement('img');
      image.alt='';
      image.loading='lazy';
      attachDiaryImage(image,photo.blob,calendarUrls,true);
      dayButton.append(image);
    }
    dayButton.append(number);
    decorateDay?.(dayButton,records);
    grid.append(dayButton);
  }
  frame.append(header,grid);
  return frame;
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
const diaryMoods=[
  ['Ótimo','😄','#b7d996'],['Bem','🙂','#a5d7bb'],['Neutro','😐','#cdb8e7'],
  ['Triste','😔','#e0adc5'],['Difícil','😣','#e9aaa7']
];
const diaryDefaultFeelings=['Saudade','Carinho','Orgulho','Gratidão','Cansaço','Ansiedade','Esperança','Frustração','Tranquilidade','Solidão','Empolgação','Alívio'];
const diaryFeelingColors=['#e9b6d5','#bcb3eb','#9fd5c6','#e7c68b','#a9c7ed','#ecb9ad'];
const diaryFeelingKey=name=>normalizeSearch(name).trim().replace(/\s+/g,' ');
function diaryFeelings(record){
  return [...new Map((Array.isArray(record?.moodTags)?record.moodTags:[])
    .filter(name=>typeof name==='string'&&name.trim())
    .map(name=>[diaryFeelingKey(name),name])).values()];
}
function diaryFeelingNames(current){
  const names=[...diaryDefaultFeelings,...active('diaryFeeling').map(r=>r.title),
    ...active('diary').flatMap(diaryFeelings),...diaryFeelings(current)];
  const unique=new Map();
  for(const name of names){
    const key=diaryFeelingKey(name);
    if(key&&!unique.has(key))unique.set(key,name);
  }
  return [...unique.values()];
}
function diaryFeelingChip(name,control){
  const element=control||document.createElement('span');
  element.className='diary-feeling';
  let code=0;
  for(const char of diaryFeelingKey(name))code=(Math.imul(31,code)+char.codePointAt(0))>>>0;
  element.style.setProperty('--feeling',diaryFeelingColors[code%diaryFeelingColors.length]);
  element.textContent=name;
  return element;
}
function diaryFeelingSummary(container,record){
  const feelings=diaryFeelings(record);
  if(!feelings.length)return;
  const group=document.createElement('div');
  group.className='diary-feeling-summary';
  for(const feeling of feelings)group.append(diaryFeelingChip(feeling));
  container.append(group);
}
function diaryMood(record,words=false){
  const mood=diaryMoods.find(([name])=>name===record?.mood);
  if(!mood)return null;
  const item=document.createElement('span');
  item.className='diary-mood-mark';
  item.style.setProperty('--mood',mood[2]);
  item.setAttribute('aria-label','Humor: '+mood[0]);
  item.textContent=mood[1]+(words?' '+mood[0]:'');
  return item;
}
const diaryThumbnails=new WeakMap();
let diaryThumbnailQueue=Promise.resolve();
function attachDiaryImage(image,blob,urls,thumbnail=false){
  const assign=source=>{
    const url=URL.createObjectURL(source);
    urls.push(url);
    image.src=url;
  };
  if(!thumbnail){assign(blob);return}
  const load=()=>{
    if(!image.isConnected)return;
    let pending=diaryThumbnails.get(blob);
    if(!pending){
      pending=diaryThumbnailQueue.then(async()=>{
        const bitmap=await createImageBitmap(blob);
        try{
          const scale=Math.min(1,240/Math.max(bitmap.width,bitmap.height));
          const canvas=document.createElement('canvas');
          canvas.width=Math.max(1,Math.round(bitmap.width*scale));
          canvas.height=Math.max(1,Math.round(bitmap.height*scale));
          canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
          return await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.8))||blob;
        }finally{bitmap.close()}
      }).catch(()=>blob);
      diaryThumbnailQueue=pending;
      diaryThumbnails.set(blob,pending);
    }
    pending.then(source=>{if(image.isConnected)assign(source)});
  };
  if('IntersectionObserver'in window){
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();load()}
    },{rootMargin:'60px'});
    observer.observe(image);
  }else requestAnimationFrame(load);
}
function diaryPhotos(record){
  return (record?.attachments||[]).filter(a=>a.blob instanceof Blob&&a.blob.type.startsWith('image/'));
}
function diaryDateLabel(value){
  if(!value)return 'Sem data';
  const label=shortDate(value,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  return label.charAt(0).toUpperCase()+label.slice(1);
}
function diaryIconButton(content,label,action){
  const control=button('',action,'diary-icon');
  control.innerHTML=content;
  control.setAttribute('aria-label',label);
  return control;
}
function diaryNotesOrder(a,b){
  return (b.date||'').localeCompare(a.date||'')||(a.created||0)-(b.created||0)||a.id.localeCompare(b.id);
}
function diaryMenu(back){
  const panel=notesSubdialog('Opções do Diário');
  panel.classList.add('diary-popover');
  add(panel,'Ir para hoje',()=>{
    panel.close();
    day=today();month=new Date();diaryMode='calendar';diarySearch=false;query='';render();
  });
  add(panel,'Escolher mês e ano',()=>{panel.close();diaryJumpMonth()});
  if(back)add(panel,'Voltar à leitura',()=>{panel.close();back()});
}
function diaryJumpMonth(){
  const panel=notesSubdialog('Escolher mês e ano');
  panel.classList.add('diary-popover');
  const chooser=field('month','Mês e ano',date(month).slice(0,7),'month');
  panel.append(chooser);
  add(panel,'Abrir mês',()=>{
    const value=chooser.querySelector('input').value;
    if(!/^\d{4}-\d{2}$/.test(value))throw Error('Escolha um mês e um ano.');
    month=new Date(value+'-01T12:00:00');
    diaryMode='calendar';query='';diarySearch=false;
    panel.close();render();
  },'primary');
}
let diarySearch=false;
function diarySummary(record,timeline=false){
  const surface=document.createElement('article');
  surface.className='diary-day-card'+(timeline?' diary-timeline-card':'');
  const top=document.createElement('div');
  top.className='diary-card-top';
  const stamp=document.createElement('small');
  stamp.textContent=timeline?'Registro pessoal':diaryDateLabel(record.date);
  top.append(stamp);
  const mood=diaryMood(record);
  if(mood)top.append(mood);
  const heading=document.createElement('h2');
  heading.textContent=title(record);
  const excerpt=document.createElement('p');
  excerpt.textContent=shortPreview(String(record.body||'').replace(/(^|\n)#{1,3} /g,'$1').replaceAll('**',''),132);
  surface.append(top,heading);
  if(excerpt.textContent)surface.append(excerpt);
  diaryFeelingSummary(surface,record);
  const photos=diaryPhotos(record);
  if(photos.length){
    const badge=document.createElement('small');
    badge.className='diary-photo-count';
    badge.textContent=photos.length===1?'▧ 1 memória':'▧ '+photos.length+' memórias';
    surface.append(badge);
  }
  const actions=document.createElement('div');
  actions.className='diary-day-actions';
  add(actions,'Ler registro',()=>diaryReader(record.id),'diary-text-action');
  if(!timeline&&diaryEntries(record.date)[0]?.id===record.id)add(actions,'Continuar escrevendo',()=>diaryEditor(record),'diary-action');
  surface.append(actions);
  return surface;
}
function diaryView(){
  main.classList.add('diary-space');
  main.replaceChildren();
  const header=document.createElement('div');
  header.className='diary-heading';
  header.innerHTML='<div><h1>Diário.</h1><p>Um espaço que é só seu.</p></div>';
  const searchButton=diaryIconButton('⌕','Pesquisar no Diário',()=>{
    diarySearch=!diarySearch;
    if(!diarySearch)query='';
    render();
    if(diarySearch)main.querySelector('input[type=search]')?.focus();
  });
  searchButton.setAttribute('aria-expanded',String(diarySearch));
  const controls=document.createElement('div');
  controls.append(searchButton,diaryIconButton('⋯','Opções do Diário',()=>diaryMenu()));
  header.append(controls);main.append(header);
  if(diarySearch){
    const entry=document.createElement('input');
    entry.type='search';
    entry.placeholder='Pesquisar lembranças…';
    entry.setAttribute('aria-label','Pesquisar no Diário');
    entry.value=query;
    entry.oninput=()=>{query=entry.value;render();main.querySelector('input[type=search]')?.focus()};
    main.append(entry);
  }
  segmented(main,[['calendar','Calendário'],['timeline','Linha do tempo']],diaryMode,value=>{diaryMode=value;render()});
  if(diaryMode==='timeline'||query){
    const records=active('diary').filter(r=>!query||match(r)).sort(diaryNotesOrder);
    const timeline=document.createElement('div');
    timeline.className='diary-timeline';
    for(const r of records){
      const row=document.createElement('div');
      const stamp=document.createElement('time');
      stamp.dateTime=r.date||'';
      stamp.innerHTML='<strong>'+esc(r.date?.slice(-2)||'—')+'</strong><small>'+
        esc(r.date?shortDate(r.date,{month:'short'}):'Sem data')+'</small>';
      row.append(stamp,diarySummary(r,true));
      timeline.append(row);
    }
    if(!records.length)tile(main,'<h2>'+ (query?'Nenhum registro encontrado.':'Suas memórias aparecem aqui.')+'</h2>','diary-empty');
    else main.append(timeline);
    return;
  }
  const calendar=calendarSurface(main,month,day,value=>{month=value;render()},value=>{day=value;render()},diaryEntries,true);
  const heading=calendar.querySelector('.calendar-head strong');
  heading.replaceWith(button(heading.textContent,diaryJumpMonth,'diary-calendar-title'));
  const entries=diaryEntries(day);
  if(entries.length){
    main.append(diarySummary(entries[0]));
    if(entries.length>1){
      const old=document.createElement('details');
      old.className='diary-legacy';
      const label=document.createElement('summary');
      label.textContent='Registros antigos desta data ('+(entries.length-1)+')';
      old.append(label);
      for(const record of entries.slice(1))old.append(diarySummary(record,true));
      main.append(old);
    }
  }else{
    const blank=tile(main,'<small>'+esc(diaryDateLabel(day))+'</small><span class="diary-empty-icon">'+tabIcon(2)+
      '</span><h2>Uma página em branco.</h2><p>O que você gostaria de guardar de hoje?</p>','diary-empty');
    add(blank,'Escrever registro',()=>openDiary(day),'diary-action');
  }
}
function diaryFrame(label,back,kind){
  settingsFrame(label,back);
  dlg.classList.add('diary-screen','diary-'+kind);
  return dlg.querySelector('.screen-head');
}
function diaryPhotoViewer(images,index,remove){
  if(!images.length)return;
  const panel=notesSubdialog('Memórias do dia');
  panel.classList.add('diary-screen','diary-viewer');
  const header=panel.querySelector('.notes-panel-head');
  const title=header.querySelector('h2');
  const img=document.createElement('img');
  const controls=document.createElement('div');
  controls.className='diary-photo-navigation';
  panel.append(img,controls);
  let currentUrl;
  const previous=button('‹ Anterior',()=>{index--;draw()},'diary-text-action');
  const next=button('Próxima ›',()=>{index++;draw()},'diary-text-action');
  controls.append(previous,next);
  if(remove){
    const trash=diaryIconButton('<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v8m4-8v8"/></svg>',
      'Remover foto do registro',async()=>{
        if(!await hikkiConfirm('Remover esta foto do registro? A foto original será mantida no aparelho.'))return;
        await remove(images[index]);
        images.splice(index,1);
        if(!images.length){panel.close();return}
        index=Math.min(index,images.length-1);
        draw();
      });
    header.append(trash);
  }
  function draw(){
    if(currentUrl)URL.revokeObjectURL(currentUrl);
    currentUrl=URL.createObjectURL(images[index].blob);
    img.src=currentUrl;
    img.alt=images[index].name||'Foto do Diário';
    title.textContent=(index+1)+' / '+images.length;
    previous.disabled=index===0;
    next.disabled=index===images.length-1;
  }
  function closeWithDiary(){if(!dlg.open&&panel.open)panel.close()}
  dlg.addEventListener('close',closeWithDiary);
  panel.addEventListener('close',()=>{
    if(currentUrl)URL.revokeObjectURL(currentUrl);
    dlg.removeEventListener('close',closeWithDiary);
  },{once:true});
  draw();
}
function diaryReader(id){
  const record=get(id);
  if(!record||record.deleted||locked||!recordVisible(record))return;
  const head=diaryFrame('Minhas memórias',()=>dlg.close(),'reader');
  const photos=diaryPhotos(record);
  const writable=!record.date||diaryEntries(record.date)[0]?.id===id;
  if(writable)head.append(button('Editar',()=>diaryEditor(record),'diary-text-action'));
  const article=document.createElement('article');
  article.className='diary-reading';
  if(photos.length){
    const cover=document.createElement('img');
    cover.className='diary-cover';
    cover.alt='Capa do registro';
    attachDiaryImage(cover,photos[0].blob,dialogUrls);
    article.append(cover);
  }
  const meta=document.createElement('small');
  meta.textContent=diaryDateLabel(record.date);
  const heading=document.createElement('h1');
  heading.textContent=title(record);
  article.append(meta,heading);
  const mood=diaryMood(record,true);
  if(mood)article.append(mood);
  diaryFeelingSummary(article,record);
  const text=document.createElement('div');
  text.className='diary-reading-text';
  text.innerHTML=renderNoteMarkdown(record.body||'');
  article.append(text);
  const attachments=(record.attachments||[]).filter(a=>!photos.includes(a));
  for(const attachment of attachments){
    const file=document.createElement('a');
    file.href=URL.createObjectURL(attachment.blob);
    dialogUrls.push(file.href);
    file.download=attachment.name;
    file.textContent=attachment.name;
    article.append(file);
  }
  let readerAttachments=[...(record.attachments||[])];
  if(photos.length)add(article,'▧ Galeria de memórias · '+photos.length+' ›',()=>diaryPhotoViewer(photos,0,writable?async photo=>{
    const latest=get(id);
    const kept=readerAttachments.filter(value=>value!==photo);
    await save({...latest,attachments:kept});
    readerAttachments=kept;
    render();
    diaryReader(id);
  }:null),'diary-gallery-link');
  if(!writable){
    const legacy=document.createElement('p');
    legacy.className='muted';
    legacy.textContent='Registro histórico da mesma data.';
    article.append(legacy);
  }
  const records=active('diary').sort(diaryNotesOrder);
  const index=records.findIndex(r=>r.id===id);
  const navigation=document.createElement('div');
  navigation.className='diary-photo-navigation';
  const older=button('‹ Anterior',()=>diaryReader(records[index+1].id),'diary-text-action');
  const newer=button('Próximo ›',()=>diaryReader(records[index-1].id),'diary-text-action');
  older.disabled=!records[index+1];newer.disabled=!records[index-1];
  navigation.append(older,newer);
  article.append(navigation);
  dlg.append(article);
}
function diaryEditor(initial){
  if(locked||!recordVisible({type:'diary'}))return hikkiAlert('Área protegida. Abra o Diário primeiro.');
  const canonical=initial.date&&diaryEntries(initial.date)[0];
  if(initial.id&&canonical&&canonical.id!==initial.id)return diaryReader(initial.id);
  const draft={id:uid(),type:'diary',date:today(),created:Date.now(),body:'',...canonical,...initial};
  if(!initial.id&&canonical)Object.assign(draft,canonical);
  draft.moodTags=diaryFeelings(draft);
  draft.attachments=[...(draft.attachments||[])];
  let dirty=false,closed=false,expanded=false,timer,queue=Promise.resolve(true),pending=0;
  const head=diaryFrame(diaryDateLabel(draft.date),()=>leave(),'editor');
  const state=document.createElement('small');
  state.setAttribute('role','status');
  state.textContent=get(draft.id)?'Salvo':'Novo registro';
  const menu=diaryIconButton('⋯','Opções do registro',recordMenu);
  head.append(state,menu);

  const wrapper=document.createElement('div');
  wrapper.className='diary-edit-page';
  const titleInput=document.createElement('textarea');
  titleInput.name='title';
  titleInput.rows=1;
  titleInput.value=draft.title||'';
  titleInput.placeholder='Título da memória';
  titleInput.setAttribute('aria-label','Título do registro');
  titleInput.oninput=()=>{draft.title=titleInput.value;schedule()};
  const moodBox=document.createElement('section');
  moodBox.className='diary-editor-section';
  moodBox.innerHTML='<h2>Como você se sentiu?</h2>';
  const moodPicker=document.createElement('div');
  moodPicker.className='diary-moods';
  const moodName=document.createElement('small');
  moodName.className='diary-mood-name';
  const moodButtons=diaryMoods.map(([name,emoji,color])=>{
    const b=button(emoji,()=>{
      draft.mood=draft.mood===name?'':name;
      drawMood();
      schedule();
    });
    b.title=name;
    b.setAttribute('aria-label',name);
    b.style.setProperty('--mood',color);
    return b;
  });
  moodPicker.append(...moodButtons);
  moodBox.append(moodPicker,moodName);

  const feelings=document.createElement('section');
  feelings.className='diary-editor-section diary-feelings';
  const feelingsHeader=document.createElement('div');
  feelingsHeader.className='diary-section-head';
  feelingsHeader.innerHTML='<h2>O que sentiu hoje?</h2>';
  feelingsHeader.append(diaryIconButton('+','Criar novo sentimento',newFeeling));
  const feelingList=document.createElement('div');
  feelingList.className='diary-feeling-list';
  feelingList.id='diary-feeling-options';
  const expand=diaryIconButton('+','Mostrar todos os sentimentos',()=>{
    expanded=!expanded;
    fitFeelings();
  });
  expand.setAttribute('aria-controls',feelingList.id);
  const count=document.createElement('small');
  feelings.append(feelingsHeader,feelingList,count);

  const text=document.createElement('textarea');
  text.name='body';
  text.className='diary-writing';
  text.value=draft.body||'';
  text.placeholder='O que você gostaria de guardar de hoje?';
  text.setAttribute('aria-label','Conteúdo do registro');
  const undo=[];
  function resizeText(){
    if(!text.isConnected)return;
    text.style.height='auto';
    text.style.height=Math.max(145,text.scrollHeight+3)+'px';
  }
  text.onbeforeinput=()=>undo.push(text.value);
  text.oninput=()=>{draft.body=text.value;resizeText();schedule()};

  const memories=document.createElement('section');
  memories.className='diary-editor-section diary-memories';
  const memoriesHeader=document.createElement('div');
  memoriesHeader.className='diary-section-head';
  memoriesHeader.innerHTML='<h2>Memórias do dia</h2>';
  const picker=document.createElement('input');
  picker.type='file';picker.accept='image/*';picker.multiple=true;picker.hidden=true;
  picker.setAttribute('aria-label','Adicionar fotos');
  memoriesHeader.append(diaryIconButton('+','Anexar fotos',()=>picker.click()));
  const thumbnails=document.createElement('div');
  thumbnails.className='diary-photo-grid';
  memories.append(memoriesHeader,thumbnails,picker);
  picker.onchange=act(async()=>{
    const files=[...picker.files];
    picker.value='';
    if(!files.length)return;
    pending++;
    state.textContent='Carregando fotos…';
    try{
      const additions=[];
      for(const file of files){
        if(!file.type.startsWith('image/'))throw Error('Selecione apenas imagens.');
        additions.push(await prepareAttachment(file));
      }
      draft.attachments.push(...additions);
      dirty=true;
      drawMemories();
    }finally{
      pending--;
      if(dirty)schedule();
      else state.textContent=get(draft.id)?'Salvo':'Novo registro';
    }
  });

  const tools=document.createElement('div');
  tools.className='diary-toolbar';
  for(const [symbol,label,run] of [
    ['B','Negrito',()=>format('**')],['I','Itálico',()=>format('_')],['H','Título de seção',()=>format('## ',true)],
    ['≡','Lista de texto',()=>format('- ',true)],['↶','Desfazer',()=>{
      if(!undo.length)return;
      text.value=draft.body=undo.pop();resizeText();schedule();
    }],
    ['▧','Inserir foto',()=>picker.click()]
  ]){
    const button=diaryIconButton(symbol,label,run);
    if(['B','I','H','≡'].includes(symbol))button.onpointerdown=event=>event.preventDefault();
    tools.append(button);
  }
  const confirm=diaryIconButton('✓','Salvar e fechar',()=>leave(true));
  confirm.classList.add('diary-action');
  tools.append(confirm);
  wrapper.append(titleInput,moodBox,feelings,text,memories);
  dlg.append(wrapper,tools);

  let thumbnailUrls=[];
  const observer=new ResizeObserver(fitFeelings);
  observer.observe(feelingList);
  const onVisibility=()=>{if(document.hidden&&dirty&&!pending)persist()};
  document.addEventListener('visibilitychange',onVisibility);
  function onClose(){
    if(dlg.open&&dlg.contains(wrapper))return;
    observer.disconnect();
    thumbnailUrls.forEach(URL.revokeObjectURL);
    document.removeEventListener('visibilitychange',onVisibility);
    dlg.removeEventListener('close',onClose);
    closed=true;
    clearTimeout(timer);
  }
  dlg.addEventListener('close',onClose);

  function schedule(){
    if(closed)return;
    dirty=true;
    state.textContent='Salvando…';
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!pending)persist()},350);
  }
  function persist(){
    clearTimeout(timer);
    if(pending)return Promise.resolve(false);
    if(!dirty)return queue;
    // A blank day stays blank until there is something to preserve.
    if(!get(draft.id)&&!draft.title?.trim()&&!draft.body?.trim()&&!draft.mood&&!draft.moodTags.length&&!draft.attachments.length){
      dirty=false;
      state.textContent='Novo registro';
      return queue;
    }
    const snapshot=structuredClone(draft);
    dirty=false;
    queue=queue.then(()=>save(snapshot)).then(()=>{
      if(!dirty&&!closed)state.textContent='Salvo';
      return true;
    }).catch(error=>{
      dirty=true;
      state.textContent='Falha ao salvar';
      hikkiAlert(error.message||'Não foi possível salvar o registro.');
      return false;
    });
    return queue;
  }
  async function leave(force=false){
    if(pending){hikkiAlert('Aguarde o processamento das fotos.');return false}
    if(force&&dirty)state.textContent='Salvando…';
    if(!await persist())return false;
    if(draft.date){
      day=draft.date;
      month=new Date(day+'T12:00:00');
    }
    dlg.close();render();
    return true;
  }
  function format(mark,prefix=false){
    const start=text.selectionStart,end=text.selectionEnd;
    undo.push(text.value);
    if(prefix){
      const line=text.value.lastIndexOf('\n',Math.max(-1,start-1))+1;
      text.setRangeText(mark,line,line,'preserve');
    }else text.setRangeText(mark+text.value.slice(start,end)+mark,start,end,'select');
    draft.body=text.value;
    text.focus();resizeText();schedule();
  }
  function drawMood(){
    moodButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(diaryMoods[i][0]===draft.mood)));
    moodName.textContent=draft.mood||'Humor opcional';
  }
  function drawFeelings(){
    const selection=new Set(draft.moodTags.map(diaryFeelingKey));
    const names=diaryFeelingNames(draft);
    feelingList.replaceChildren(...names.map(name=>{
      const key=diaryFeelingKey(name);
      const option=diaryFeelingChip(name,button('',()=>{
        const focus=option.dataset.feeling;
        draft.moodTags=selection.has(key)?draft.moodTags.filter(value=>diaryFeelingKey(value)!==key):[...draft.moodTags,name];
        drawFeelings();schedule();
        [...feelingList.children].find(element=>element.dataset.feeling===focus&&!element.hidden)?.focus();
      }));
      option.dataset.feeling=key;
      option.setAttribute('aria-pressed',String(selection.has(key)));
      return option;
    }),expand);
    count.textContent=selection.size+' '+(selection.size===1?'sentimento selecionado':'sentimentos selecionados');
    fitFeelings();
  }
  function fitFeelings(){
    const chips=[...feelingList.querySelectorAll('.diary-feeling')];
    chips.forEach(chip=>chip.hidden=false);
    expand.hidden=true;
    expand.textContent=expanded?'−':'+';
    expand.setAttribute('aria-label',expanded?'Recolher sentimentos':'Mostrar todos os sentimentos');
    expand.setAttribute('aria-expanded',String(expanded));
    const width=feelingList.clientWidth;
    if(!width||!chips.length)return;
    const gap=parseFloat(getComputedStyle(feelingList).columnGap)||0;
    const sizes=chips.map(chip=>chip.getBoundingClientRect().width);
    const fits=(values)=>{
      let line=1,used=0;
      for(const size of values){
        if(used&&used+gap+size>width+.25){line++;used=0}
        used+=size+(used?gap:0);
      }
      return line<=2;
    };
    if(expanded){expand.hidden=false;return}
    if(fits(sizes))return;
    expand.hidden=false;
    const reserve=expand.getBoundingClientRect().width;
    let visible=sizes.length-1;
    while(visible>0&&!fits([...sizes.slice(0,visible),reserve]))visible--;
    chips.slice(visible).forEach(chip=>chip.hidden=true);
  }
  function newFeeling(){
    const panel=notesSubdialog('Novo sentimento');
    panel.classList.add('diary-popover');
    const input=field('name','Nome do sentimento','');
    const entry=input.querySelector('input');
    entry.maxLength=64;
    const error=document.createElement('small');
    error.setAttribute('role','status');
    panel.append(input,error);
    add(panel,'Criar sentimento',async()=>{
      const title=entry.value.trim().replace(/\s+/g,' ');
      const key=diaryFeelingKey(title);
      if(!key){error.textContent='Informe um nome.';entry.focus();return}
      if(diaryFeelingNames(draft).some(name=>diaryFeelingKey(name)===key)){
        error.textContent='Esse sentimento já existe.';entry.focus();return;
      }
      await save({id:'diary-feeling:'+encodeURIComponent(key),type:'diaryFeeling',title,created:Date.now()});
      expanded=true;
      panel.close();drawFeelings();
      [...feelingList.children].find(element=>element.dataset.feeling===key)?.focus();
    },'diary-action');
    entry.focus();
  }
  function drawMemories(){
    thumbnailUrls.forEach(URL.revokeObjectURL);
    thumbnailUrls=[];
    thumbnails.replaceChildren();
    const photos=diaryPhotos(draft);
    photos.forEach((attachment,index)=>{
      const image=document.createElement('img');
      image.alt='';
      attachDiaryImage(image,attachment.blob,thumbnailUrls,true);
      const thumb=button('',()=>diaryPhotoViewer(photos,index,async photo=>{
        const previous=draft.attachments;
        draft.attachments=previous.filter(value=>value!==photo);
        dirty=true;
        if(!await persist()){
          draft.attachments=previous;
          throw Error('A foto foi mantida.');
        }
        drawMemories();
      }),'diary-thumb');
      thumb.setAttribute('aria-label','Abrir foto '+(index+1)+(index===0?', capa':''));
      thumb.append(image);
      if(index===0){
        const label=document.createElement('small');
        label.textContent='Capa';
        thumb.append(label);
      }
      thumbnails.append(thumb);
    });
    add(thumbnails,'＋ Adicionar',()=>picker.click(),'diary-thumb diary-add-photo');
  }
  function recordMenu(){
    const panel=notesSubdialog('Opções do registro');
    panel.classList.add('diary-popover');
    const dateInput=field('date','Data do registro',draft.date,'date');
    panel.append(dateInput);
    add(panel,'Alterar data',()=>{
      const value=dateInput.querySelector('input').value;
      if(!value)throw Error('Informe uma data.');
      if(diaryEntries(value).some(item=>item.id!==draft.id))throw Error('Já existe um registro nessa data.');
      draft.date=value;
      head.querySelector('h2').textContent=diaryDateLabel(value);
      panel.close();schedule();
    });
    add(panel,'Adicionar lembrete',async()=>{
      if(!get(draft.id)&&!draft.title?.trim()&&!draft.body?.trim()&&!draft.mood&&!draft.moodTags.length&&!draft.attachments.length){
        throw Error('Escreva ou adicione uma memória antes de vincular um lembrete.');
      }
      if(!await persist())return;
      panel.close();dlg.close();
      edit('reminder',{link:draft.id,date:today(),title:title(draft)});
    });
    if(get(draft.id))add(panel,'Mover para lixeira',async()=>{
      if(!await hikkiConfirm('Mover este registro para a lixeira?')||!await persist())return;
      await save({...get(draft.id),deleted:true});
      panel.close();dlg.close();render();
    },'danger');
  }
  drawMood();drawFeelings();drawMemories();resizeText();
}
async function prepareAttachment(a){const original=a;const bytes=await original.arrayBuffer();if(!bytes.byteLength)throw Error('Arquivo vazio. Selecione outra imagem.');a=new File([bytes],original.name,{type:original.type});if(!localStorage.getItem('compressImages')||!['image/jpeg','image/png','image/webp'].includes(a.type)||a.size<250000)return {name:a.name,blob:new Blob([bytes],{type:a.type})};try{const im=await createImageBitmap(a);const scale=Math.min(1,1600/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);im.close();const b=await new Promise(ok=>c.toBlob(ok,'image/webp',.85));if(b&&b.type==='image/webp'&&b.size<a.size)return {name:a.name.replace(/\.[^.]+$/,'')+'.webp',blob:b}}catch(e){console.warn(e)}return {name:a.name,blob:new Blob([bytes],{type:a.type})}}function field(name,label,value='',kind='text',options=[]){const l=document.createElement('label');l.textContent=label;const e=document.createElement(kind==='textarea'?'textarea':kind==='select'?'select':'input');e.name=name;if(kind==='select'){for(const [v,t] of options)e.add(new Option(t,v));}else if(kind!=='textarea')e.type=kind;if(kind==='checkbox'){e.checked=!!value;e.className='check'}else e.value=value??'';l.append(e);return l}const folderColors=['#C6ADFA','#8CB6EE','#91C9AA','#E7B47F','#E49EB8','#B5BAC8'];const folderIcons={folder:'M3 6h7l2 3h9v11H3z',code:'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',book:'M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3z',game:'M6.5 7h11a4 4 0 0 1 3.9 3.3l1.1 6a2.7 2.7 0 0 1-4.6 2.4L15 16H9l-2.9 2.7a2.7 2.7 0 0 1-4.6-2.4l1.1-6A4 4 0 0 1 6.5 7zM7.5 10v5M5 12.5h5M16 10.5h.01M19 13.5h.01',music:'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3h3M20 16a3 3 0 1 1-3-3h3',heart:'M12 21L3 12C-2 4 8 0 12 7c4-7 14-3 9 5z',work:'M3 7h18v14H3zM8 7V3h8v4M3 13h18',idea:'M9 18h6M10 22h4M8 15a7 7 0 1 1 8 0l-1 3H9z',art:'M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-4-5-6-9-6zM7 10h.01M11 7h.01M16 8h.01',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',pin:'M8 3h8l-1 7 4 4v2H5v-2l4-4zM12 16v6'};function folderGlyph(key,color){const path=Object.prototype.hasOwnProperty.call(folderIcons,key)?folderIcons[key]:folderIcons.folder;return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="'+(folderColors.includes(color)?color:'currentColor')+'" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'}function folderStyle(f,r,reminder=false){const box=document.createElement('div');box.className='folder-style';const preview=document.createElement('div');preview.className='folder-preview';box.append(preview);for(const [key,values,labels] of [['folderColor',folderColors,['Lilás','Azul','Verde','Laranja','Rosa','Cinza']],['folderIcon',reminder?['bell','heart','book','game','pill','calendar','code','wallet','cart','cake','dumbbell','moon','money']:Object.keys(folderIcons).slice(0,9),reminder?['Sino','Coração','Livro','Jogos','Remédio','Calendário','Código','Carteira','Compras','Aniversário','Exercício','Lua','Dinheiro']:['Pasta','Código','Livro','Jogos','Música','Coração','Trabalho','Ideia','Arte']]]){const input=document.createElement('input');input.type='hidden';input.name=key;input.value=values.includes(r[key])?r[key]:values[0];box.append(input);const label=document.createElement('p');label.textContent=key==='folderColor'?'Cor':'Ícone';box.append(label);const group=document.createElement('div');group.className='folder-options';box.append(group);values.forEach((v,i)=>{const b=document.createElement('button');b.type='button';b.title=labels[i];b.setAttribute('aria-label',labels[i]);b.dataset.value=v;if(key==='folderColor'){b.className='color-choice';b.style.background=v;b.textContent='✓'}else b.innerHTML=folderGlyph(v);b.onclick=()=>{input.value=v;refresh();input.dispatchEvent(new Event('input',{bubbles:true}))};group.append(b)})}f.append(box);function refresh(){preview.innerHTML=folderGlyph(f.elements.folderIcon.value,f.elements.folderColor.value);const name=document.createElement('strong');name.textContent=f.elements.title.value||(reminder?'Novo lembrete':'Nova pasta');preview.append(name);box.querySelectorAll('.folder-options button').forEach(b=>{const on=b.dataset.value===f.elements.folderColor.value||b.dataset.value===f.elements.folderIcon.value;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))})}f.elements.title.addEventListener('input',refresh);refresh()}function noteToggles(f){const group=document.createElement('div');group.className='note-toggles';for(const [key,icon,on,off] of [['favorite','star','Favoritada','Favoritar'],['pin','pin','Fixada','Fixar']]){const input=f.elements[key];const label=input.closest('label');if(label)label.hidden=true;else input.hidden=true;const b=document.createElement('button');b.type='button';b.className='editor-icon';function refresh(){b.innerHTML=folderGlyph(icon)+'<span class="tool-caption">'+(input.checked?on:off)+'</span>';b.classList.toggle('selected',input.checked);b.setAttribute('aria-pressed',String(input.checked))}b.onclick=()=>{input.checked=!input.checked;refresh();input.dispatchEvent(new Event('input',{bubbles:true}))};refresh();group.append(b)}f.elements.tasks.closest('label')?.before(group);if(!group.isConnected)f.append(group)}
Object.assign(folderIcons,{money:'M12 2v20M17 6H9a4 3 0 0 0 0 6h6a4 3 0 0 1 0 6H7',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',pill:'M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0M9 9l6 6',calendar:'M3 5h18v16H3zM7 2v6M17 2v6M3 10h18',wallet:'M3 5h18v15H3zM21 11h-7v5h7',cart:'M2 3h3l3 13h11l3-10H6M9 21h.01M19 21h.01',cake:'M3 12h18v9H3zM12 12V6M12 2v1M3 16h18',dumbbell:'M2 9v6M6 6v12M18 6v12M22 9v6M6 12h12',moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z'});
let notesFilter='Todos';
function reminderDate(r){const tomorrow=shift(today(),1);return [r.date===today()?'Hoje':r.date===tomorrow?'Amanhã':r.date?new Date(r.date+'T12:00:00').toLocaleDateString('pt-BR',{day:'numeric',month:'long'}):'Sem data',r.time].filter(Boolean).join(' · ')}

let teamBusy=false,teamExpanded=false,teamFilter='next',teamAttempt=0,teamError='',teamFailures=0;
function teamCache(){try{return JSON.parse(localStorage.getItem('hikkiTeamCache')||'{}')}catch{return {}}}
let sportsImageDb;
function openSportsImages(){if(!sportsImageDb)sportsImageDb=new Promise((resolve,reject)=>{const req=indexedDB.open('hikki-sports-images',1);req.onupgradeneeded=()=>req.result.createObjectStore('crests');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}).catch(e=>{sportsImageDb=null;throw e});return sportsImageDb}
async function sportsImageRead(url){const db=await openSportsImages();return new Promise((resolve,reject)=>{const req=db.transaction('crests').objectStore('crests').get(url);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function sportsImageWrite(url,blob){const db=await openSportsImages();return new Promise((resolve,reject)=>{const tx=db.transaction('crests','readwrite'),store=tx.objectStore('crests');store.put({blob,at:Date.now()},url);const req=store.openCursor();let count=0;req.onsuccess=()=>{const c=req.result;if(!c)return;if(Date.now()-c.value.at>30*86400000||++count>150)c.delete();c.continue()};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
async function cachedSportsImage(url){try{const hit=await sportsImageRead(url);if(hit?.blob&&Date.now()-hit.at<30*86400000)return URL.createObjectURL(hit.blob);const response=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!response.ok)return url;const blob=await response.blob();if(!/^image\/(png|jpeg|webp|gif)$/.test(blob.type)||blob.size>524288||!blob.size)return url;await sportsImageWrite(url,blob);return URL.createObjectURL(blob)}catch{return url}}
function sportsConfig(){try{return JSON.parse(localStorage.getItem('hikkiSportsConfig')||'{}')}catch{return {}}}
async function refreshSportsConfig(){const old=sportsConfig();if(Date.now()-(old.at||0)<86400000)return;try{const url='https://odeiohikki.github.io/Hikki-Notes/sports-config.json';let data;const http=window.Capacitor?.Plugins?.CapacitorHttp;if(window.Capacitor?.isNativePlatform?.()&&http){const r=await http.get({url,connectTimeout:5000,readTimeout:5000,responseType:'json'});if(r.status!==200)return;data=typeof r.data==='string'?JSON.parse(r.data):r.data}else{const r=await fetch(url,{signal:AbortSignal.timeout(5000),cache:'no-store'});if(!r.ok)return;data=await r.json()}if(data.version!==1||!data.crests||typeof data.crests!=='object')return;const crests=Object.fromEntries(Object.entries(data.crests).filter(([k,v])=>k.length<100&&typeof v==='string'&&/^https:\/\/(?:a\.espncdn\.com|upload\.wikimedia\.org|www\.thesportsdb\.com|r2\.thesportsdb\.com)\//.test(v)));localStorage.setItem('hikkiSportsConfig',JSON.stringify({at:Date.now(),crests}))}catch{}}
function sportsCrest(team){return team.logo||team.logos?.[0]?.href||(team.id?'https://a.espncdn.com/i/teamlogos/soccer/500/'+encodeURIComponent(team.id)+'.png':'')}
async function teamRequest(path){const url='https://site.api.espn.com/apis/site/v2/sports/soccer/'+path;const native=window.Capacitor?.isNativePlatform?.();if(native){const http=window.Capacitor?.Plugins?.CapacitorHttp;if(!http?.get)throw Error('Transporte HTTP nativo indisponível.');let res;try{res=await http.get({url,headers:{Accept:'application/json'},connectTimeout:15000,readTimeout:20000,responseType:'json'})}catch(e){throw Error('Falha de conexão nativa com ESPN: '+String(e?.message||e))}if(res.status<200||res.status>=300)throw Error('ESPN: HTTP '+res.status);const data=typeof res.data==='string'?JSON.parse(res.data):res.data;if(!data||typeof data!=='object')throw Error('Resposta inválida da ESPN');return data}const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const res=await fetch(url,{signal:controller.signal});if(!res.ok)throw Error('ESPN: HTTP '+res.status);return await res.json()}catch(e){throw Error('Conexão web com ESPN: '+e.message)}finally{clearTimeout(timer)}}
const sportAlertKinds=[
  ['start','Início da partida',true],['goals','Gols do Palmeiras',true],['opponent','Gols do adversário',true],
  ['correction','Correções de placar',true],['interval','Intervalo',false],['second','Segundo tempo',false],
  ['end','Fim da partida',true],['schedule','Alterações de data e horário',true]
];
function teamScreen(title,back){
  settingsFrame(title,back);
  dlg.classList.add('sport-screen');
  const root=document.createElement('div');
  root.className='sport-settings';
  dlg.append(root);
  return root;
}
function teamSettings(){
  const root=teamScreen('Preferências esportivas',()=>dlg.close());
  const club=tile(root,'<div class="sport-module-label">Clube acompanhado</div><strong>Palmeiras</strong>','sport-club');
  club.prepend(sportCrest('Palmeiras',homeTeamInfo()?.crest));
  const timing=tile(root,'<h2>Lembretes de partidas</h2>','sport-setting-card');
  const auto=field('teamAuto','Criar lembretes automaticamente',localStorage.getItem('hikkiTeamAuto')==='1','checkbox');
  const leads=teamLeadOptions.map(([n,label])=>[String(n),label]);
  if(!leads.some(([n])=>Number(n)===teamLead()))leads.push([String(teamLead()),teamLead()?teamLead()+' minutos':'No início']);
  const lead=field('teamLead','Avisar antes da partida',String(teamLead()),'select',leads);
  timing.append(auto,lead);
  const alerts=tile(root,'<h2>Alertas via Firebase</h2>','sport-setting-card');
  const sports=window.Capacitor?.Plugins?.HikkiSports;
  const fields=new Map();
  for(const [kind,label,suggested] of sportAlertKinds){
    const toggle=field(kind,label,suggested,'checkbox');
    const input=toggle.querySelector('input');
    input.disabled=true;
    fields.set(kind,input);
    alerts.append(toggle);
  }
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.textContent=sports?'Consultando preferências salvas…':'Configuração disponível no Android com Firebase.';
  alerts.append(status);
  let initial=null;
  sports?.status?.().then(state=>{
    initial=state;
    for(const [kind,input] of fields){
      const suggestion=sportAlertKinds.find(([key])=>key===kind)[2];
      input.checked=state.configured===false?suggestion:!!state[kind];
      input.disabled=!(kind in state);
    }
    status.textContent=state.configured===false?'Preferências sugeridas. Salve para solicitar as inscrições.':'Preferências do dispositivo.';
  }).catch(()=>{status.textContent='Firebase indisponível nesta instalação.'});
  const sync=tile(root,'<h2>Sincronização</h2><p>Fonte de dados · ESPN</p>','sport-setting-card');
  const automatic=field('sportAutoSync','Sincronização automática',localStorage.getItem('hikkiTeamAutoSync')!=='0','checkbox');
  sync.append(automatic);
  add(sync,'Diagnóstico esportivo',teamDiagnostic);
  if(localStorage.getItem('hikkiDev')==='1')add(sync,'Prévia das notificações',teamNotificationPreview);
  const saveButton=button('Salvar preferências',async()=>{
    localStorage.setItem('hikkiTeamAuto',auto.querySelector('input').checked?'1':'0');
    localStorage.setItem('hikkiTeamLead',lead.querySelector('select').value);
    localStorage.setItem('hikkiTeamAutoSync',automatic.querySelector('input').checked?'1':'0');
    saveButton.disabled=true;
    const failed=[];
    try{
      await refreshTeamReminders(teamCache().games||[]);
      if(initial)for(const [kind,input] of fields){
        if(input.disabled||initial.configured!==false&&!!initial[kind]===input.checked)continue;
        try{await sports.setEnabled({kind,enabled:input.checked});initial[kind]=input.checked}
        catch{failed.push(sportAlertKinds.find(([value])=>value===kind)[1])}
      }
      if(failed.length){status.textContent='Inscrições não confirmadas: '+failed.join(', ');return}
      dlg.close();render();
      if(auto.querySelector('input').checked)await teamSync(true);
    }finally{saveButton.disabled=false}
  },'primary');
  root.append(saveButton);
}
async function sportsServiceHealth(){
  const url='https://hikki-notes-sports.odeiohikki.workers.dev/health';
  const http=window.Capacitor?.Plugins?.CapacitorHttp;
  let data;
  if(window.Capacitor?.isNativePlatform?.()&&http){
    const response=await http.get({url,connectTimeout:8000,readTimeout:8000,responseType:'json'});
    if(response.status!==200)throw Error('HTTP '+response.status);
    data=typeof response.data==='string'?JSON.parse(response.data):response.data;
  }else{
    const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    data=await response.json();
  }
  if(data.service!=='Hikki Notes Sports'||data.kv!==true)throw Error('Resposta não verificável');
  return data;
}
function teamDiagnostic(){
  const root=teamScreen('Diagnóstico esportivo',teamSettings);
  const labels=['Conexão com a ESPN','Serviço esportivo','Registro no Firebase','Permissão Android','Canal de notificações',
    'Monitoramento de partidas','Último evento detectado','Último envio aceito pelo FCM','Última mensagem recebida'];
  const list=tile(root,'','sport-diagnostic');
  const values=new Map();
  for(const label of labels){
    const row=document.createElement('div');
    row.innerHTML='<strong>'+label+'</strong><small>Aguardando diagnóstico</small>';
    list.append(row);values.set(label,row.lastChild);
  }
  const show=(i,text)=>{values.get(labels[i]).textContent=text};
  const stamp=at=>Number.isFinite(at)&&at>0?new Date(at).toLocaleString('pt-BR'):'hora não informada';
  const state=(value,yes,no)=>value===true?yes:value===false?no:'Não verificável';
  const sports=window.Capacitor?.Plugins?.HikkiSports;
  const diagnose=button('Executar diagnóstico completo',async()=>{
    diagnose.disabled=true;
    for(const value of values.values())value.textContent='Consultando…';
    try{
      const [espn,server,native]=await Promise.allSettled([
        teamRequest('all/scoreboard?limit=1'),sportsServiceHealth(),sports?.status?.()
      ]);
      show(0,espn.status==='fulfilled'&&Array.isArray(espn.value?.events)?'Verificada · '+stamp(Date.now()):'Falha ou resposta inválida');
      const health=server.status==='fulfilled'?server.value:null;
      const failure=server.status==='rejected'&&/^HTTP \d{3}$/.test(server.reason?.message||'')?' · '+server.reason.message:'';
      show(1,health?'Verificado · versão '+(Number(health.version)||'não informada')+' · '+stamp(Date.now()):'Indisponível'+failure);
      const device=native.status==='fulfilled'?native.value:null;
      show(2,state(device?.registered,'Registro disponível','Registro indisponível')+' · Servidor: '+state(health?.firebase,'autorização verificada','falha de autorização'));
      show(3,state(device?.permission,'Notificações autorizadas','Bloqueadas no Android'));
      show(4,state(device?.channelEnabled,'Canal ativo','Canal bloqueado'));
      const monitor=health?.monitor;
      show(5,monitor?.at?(monitor.error?'Falha relatada · ':'Última execução · ')+stamp(monitor.at):'Não verificável');
      show(6,sportObservation(monitor?.lastDetected));
      show(7,sportObservation(monitor?.lastAccepted));
      show(8,device?.lastReceivedAt?'Observada pelo app · '+stamp(device.lastReceivedAt):'Recebimento não verificável');
    }finally{diagnose.disabled=false}
  },'primary');
  root.append(diagnose);
  if(localStorage.getItem('hikkiDev')==='1')add(root,'Preparar teste via Firebase',async()=>{
    if(!sports?.setRemoteTest)return hikkiAlert('Teste remoto exige Android e envio autenticado no Firebase.');
    if(!await hikkiConfirm('Preparar um tópico temporário para o teste? Nenhuma mensagem será enviada pelo aplicativo.'))return;
    const session=await sports.setRemoteTest({enabled:true});
    if(!session.topic)throw Error('Inscrição de teste não confirmada.');
    const panel=notesSubdialog('Teste Firebase autorizado');
    panel.classList.add('sport-screen');
    const info=document.createElement('p');
    info.textContent='Use um remetente autenticado do projeto hikki-notes para enviar ao tópico temporário. Tópico: '+session.topic;
    panel.append(info);
    add(panel,'Encerrar inscrição de teste',async()=>{await sports.setRemoteTest({enabled:false});panel.close()});
  });
  if(localStorage.getItem('hikkiDev')==='1')add(root,'Simular partida completa',()=>sportsSimulator(true));
  add(root,'Copiar relatório técnico',async()=>{
    const lines=labels.map(label=>label+' — '+values.get(label).textContent);
    await navigator.clipboard.writeText(APP_VERSION+' · '+new Date().toISOString()+'\n'+lines.join('\n'));
    hikkiAlert('Relatório copiado.');
  });
}
function teamNotificationPreview(){
  const root=teamScreen('Prévia das notificações',teamSettings);
  tile(root,'<p>Exemplos de apresentação. Nenhum aviso será enviado.</p>','sport-empty');
  for(const [label,body] of [['Lembrete de partida','O Verdão entra em campo em breve.'],['Início','Começou a partida!'],
    ['Gol','GOOOOL DO VERDÃO!'],['Correção','O placar foi corrigido.'],['Fim de jogo','Confira o resultado na central.']]){
    tile(root,'<small>HIKKI NOTES · MEU TIME</small><h2>'+label+'</h2><p>'+body+'</p>','sport-setting-card');
  }
  sectionHeader(root,'Identidade no Android');
  const icons=[
    ['Hikki Notes', 'M11,22V13C5,13 2,9 2,4C7,4 11,6 12,10C13,5 17,3 22,3C22,9 18,13 13,13V22Z'],
    ['Lembretes', 'M12,2A2,2 0 0,1 14,4V5C17,6 18,9 18,12V16L21,19H3L6,16V12C6,9 7,6 10,5V4A2,2 0 0,1 12,2ZM9,20H15A3,3 0 0,1 9,20Z'],
    ['Estudos', 'M1,9L12,3L23,9L12,15ZM5,13L12,17L19,13V18Q12,24 5,18ZM21,12L23,11V19H21Z'],
    ['Diário', 'M2,4Q7,2 11,6V21Q7,17 2,19ZM22,4Q17,2 13,6V21Q17,17 22,19Z'],
    ['Meu Time', 'M12,2A10,10 0 1,1 12,22A10,10 0 1,1 12,2ZM12,4A8,8 0 1,0 12,20A8,8 0 1,0 12,4ZM12,8L16,11L14.5,16H9.5L8,11ZM10,4H14L12,7ZM4,9L7,11L6,15L4,13ZM20,9L17,11L18,15L20,13ZM7,18L9,17L11,20H9ZM17,18L15,17L13,20H15Z']
  ];
  for(const [label,path] of icons){
    const row=tile(root,'','sport-icon-preview');
    row.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="'+path+'"/></svg><span>'+label+'</span>';
  }
}
function sportObservation(event){
  return event?.at?event.kind+' · partida '+event.matchId+' · '+new Date(event.at).toLocaleString('pt-BR'):'desconhecida';
}
function parseEspnGames(events,id){return events.flatMap(e=>{const c=e.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away');if(!h?.team||!a?.team||![h,a].some(x=>String(x.team.id)===String(id))||!e.id)return [];const t=c.status?.type||e.status?.type||{},score=x=>x.score?.value??x.score?.displayValue??x.score??null;return [{id:'espn-'+e.id,date:e.date,status:/POSTPONED|CANCELED|CANCELLED|ABANDONED|SUSPENDED/i.test(t.name||'')?'OFF':t.state==='in'?'LIVE':t.completed?'FT':t.name==='STATUS_SCHEDULED'?(e.timeValid===false||c.timeValid===false||!Number.isFinite(Date.parse(e.date))?'TBD':'NS'):'TBD',home:h.team.displayName||h.team.name,away:a.team.displayName||a.team.name,homeId:h.team.id,awayId:a.team.id,league:e.league?.name||e.league?.displayName||e.leagues?.[0]?.name||e.season?.name||'Futebol',homeLogo:sportsCrest(h.team),awayLogo:sportsCrest(a.team),rawStatus:t.name||'',clock:c.status?.displayClock||e.status?.displayClock||'',detail:t.detail||t.description||'',lastEvent:c.lastPlay||e.lastPlay||null,leagueId:e.league?.slug||'',goals:{home:score(h),away:score(a)},winner:h.winner===true?'home':a.winner===true?'away':null}]})}
async function teamSync(silent=false){if(teamBusy)return;teamBusy=true;teamError='';teamAttempt=Date.now();if(tab===3&&!dlg.open)render();try{await refreshSportsConfig();const savedId=localStorage.getItem('hikkiEspnTeamId');const list=savedId?null:await teamRequest('bra.1/teams?limit=100&lang=pt&region=br');const team=savedId?{id:savedId}:list.sports?.flatMap(s=>s.leagues||[]).flatMap(l=>l.teams||[]).map(x=>x.team).find(t=>/palmeiras/i.test(t.displayName||t.name||''));if(!team?.id)throw Error('Palmeiras não encontrado na ESPN.');localStorage.setItem('hikkiEspnTeamId',String(team.id));const base='all/teams/'+encodeURIComponent(team.id)+'/schedule?lang=pt&region=br';const espnDay=new Date().toISOString().slice(0,10).replaceAll('-','');
const [future,past,history,scoreboard]=await Promise.allSettled([
  teamRequest(base+'&fixture=true'),teamRequest(base),teamRequest(base+'&fixture=false'),
  teamRequest('all/scoreboard?dates='+espnDay+'&limit=200&lang=pt&region=br')
]);
const events=result=>result.status==='fulfilled'&&Array.isArray(result.value.events)?result.value.events:null;
if(![future,scoreboard,past,history].some(result=>events(result)))throw Error('Não foi possível consultar os próximos jogos na ESPN.');
const parsed=parseEspnGames([...(events(future)||[]),...(events(history)||[]),...(events(past)||[]),...(events(scoreboard)||[])],team.id)
  .map(game=>({...game,observedAt:Date.now()})).sort((a,b)=>Number(a.status==='FT'||a.status==='LIVE')-Number(b.status==='FT'||b.status==='LIVE'));const previous=teamCache().games||[];const merged=new Map(previous.map(g=>[g.id,g]));
for(const game of parsed){
  const old=merged.get(game.id);
  if(old?.date===game.date&&(old.status==='FT'&&game.status!=='FT'||
    old.status==='LIVE'&&['NS','TBD'].includes(game.status)))continue;
  merged.set(game.id,game);
}
const clean=[...merged.values()].filter(g=>g.status==='TBD'&&!Number.isFinite(Date.parse(g.date))||Date.parse(g.date)>Date.now()-30*86400000&&Date.parse(g.date)<Date.now()+90*86400000).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
await refreshTeamReminders(clean);
localStorage.setItem('hikkiTeamCache',JSON.stringify({games:clean,at:Date.now(),team:{id:team.id,name:team.displayName||team.name||(String(teamCache().team?.id)===String(team.id)?teamCache().team.name:undefined),crest:sportsCrest(team)}}));teamFailures=0;if(tab===0&&!dlg.open&&!locked)render();if(!silent)hikkiAlert('Calendário sincronizado: '+clean.length+' partidas.')}catch(error){teamFailures++;teamError='Não foi possível atualizar a ESPN. Confira a conexão e tente novamente.';if(!silent)throw error}finally{teamBusy=false;if(tab===3&&!dlg.open)render()}}
function liveFresh(game){
  return Number.isFinite(game.observedAt)&&Date.now()>=game.observedAt&&Date.now()-game.observedAt<3*60_000;
}
function matchTimeline(root,data){
  const plays=Array.isArray(data.keyEvents)?data.keyEvents:[];
  const minute=p=>{
    const m=/^(\d+)(?:\+(\d+))?/.exec(p.clock?.displayValue||'');
    return m?Number(m[1])+Number(m[2]||0)/100:Infinity;
  };
  const periodOf=p=>Number(p.period?.number??p.period)||0;
  const events=plays.filter(p=>p.scoringPlay||/goal|card|gol|cartão|substitution|substitui|penalty|pênalti/i.test(p.type?.text||''))
    .sort((a,b)=>(periodOf(a)&&periodOf(b)?periodOf(a)-periodOf(b):0)||minute(a)-minute(b));
  const broadcasts=data.header?.competitions?.[0]?.broadcasts?.flatMap(b=>b.names||[])||[];
  root.replaceChildren();
  if(!events.length)root.textContent='Eventos detalhados indisponíveis.';
  let currentHalf;
  for(const play of events){
    const played=minute(play);
    const period=periodOf(play);
    const half=period===1?'Primeiro tempo':period===2?'Segundo tempo':period>=3?'Tempo adicional':Number.isFinite(played)?played<46?'Primeiro tempo':played<91?'Segundo tempo':'Tempo adicional':'Tempo não informado';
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
    const kind=play.type?.text||'';
    const substitution=/substitution|substitui/i.test(kind);
    const symbol=play.scoringPlay?'⚽':substitution?'↔':/red|vermelho/i.test(kind)?'🟥':/card|cartão/i.test(kind)?'🟨':'•';
    const score=play.scoringPlay&&play.homeScore!=null&&play.awayScore!=null?play.homeScore+' × '+play.awayScore:'';
    row.textContent=[symbol,clock,play.team?.displayName||play.team?.name,cleaned,score].filter(Boolean).join(' · ');
    root.append(row);
  }
  if(broadcasts.length){
    const broadcast=document.createElement('span');
    broadcast.className='match-event';
    broadcast.textContent='Transmissão informada '+broadcasts.join(', ');
    root.append(broadcast);
  }
}
let pendingMatch=null,openingMatch=false,pendingNoteReminder=null;
function openLinkedNote(){
  if(locked||!db||dlg.open||!pendingNoteReminder)return;
  const reminder=get(pendingNoteReminder);
  const note=reminder&&!reminder.deleted&&!reminder.done&&!reminder.privateReminder?get(reminder.link):null;
  if(note?.type!=='note'||note.deleted||hiddenByParent(note)){pendingNoteReminder=null;return}
  if(tab!==1)go(1);
  if(!recordVisible(note))return;
  pendingNoteReminder=null;
  edit('note',note);
}
function queueLinkedNote(id){
  if(typeof id!=='string'||!id||id.length>200)return;
  pendingNoteReminder=id;
  openLinkedNote();
}
navigator.serviceWorker?.addEventListener('message',event=>{
  if(event.data?.type==='OPEN_NOTE_REMINDER')queueLinkedNote(event.data.id);
});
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
dlg.addEventListener('close',()=>{openNotificationMatch();openLinkedNote()});
function listenLocalNotification(){
  nativeAlerts()?.addListener?.('localNotificationActionPerformed',event=>{
    const id=event.notification?.extra?.matchId;
    if(typeof id==='string'&&/^\d{1,24}$/.test(id)){pendingMatch=id;openNotificationMatch()}
    else queueLinkedNote(event.notification?.extra?.recordId);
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
    if(game){await teamDetails(game);return}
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
const sportsStats=[
  ['possessionPct','Posse de bola'],['totalShots','Finalizações'],['shotsOnTarget','Finalizações no gol'],
  ['wonCorners','Escanteios'],['foulsCommitted','Faltas'],['yellowCards','Cartões amarelos'],['redCards','Cartões vermelhos']
];
const teamLeadOptions=[[5,'5 minutos'],[10,'10 minutos'],[15,'15 minutos'],[30,'30 minutos'],[60,'1 hora'],[120,'2 horas']];
const teamLead=()=>Number(localStorage.getItem('hikkiTeamLead')??30);
const teamIdFor=g=>'football-'+g.id;
const teamReminderEnabled=r=>r.teamOverride==='on'||r.teamOverride!=='off'&&localStorage.getItem('hikkiTeamAuto')==='1';
const teamScheduled=g=>g.status==='NS'&&Number.isFinite(Date.parse(g.date))&&Date.parse(g.date)>Date.now();
function teamScheduleRecords(games,overrides=new Map()){
  return games.flatMap(g=>{
    if(!/^espn-\d+$/.test(g.id))return [];
    const id=teamIdFor(g);
    const override=overrides.get(id);
    const old=override||get(id);
    if(old?.deleted||old?.done&&!old.teamSuspended)return [];
    if(!teamScheduled(g)||!teamReminderEnabled(old||{})){
      return old&&(override||!old.teamSuspended&&!old.done)?[{...old,done:true,teamSuspended:true}]:[];
    }
    const commitment=new Date(g.date);
    const day=date(commitment),time=commitment.toTimeString().slice(0,5),leadMinutes=teamLead();
    const title=g.home+' × '+g.away;
    if(!override&&old&&old.date===day&&old.time===time&&old.leadMinutes===leadMinutes&&old.title===title&&!old.teamSuspended)return [];
    return [{...old,id,type:'reminder',source:'sports',matchId:g.id,created:old?.created||Date.now(),updated:Date.now(),
      done:false,teamSuspended:false,title,body:g.league,category:'Meu Time',date:day,time,leadMinutes,
      repeat:'none',alerted:+commitment-leadMinutes*60000<=Date.now()?String(+commitment-leadMinutes*60000):null,
      notificationPrivacy:old?.notificationPrivacy||'public',folderColor:'#91C9AA',folderIcon:'calendar'}];
  });
}
async function refreshTeamReminders(games){
  const updates=teamScheduleRecords(games);
  if(updates.length)await write(updates);
  else await syncNativeAlerts();
}
function teamReminderState(g){
  const record=get(teamIdFor(g));
  const on=teamScheduled(g)&&teamReminderEnabled(record||{})&&!record?.deleted&&!(record?.done&&!record.teamSuspended);
  if(!teamScheduled(g))return 'Horário a confirmar';
  if(!on)return 'Ativar lembrete';
  if(Date.parse(g.date)-teamLead()*60000<=Date.now())return 'Horário do aviso já passou';
  return 'Lembrete '+(teamLead()?teamLead()+' min antes':'no início');
}
async function toggleTeamReminder(g){
  if(!teamScheduled(g))return;
  const id=teamIdFor(g);
  const old=get(id);
  const wasEnabled=teamReminderEnabled(old||{})&&!old?.deleted&&!(old?.done&&!old.teamSuspended);
  const preference={...old,id,type:'reminder',source:'sports',matchId:g.id,title:g.home+' × '+g.away,deleted:false,
    teamOverride:wasEnabled?'off':'on',done:false,teamSuspended:!wasEnabled};
  const updates=teamScheduleRecords([g],new Map([[id,preference]]));
  if(updates.length)await write(updates);
}
function sportCrest(name,url){
  const span=document.createElement('span');
  span.className='sport-crest';
  span.innerHTML=folderGlyph('trophy');
  const source=sportsConfig().crests?.[name]||url;
  if(typeof source==='string'&&/^https:\/\/(?:media\.api-sports\.io|a\.espncdn\.com|upload\.wikimedia\.org|www\.thesportsdb\.com|r2\.thesportsdb\.com)\//.test(source)){
    const img=document.createElement('img');
    img.alt='';img.loading='lazy';
    span.prepend(img);
    cachedSportsImage(source).then(url=>{
      if(!span.isConnected){
        if(url.startsWith('blob:'))URL.revokeObjectURL(url);
        return;
      }
      const release=()=>{if(url.startsWith('blob:'))URL.revokeObjectURL(url)};
      img.onload=release;
      img.onerror=()=>{release();img.remove()};
      img.src=url;
    });
  }
  return span;
}
function sportsScore(g){
  return g.goals?.home!=null&&g.goals?.away!=null?g.goals.home+' × '+g.goals.away:'—';
}
function sportsState(g){
  if(g.status==='LIVE'){
    if(!liveFresh(g))return 'Dados ao vivo desatualizados';
    if(/HALF_TIME|HALFTIME/i.test(g.rawStatus||''))return 'Intervalo';
    return [g.detail,g.clock].filter(Boolean).join(' · ')||'Em andamento';
  }
  if(g.status==='TBD')return 'Horário a confirmar';
  if(g.status==='FT')return 'Encerrado';
  if(g.status==='OFF')return g.detail||'Partida suspensa ou adiada';
  return 'Agendado';
}
const matchStamp=g=>Number.isFinite(Date.parse(g.date))&&g.status!=='TBD'?
  new Date(g.date).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'Horário a confirmar';
function teamOpponent(game){
  const id=localStorage.getItem('hikkiEspnTeamId');
  return String(game.homeId)===id||/palmeiras/i.test(game.home||'')?game.away:game.home;
}
function teamOutcome(g){
  if(g.status!=='FT'||sportsScore(g)==='—')return '';
  const id=localStorage.getItem('hikkiEspnTeamId');
  const home=String(g.homeId)===id||/palmeiras/i.test(g.home||'');
  const away=String(g.awayId)===id||/palmeiras/i.test(g.away||'');
  if(home===away)return '';
  const regulation=Number(g.goals.home)-Number(g.goals.away);
  const official=regulation||(g.winner==='home'?1:g.winner==='away'?-1:0);
  const diff=official*(home?1:-1);
  return diff===0?'Empate':diff>0?'Vitória':'Derrota';
}
function teamGames(){
  const games=Array.isArray(teamCache().games)?teamCache().games:[];
  return {
    live:games.find(g=>g.status==='LIVE'),
    next:games.filter(g=>teamScheduled(g)||g.status==='TBD').sort((a,b)=>Number(a.status==='TBD')-Number(b.status==='TBD')||
      (Date.parse(a.date)||Infinity)-(Date.parse(b.date)||Infinity)),
    past:games.filter(g=>g.status==='FT').sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)),
    all:games
  };
}
function teamFace(g,showScore=true){
  const line=document.createElement('div');
  line.className='sport-face';
  const side=(name,logo)=>{
    const box=document.createElement('div');
    const text=document.createElement('strong');
    text.textContent=name||'Clube a confirmar';
    box.append(sportCrest(name,logo),text);
    return box;
  };
  const center=document.createElement('div');
  center.innerHTML='<strong>'+esc(showScore?sportsScore(g):g.status==='NS'?new Date(g.date).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'—')+'</strong><small>'+
    esc(g.status==='NS'?shortDate(date(g.date),{day:'numeric',month:'short'}):g.status==='LIVE'&&!liveFresh(g)?'Dados em cache':sportsState(g))+'</small>';
  line.append(side(g.home,g.homeLogo),center,side(g.away,g.awayLogo));
  return line;
}
function teamMatchRow(box,g){
  const row=button('',()=>teamDetails(g),'sport-match-row');
  row.dataset.match=g.id;
  const day=g.status==='TBD'||!Number.isFinite(Date.parse(g.date))?'—':new Date(g.date).getDate();
  row.innerHTML='<span class="sport-day">'+day+'</span><span><strong>'+esc(g.home+' × '+g.away)+'</strong><small>'+
    esc([g.league,g.status==='FT'?sportsScore(g):matchStamp(g)].filter(Boolean).join(' · '))+'</small></span><span aria-hidden="true">›</span>';
  box.append(row);
}
function teamPanel(){
  main.replaceChildren();
  main.classList.add('sport-space');
  const cache=teamCache(),{live,next,past,all}=teamGames();
  const root=document.createElement('section');
  root.className='team-panel sport-central';
  const head=document.createElement('div');
  head.className='sport-header';
  const back=button('‹',()=>{teamExpanded=false;render()});
  back.setAttribute('aria-label','Voltar a Lembretes');
  head.append(back);
  const h=document.createElement('h1');h.textContent='Meu Time';head.append(h);
  const sync=button('↻',()=>teamSync(false));
  sync.disabled=teamBusy;
  sync.setAttribute('aria-label','Sincronizar');
  const settingsButton=button('⚙',teamSettings);
  settingsButton.setAttribute('aria-label','Preferências esportivas');
  head.append(sync,settingsButton);root.append(head);main.append(root);
  if(teamBusy||teamError){
    const status=tile(root,'<p>'+esc(teamBusy?'Sincronizando com a ESPN…':teamError)+'</p>','sport-empty');
    status.setAttribute('role','status');
  }
  if(live)teamFeatured(root,live);
  const identity=homeTeamInfo();
  const club=tile(root,'','sport-club');
  const mark=document.createElement('div');
  mark.className='sport-club-name';
  const words=document.createElement('div');
  words.innerHTML='<small>MEU CLUBE</small><strong>Palmeiras</strong><small>Sociedade Esportiva Palmeiras</small>';
  mark.append(sportCrest('Palmeiras',identity?.crest),words);club.append(mark);
  if(past[0]){
    const result=button('',()=>teamDetails(past[0]),'sport-last');
    result.innerHTML='<small>ÚLTIMO RESULTADO</small>';
    result.append(teamFace(past[0]));
    const subtitle=document.createElement('small');
    subtitle.textContent=[teamOutcome(past[0]),past[0].league].filter(Boolean).join(' · ');
    result.append(subtitle);club.append(result);
  }
  if(!live&&next[0])teamFeatured(root,next[0]);
  segmented(root,[['next','Próximos'],['past','Resultados'],['calendar','Calendário']],teamFilter,value=>{teamFilter=value;render()});
  if(teamFilter==='calendar'){
    const on=value=>all.filter(g=>g.status!=='TBD'&&Number.isFinite(Date.parse(g.date))&&date(g.date)===value);
    calendarSurface(root,teamMonth,teamDay,value=>{teamMonth=value;teamDay=date(value);render()},value=>{teamDay=value;render()},on);
    sectionHeader(root,shortDate(teamDay));
    const items=on(teamDay);
    if(!items.length)tile(root,'<p>Nenhuma partida nesta data.</p>','sport-empty');
    items.forEach(g=>teamMatchRow(root,g));
  }else{
    const list=teamFilter==='past'?past:next.slice(live?0:1);
    if(!list.length)tile(root,'<p>'+(teamFilter==='past'?'Nenhum resultado recente.':all.length?'Nenhuma outra partida programada.':'Nenhuma partida sincronizada.')+'</p>','sport-empty');
    let month;
    for(const g of list){
      if(teamFilter==='next'){
        const group=g.status==='TBD'?'A confirmar':new Date(g.date).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
        if(group!==month){sectionHeader(root,group);month=group}
      }
      teamMatchRow(root,g);
    }
  }
  const source=document.createElement('small');
  source.className='sport-source';
  source.textContent='Fonte ESPN · '+(cache.at?'Atualizado '+new Date(cache.at).toLocaleString('pt-BR'):'Aguardando sincronização');
  root.append(source);
  const automatic=active('reminder').filter(r=>r.id.startsWith('football-'));
  if(automatic.length){
    const panel=document.createElement('details');
    panel.className='sport-reminder-list';
    const label=document.createElement('summary');
    label.textContent='Lembretes pré-jogo ('+automatic.length+')';
    panel.append(label);
    for(const r of automatic)add(panel,title(r)+' · '+(r.teamSuspended?'Suspenso':reminderDate(r)),()=>edit('reminder',r));
    root.append(panel);
  }
}
function teamFeatured(root,g){
  const box=tile(root,'','sport-featured');
  const heading=document.createElement('div');
  heading.className='sport-card-head';
  const fresh=g.status==='LIVE'&&liveFresh(g);
  heading.innerHTML='<strong>'+esc(g.status==='LIVE'?(fresh?'● AO VIVO':'Dados ao vivo desatualizados'):'PRÓXIMA PARTIDA')+'</strong><small>'+esc(g.league)+'</small>';
  box.append(heading,teamFace(g,g.status==='LIVE'));
  if(g.status==='LIVE'){
    const info=document.createElement('p');
    info.textContent=fresh?(g.lastEvent?.text||sportsState(g)):'Último placar conhecido · '+(g.observedAt?new Date(g.observedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'horário desconhecido');
    box.append(info);
  }else if(teamScheduled(g))add(box,teamReminderState(g),async()=>{await toggleTeamReminder(g);render()},'sport-quiet');
  add(box,g.status==='LIVE'?'Acompanhar partida':'Ver partida',()=>teamDetails(g),'sport-detail-action');
}
function matchStats(data,g){
  const teams=data?.boxscore?.teams;
  if(!Array.isArray(teams))return [];
  const find=(id,side)=>teams.find(t=>id!=null&&String(t.team?.id)===String(id))||teams.find(t=>t.homeAway===side);
  const h=find(g.homeId,'home'),a=find(g.awayId,'away');
  const number=(team,key)=>{
    const raw=team?.statistics?.find(s=>s.name===key)?.displayValue;
    return raw==null||String(raw).trim()===''?NaN:Number(String(raw).replace('%','').replace(',','.'));
  };
  return sportsStats.flatMap(([key,label])=>{
    const home=number(h,key),away=number(a,key);
    return [home,away].every(v=>Number.isFinite(v)&&v>=0)?[{label,home,away,percent:key==='possessionPct'}]:[];
  });
}
const teamDetailsCache=new Map();
async function teamDetails(game){
  settingsFrame('Detalhes da partida',()=>dlg.close());
  dlg.classList.add('sport-screen');
  const root=document.createElement('div');
  root.className='sport-details-body';
  dlg.append(root);
  let summary=teamDetailsCache.get(game.id)?.data;
  let mode='events';
  function draw(message=''){
    root.replaceChildren();
    const title=tile(root,'<div class="sport-card-head"><strong>'+esc(game.league||'Partida')+'</strong><small>'+
      esc(matchStamp(game))+'</small></div>','sport-featured');
    title.append(teamFace(game,game.status==='LIVE'||game.status==='FT'));
    if(teamScheduled(game))add(title,teamReminderState(game),async()=>{await toggleTeamReminder(game);draw()},'sport-quiet');
    const stats=matchStats(summary,game);
    if(stats.length)segmented(root,[['events','Eventos'],['stats','Estatísticas']],mode,value=>{mode=value;draw()});
    if(mode==='stats'&&stats.length){
      const box=tile(root,'<h2>Estatísticas</h2><div class="sport-stat-legend"><span>'+esc(game.home)+'</span><span>'+esc(game.away)+'</span></div>','sport-statistics');
      for(const {label,home,away,percent} of stats){
        const row=document.createElement('div');
        row.className='sport-stat';
        const suffix=percent?'%':'';
        row.innerHTML='<div><strong>'+home+suffix+'</strong><small>'+label+'</small><strong>'+away+suffix+'</strong></div>';
        const bar=document.createElement('div');bar.className='sport-stat-bar';
        const h=document.createElement('span'),a=document.createElement('span');
        h.style.flexGrow=home;a.style.flexGrow=away;
        bar.append(h,a);row.append(bar);box.append(row);
      }
    }else{
      sectionHeader(root,'Eventos da partida');
      const events=tile(root,'','sport-events');
      if(summary)matchTimeline(events,summary);
      else events.textContent=message||'Consultando detalhes…';
      if(message&&summary)tile(root,'<p>'+esc(message)+'</p>','sport-empty');
    }
  }
  draw();
  if(!/^espn-\d+$/.test(game.id)){draw('Identificador desta partida indisponível.');return}
  const age=Date.now()-(teamDetailsCache.get(game.id)?.at||0);
  if(summary&&age<(game.status==='LIVE'?60000:600000))return;
  try{
    const data=await teamRequest('all/summary?event='+encodeURIComponent(game.id.slice(5))+'&lang=pt&region=br');
    if(!data?.header?.competitions?.length&&!Array.isArray(data?.keyEvents))throw Error('Resumo inválido');
    teamDetailsCache.set(game.id,{at:Date.now(),data});
    if(teamDetailsCache.size>20)teamDetailsCache.delete(teamDetailsCache.keys().next().value);
    summary=data;
    if(dlg.contains(root)&&dlg.open)draw();
  }catch{
    if(dlg.contains(root)&&dlg.open)draw('Detalhes indisponíveis nesta fonte.');
  }
}
const reminderKinds=[
  ['simple','Lembrete simples','bell','#e9c18b','Lembrar de algo'],
  ['task','Tarefa','checklist','#9cccaa','Algo para concluir'],
  ['event','Evento','calendar','#9dc4ed','Uma data importante'],
  ['routine','Rotina','repeat','#c9afe8','Algo que se repete'],
  ['due','Vencimento','wallet','#edab90','Contas e pagamentos'],
  ['linked','Vinculado','link','#e4a8c2','Uma nota ou memória']
];
Object.assign(folderIcons,{
  checklist:'M8 5h13M8 12h13M8 19h13M2 5l1 1 2-3M2 12l1 1 2-3M2 19l1 1 2-3',
  repeat:'M20 7H6a3 3 0 0 0-3 3m14-6 3 3-3 3M4 17h14a3 3 0 0 0 3-3M7 14l-3 3 3 3',
  link:'M10 14l4-4m-6 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4-2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0'
});
const reminderKind=r=>reminderKinds.find(([id])=>id===r.reminderKind)||reminderKinds[r.link?5:0];
const reminderIcon=r=>r.folderIcon||reminderKind(r)[2];
const reminderColor=r=>folderColors.includes(r.folderColor)?r.folderColor:reminderKind(r)[3];
const reminderLeads=[[0,'No horário'],[5,'5 minutos antes'],[15,'15 minutos antes'],[30,'30 minutos antes'],[60,'1 hora antes'],
  [1440,'1 dia antes'],[2880,'2 dias antes'],[4320,'3 dias antes'],[10080,'1 semana antes']];
const reminderRepeats=[['none','Não repetir'],['daily','Diária'],['weekly','Semanal'],['monthly','Mensal'],['annual','Anual'],['custom','Personalizada (dias)']];
const reminderLead=r=>Math.max(0,Math.min(525600,Math.floor(Number(r.leadMinutes)||0)));
function reminderTimes(r){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time||''))return {};
  const commitment=new Date(r.date+'T'+r.time);
  if(!Number.isFinite(+commitment)||date(commitment)!==r.date||
    commitment.toTimeString().slice(0,5)!==r.time)return {};
  return {commitment,alert:new Date(+commitment-reminderLead(r)*60000)};
}
function reminderLink(id){
  const r=get(id);
  return r&&!r.deleted&&!hiddenByParent(r)&&recordVisible(r)?r:null;
}
function reminderTags(r){
  return [...new Set([...(Array.isArray(r.tags)?r.tags:[]),r.category].filter(Boolean))];
}
function appendReminderTags(root,r){
  if(!reminderTags(r).length)return;
  const tags=document.createElement('div');
  tags.className='reminder-tags';
  for(const name of reminderTags(r)){
    const chip=document.createElement('span');
    chip.textContent=name;
    tags.append(labelTone(chip,name));
  }
  root.append(tags);
}
function reminderGlyph(icon,color){
  return '<span class="reminder-glyph"'+(color?' style="--rem-color:'+color+'"':'')+'>'+folderGlyph(icon)+'</span>';
}
function reminderGroup(r){
  if(r.done)return 'Concluídos';
  // A pending reminder belongs to exactly one group. Today's entries stay together.
  if(r.date===today())return 'Hoje';
  return r.date&&r.date<today()?'Anteriores':'Próximos';
}
const reminderOrder=(a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||
  (a.time||'').localeCompare(b.time||'')||a.id.localeCompare(b.id);
let reminderMode='list',reminderMonth=new Date(),reminderDay=today(),reminderFilter='Hoje';
function setReminderFilter(filter){
  reminderFilter=filter;reminderMode='list';query='';render();
}
async function toggleReminder(r){
  const latest=get(r.id);
  if(!latest||latest.deleted)return;
  if(!latest.done)return complete(latest);
  if(latest.nextOccurrence&&!await hikkiConfirm('A próxima ocorrência continuará existindo. Reabrir esta?'))return;
  await save({...latest,done:false,completed:null});
  render();
}
function reminderCard(root,r){
  const entry=tile(root,'','reminder-entry');
  entry.id='rem-'+r.id;
  entry.style.setProperty('--rem-color',reminderColor(r));
  const check=button(r.done?'✓':'',()=>toggleReminder(r),'reminder-complete');
  check.setAttribute('aria-label',r.done?'Reabrir '+title(r):(r.reminderKind==='due'?'Marcar como pago: ':'Concluir ')+title(r));
  check.setAttribute('aria-pressed',String(!!r.done));
  const open=button('',()=>edit('reminder',get(r.id)),'reminder-entry-open');
  const meta=[reminderDate(r),r.source==='ava'?'Estudos':null,r.done?'Concluído':isOverdue(r)?'Atrasado':null,
    r.repeat&&r.repeat!=='none'?'Recorrente':null].filter(Boolean).join(' · ');
  open.innerHTML=reminderGlyph(reminderIcon(r))+'<span><strong>'+esc(title(r))+'</strong><small>'+esc(meta)+'</small></span>';
  const menu=button('⋯',()=>reminderMenu(r.id),'reminder-menu');
  menu.setAttribute('aria-label','Opções de '+title(r));
  entry.append(check,open,menu);
  appendReminderTags(entry,r);
}
function reminderMenu(id){
  const r=get(id);
  const panel=notesSubdialog(title(r));
  panel.classList.add('reminder-panel');
  add(panel,'Editar',()=>{panel.close();edit('reminder',get(id))});
  add(panel,r.favorite?'Remover dos favoritos':'Favoritar',async()=>{
    await save({...get(id),favorite:!r.favorite});panel.close();render();
  });
  add(panel,r.done?'Reabrir':'Concluir',()=>{panel.close();return toggleReminder(r)});
  if(!r.done)add(panel,'Adiar 1 dia',async()=>{
    const latest=get(id);
    await save({...latest,date:shift(latest.date,1),monthlyDay:null,annualAnchor:null});
    panel.close();render();
  });
  const linked=reminderLink(r.link);
  if(linked)add(panel,'Abrir registro vinculado',()=>{panel.close();edit(linked.type,linked)});
  add(panel,'Mover para lixeira',async()=>{
    if(!await hikkiConfirm('Mover este lembrete para a lixeira?'))return;
    await save({...get(id),deleted:true});panel.close();render();
  },'danger');
}
function reminderCalendar(all){
  const dayEvents=new Map();
  const mark=(value,event)=>{
    if(!value)return;
    if(!dayEvents.has(value))dayEvents.set(value,[]);
    dayEvents.get(value).push(event);
  };
  const studyColor='#9dc4ed',sportsColor='#9cccaa';
  all.forEach(r=>mark(r.date,{record:r,color:r.source==='ava'?studyColor:reminderColor(r),origin:r.source==='ava'?'Estudos':'Lembretes'}));
  if(!privateView){
    const seen=new Set();
    for(const game of teamCache().games||[]){
      if(seen.has(game.id)||!Number.isFinite(Date.parse(game.date))||['OFF','TBD'].includes(game.status)||!teamReminderEnabled(get(teamIdFor(game))||{}))continue;
      seen.add(game.id);
      mark(date(game.date),{game,color:sportsColor,origin:'Meu Time'});
    }
  }
  const entries=value=>dayEvents.get(value)||[];
  const calendar=calendarSurface(main,reminderMonth,reminderDay,value=>{
    reminderMonth=value;
    reminderDay=date(value);
    render();
  },value=>{reminderDay=value;render()},entries,false,(cell,events)=>{
    if(!events.length)return;
    const dots=document.createElement('span');
    dots.className='reminder-dots';
    dots.setAttribute('aria-hidden','true');
    for(const {color} of events.slice(0,3)){
      const dot=document.createElement('i');
      dot.style.background=color;
      dots.append(dot);
    }
    if(events.length>3)dots.append('+'+(events.length-3));
    cell.append(dots);
  });
  const monthTitle=calendar.querySelector('.calendar-head strong');
  monthTitle.replaceWith(button(monthTitle.textContent,()=>{
    const panel=notesSubdialog('Ir para mês e ano');
    panel.classList.add('reminder-panel');
    const monthField=field('month','Mês e ano',date(reminderMonth).slice(0,7),'month');
    const monthInput=monthField.querySelector('input');
    panel.append(monthField);
    add(panel,'Ir para o mês',()=>{
      if(!monthInput.value)return;
      reminderDay=monthInput.value+'-01';
      reminderMonth=new Date(reminderDay+'T12:00:00');
      panel.close();render();
    },'primary');
  },'reminder-month-title'));
  const legend=document.createElement('div');
  legend.className='reminder-legend';
  const origins=new Map();
  for(const [value,events] of dayEvents){
    if(!value.startsWith(date(reminderMonth).slice(0,7)))continue;
    for(const {origin,color} of events){
      if(!origins.has(origin))origins.set(origin,new Set());
      origins.get(origin).add(color);
    }
  }
  for(const [label,colors] of origins){
    const key=document.createElement('span');
    for(const color of [...colors].slice(0,3)){
      const dot=document.createElement('i');
      dot.style.background=color;
      key.append(dot);
    }
    key.append(label);
    legend.append(key);
  }
  if(legend.childNodes.length)main.append(legend);
  sectionHeader(main,shortDate(reminderDay));
  const selected=entries(reminderDay);
  if(!selected.length)tile(main,'<p>Nenhum compromisso nesta data.</p>','reminder-empty');
  selected.forEach(({record,game})=>{
    if(record){reminderCard(main,record);return}
    const when=new Date(game.date).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    const open=button('',()=>{teamExpanded=true;render()},'reminder-shortcut');
    open.innerHTML=reminderGlyph('calendar',sportsColor)+'<span><strong>'+esc(game.home+' × '+game.away)+'</strong><small>Meu Time · '+esc(when)+'</small></span>';
    main.append(open);
  });
}
function reminderView(){
  main.replaceChildren();
  if(teamExpanded&&!privateView){teamPanel();return}
  const head=document.createElement('header');
  head.className='reminder-title';
  head.innerHTML='<h1>'+(privateView?'Lembretes privados':'Lembretes.')+'</h1>';
  const create=button('+',()=>newReminder(reminderMode==='calendar'?reminderDay:today()),'reminder-add');
  create.setAttribute('aria-label','Novo lembrete');
  head.append(create);
  main.append(head);
  const searchInput=document.createElement('input');
  searchInput.type='search';
  searchInput.placeholder='Pesquisar lembretes…';
  searchInput.setAttribute('aria-label','Pesquisar lembretes');
  searchInput.value=query;
  searchInput.oninput=()=>{
    const caret=searchInput.selectionEnd;
    query=searchInput.value;render();
    const updated=main.querySelector('input[type=search]');
    updated.focus();
    if(caret!==null)updated.setSelectionRange(caret,caret);
  };
  main.append(searchInput);
  const all=active('reminder').filter(r=>!!r.privateReminder===privateView&&!r.id.startsWith('football-')).sort(reminderOrder);
  const metrics=document.createElement('div');
  metrics.className='reminder-metrics';
  for(const [label,icon] of [['Hoje','sun'],['Próximos','calendar'],['Anteriores','clock']]){
    const metric=button('',()=>setReminderFilter(label));
    metric.setAttribute('aria-pressed',String(!query.trim()&&reminderMode==='list'&&reminderFilter===label));
    metric.innerHTML=folderGlyph(icon)+'<strong>'+all.filter(r=>reminderGroup(r)===label).length+'</strong><small>'+label+'</small>';
    metrics.append(metric);
  }
  main.append(metrics);
  const filters=document.createElement('div');
  filters.className='reminder-filters';
  for(const label of ['Hoje','Próximos',...(['Anteriores','Pendentes'].includes(reminderFilter)?[reminderFilter]:[]),'Concluídos']){
    const filter=button(label,()=>setReminderFilter(label));
    filter.setAttribute('aria-pressed',String(!query.trim()&&reminderMode==='list'&&reminderFilter===label));
    filters.append(filter);
  }
  main.append(filters);
  segmented(main,[['list','Lista'],['calendar','Calendário']],query.trim()?'list':reminderMode,value=>{reminderMode=value;query='';render()});
  if(!query.trim()&&reminderMode==='calendar')reminderCalendar(all);
  else{
    const searching=!!query.trim();
    sectionHeader(main,searching?'Resultados em todos os lembretes':reminderFilter);
    const list=all.filter(r=>searching?match(r):reminderFilter==='Favoritos'?r.favorite:reminderFilter==='Pendentes'?!r.done:reminderGroup(r)===reminderFilter);
    if(!list.length)tile(main,'<p>'+(searching?'Nenhum lembrete corresponde à busca.':'Nenhum lembrete nesta visualização.')+'</p>','reminder-empty');
    list.forEach(r=>reminderCard(main,r));
  }
  const shortcuts=document.createElement('div');
  shortcuts.className='reminder-shortcuts';
  function shortcut(label,icon,action){
    const control=button('',action,'reminder-shortcut');
    control.innerHTML=reminderGlyph(icon)+'<strong>'+label+'</strong><span aria-hidden="true">›</span>';
    shortcuts.append(control);
  }
  shortcut('Favoritos','star',()=>setReminderFilter(reminderFilter==='Favoritos'?'Hoje':'Favoritos'));
  if(!privateView)shortcut('Meu Time','trophy',()=>{teamExpanded=true;query='';render();window.scrollTo(0,0)});
  shortcut(privateView?'Voltar aos lembretes':'Privados','lock',()=>{
    if(privateView){privateView=false;setReminderFilter('Hoje');return}
    const open=()=>{areaGranted=true;privateView=true;setReminderFilter('Hoje')};
    if((pinAreas().includes('private')||!localStorage.getItem('pinAreas')&&localStorage.getItem('pin'))&&!pinSession()&&!areaGranted)askAreaPin(open);
    else open();
  });
  main.append(shortcuts);
}
Object.assign(folderIcons,{
  sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-9-5v5l3 2',
  trophy:'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v6m-4 0h8',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3'
});
function newReminder(value){
  const panel=notesSubdialog('Novo lembrete');
  panel.classList.add('reminder-panel');
  const prompt=document.createElement('p');
  prompt.textContent='O que você deseja lembrar?';
  const grid=document.createElement('div');
  grid.className='reminder-kind-grid';
  panel.append(prompt,grid);
  for(const [id,label,icon,color,description] of reminderKinds){
    const option=button('',()=>{
      panel.close();
      edit('reminder',{date:value,privateReminder:privateView,reminderKind:id,repeat:id==='routine'?'daily':'none'});
    });
    option.innerHTML=reminderGlyph(icon,color)+'<strong>'+label+'</strong><small>'+description+'</small>';
    grid.append(option);
  }
}
function reminderEditor(initial){
  const r={id:uid(),type:'reminder',created:Date.now(),date:today(),...initial};
  const scope=privateView;
  let tags=[...(r.tags||[])],link=r.link||'',color=r.folderColor||'',icon=r.folderIcon||'';
  let saving=false;
  const back=async()=>{
    if(saving)return false;
    if(JSON.stringify(snapshot())!==baseline&&!await hikkiConfirm('Descartar as alterações deste lembrete?'))return false;
    dlg.close();
    return true;
  };
  const titleHead=settingsFrame(initial.id?'Editar lembrete':'Novo lembrete',back);
  dlg.classList.add('reminder-screen');
  titleHead.tabIndex=-1;
  const form=document.createElement('form');
  form.className='reminder-form';
  const submit=document.createElement('button');
  submit.type='submit';
  submit.setAttribute('form','reminder-form');
  submit.textContent='Salvar';
  submit.className='reminder-save';
  titleHead.after(submit);
  form.id='reminder-form';
  const kind=field('reminderKind','Tipo',reminderKind(r)[0],'select',reminderKinds.map(([id,label])=>[id,label]));
  const name=field('title','Título',r.title);
  name.querySelector('input').required=true;
  const description=field('body','Descrição (opcional)',r.body,'textarea');
  description.querySelector('textarea').rows=2;
  form.append(kind,name,description);
  const timing=document.createElement('div');
  timing.className='reminder-form-pair';
  const dayField=field('date','Data',r.date,'date');
  const hourField=field('time','Horário',r.time,'time');
  dayField.querySelector('input').required=true;
  timing.append(dayField,hourField);
  const leadOptions=reminderLeads.map(([minutes,label])=>[String(minutes),label]);
  const lead=reminderLead(r);
  if(!reminderLeads.some(([minutes])=>minutes===lead))leadOptions.push([String(lead),lead+' minutos antes']);
  timing.append(field('leadMinutes','Antecedência',String(lead),'select',leadOptions),
    field('repeat','Repetição',r.repeat||'none','select',reminderRepeats));
  form.append(timing);
  const interval=field('interval','Intervalo em dias',r.interval||1,'number');
  const intervalInput=interval.querySelector('input');
  intervalInput.min=1;
  intervalInput.max=365;
  form.append(interval);

  const linkedField=document.createElement('div');
  linkedField.className='reminder-editor-links';
  const linkChoice=button('Vincular registro',chooseLink);
  const unlink=button('Remover vínculo',()=>{link='';update()});
  const openSource=button('Abrir original',async()=>{
    const record=reminderLink(link);
    if(record&&await back())edit(record.type,record);
  });
  const linkStatus=document.createElement('small');
  linkedField.append(linkChoice,openSource,unlink,linkStatus);

  const more=document.createElement('details');
  more.className='reminder-options';
  const label=document.createElement('summary');
  label.textContent='Mais opções';
  const hide=field('hide','Ocultar conteúdo na notificação',r.notificationPrivacy!=='public','checkbox');
  const hiddenRecord=field('privateReminder','Lembrete privado',r.privateReminder,'checkbox');
  const priority=field('priority','Prioridade',r.priority||'normal','select',[['low','Baixa'],['normal','Normal'],['high','Alta']]);
  const message=field('notificationMessage','Mensagem personalizada (opcional)',r.notificationMessage);
  const category=field('category','Categoria (opcional)',r.category);
  const favorite=field('favorite','Favoritar',r.favorite,'checkbox');
  const tagPicker=button('Etiquetas',()=>labelManager(tags,values=>{tags=values;update()},false,'Etiquetas do lembrete'));
  more.append(label,hide,hiddenRecord,priority,message,category,favorite,
    button('Personalizar cor e ícone',customize),tagPicker,linkedField);
  form.append(more);
  const preview=document.createElement('div');
  preview.className='reminder-preview';
  const feedback=document.createElement('p');
  feedback.className='reminder-feedback';
  feedback.setAttribute('role','alert');
  feedback.hidden=true;
  form.append(preview,feedback);
  dlg.append(form);
  const fields=form.elements;
  function snapshot(){
    const changedDate=fields.date.value!==r.date;
    return {...r,title:fields.title.value.trim(),body:fields.body.value,category:fields.category.value,tags,link,
      date:fields.date.value,time:fields.time.value,leadMinutes:Number(fields.leadMinutes.value),
      repeat:fields.repeat.value,interval:Number(intervalInput.value)||1,reminderKind:fields.reminderKind.value,
      folderColor:color,folderIcon:icon,privateReminder:fields.privateReminder.checked,
      notificationPrivacy:fields.hide.checked||fields.privateReminder.checked?'private':'public',
      priority:fields.priority.value,notificationMessage:fields.notificationMessage.value.trim(),
      favorite:fields.favorite.checked,monthlyDay:changedDate?null:r.monthlyDay,annualAnchor:changedDate?null:r.annualAnchor};
  }
  const baseline=JSON.stringify(snapshot());
  function update(){
    feedback.hidden=true;
    interval.hidden=fields.repeat.value!=='custom';
    intervalInput.disabled=interval.hidden;
    fields.hide.disabled=fields.privateReminder.checked;
    const draft=snapshot();
    if(draft.reminderKind==='linked')form.insertBefore(linkedField,more);
    else if(linkedField.parentElement!==more)more.append(linkedField);
    const linked=reminderLink(link);
    linkChoice.textContent=linked?'Trocar vínculo':'Vincular registro';
    linkStatus.textContent=linked?'Vinculado a '+title(linked):link?'Registro vinculado indisponível':'';
    openSource.hidden=!linked;
    unlink.hidden=!link;
    const {commitment,alert}=reminderTimes(draft);
    const readable=value=>value.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});
    const when=commitment?readable(commitment):draft.date?shortDate(draft.date)+' · '+(draft.time?'Horário inválido':'Sem horário'):'Data não definida';
    const leadText=fields.leadMinutes.selectedOptions[0]?.textContent;
    preview.innerHTML='<small>PRÉVIA DO AGENDAMENTO</small><div class="reminder-preview-title">'+
      reminderGlyph(reminderIcon(draft),reminderColor(draft))+'<strong>'+esc(draft.title||'Novo lembrete')+'</strong></div>'+
      '<p>Compromisso · '+esc(when)+'</p><p>'+esc(alert?'Aviso · '+readable(alert)+' · '+leadText+(+alert<=Date.now()?' (horário passado)':''):'Sem aviso agendado')+
      '</p><p>'+esc(fields.repeat.selectedOptions[0]?.textContent||'')+'</p>';
    if(linkStatus.textContent){
      const meta=document.createElement('small');
      meta.textContent=linkStatus.textContent;
      preview.append(meta);
    }
    appendReminderTags(preview,draft);
  }
  function chooseLink(){
    const panel=notesSubdialog('Vincular registro');
    panel.classList.add('reminder-panel','reminder-picker');
    const input=document.createElement('input');
    input.type='search';
    input.placeholder='Buscar notas e registros';
    input.setAttribute('aria-label',input.placeholder);
    const list=document.createElement('div');
    panel.append(input,list);
    const options=rows.filter(x=>['note','diary','topic','subject'].includes(x.type)&&reminderLink(x.id));
    const draw=()=>{
      list.replaceChildren();
      const found=options.filter(x=>matches(x,input.value));
      if(!found.length){list.textContent='Nenhum registro disponível.';return}
      for(const record of found){
        const option=button('',()=>{link=record.id;update();panel.close()});
        option.innerHTML='<strong>'+esc(title(record))+'</strong><small>'+esc(types[record.type])+'</small>';
        option.setAttribute('aria-pressed',String(link===record.id));
        list.append(option);
      }
    };
    input.oninput=draw;
    draw();input.focus();
  }
  function customize(){
    const panel=notesSubdialog('Cor e ícone');
    panel.classList.add('reminder-panel','reminder-customize');
    const colors=document.createElement('div');
    colors.className='reminder-swatches';
    const icons=document.createElement('div');
    icons.className='reminder-swatches';
    const draw=()=>{
      colors.replaceChildren();icons.replaceChildren();
      const auto=button('Cor do tipo',()=>{color='';draw();update()});
      auto.setAttribute('aria-pressed',String(!color));
      colors.append(auto);
      for(const [index,value] of folderColors.entries()){
        const option=button(color===value?'✓':'',()=>{color=value;draw();update()},'reminder-swatch');
        option.style.setProperty('--swatch',value);
        option.setAttribute('aria-label',['Lilás','Azul','Verde','Pêssego','Rosa','Cinza'][index]);
        option.setAttribute('aria-pressed',String(color===value));
        colors.append(option);
      }
      const defaults=button('Ícone do tipo',()=>{icon='';draw();update()});
      defaults.setAttribute('aria-pressed',String(!icon));
      icons.append(defaults);
      for(const [key,name] of Object.entries({bell:'Sino',checklist:'Lista',calendar:'Calendário',repeat:'Repetição',wallet:'Carteira',
        link:'Elo',heart:'Coração',book:'Livro',game:'Jogos',pill:'Remédio',code:'Código',cart:'Compras',cake:'Aniversário',
        dumbbell:'Exercício',moon:'Lua',money:'Dinheiro'})){
        const option=button('',()=>{icon=key;draw();update()});
        option.innerHTML=folderGlyph(key);
        option.setAttribute('aria-label',name);
        option.setAttribute('aria-pressed',String(icon===key));
        icons.append(option);
      }
    };
    panel.append(colors,icons);
    draw();
  }
  form.addEventListener('input',event=>{
    if(event.target===fields.reminderKind&&fields.reminderKind.value==='routine'&&fields.repeat.value==='none'){
      fields.repeat.value='daily';
    }
    update();
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    if(saving)return;
    const draft=snapshot();
    const fail=message=>{feedback.hidden=false;feedback.textContent=message;feedback.scrollIntoView({block:'nearest'})};
    if(!draft.title)return fail('Informe um título.');
    if(draft.reminderKind==='linked'&&!reminderLink(draft.link)&&(!initial.id||!draft.link||draft.link!==r.link)){
      return fail('Escolha um registro para o lembrete vinculado.');
    }
    const {alert}=reminderTimes(draft);
    if(draft.time&&!alert)return fail('Confira a data e o horário local do compromisso.');
    if(draft.leadMinutes&&!draft.time)return fail('Informe um horário para usar antecedência.');
    const oldAlert=reminderTimes(r).alert;
    saving=true;submit.disabled=true;
    try{
      if(!draft.done&&alert&&+alert<=Date.now()&&(!initial.id||+oldAlert!==+alert)&&
        !await hikkiConfirm('O horário do aviso já passou. Salvar o compromisso sem agendar esse aviso?'))return;
      if((+oldAlert||0)!==(+alert||0))draft.alerted=null;
      if(alert&&+alert<=Date.now()&&(!initial.id||+oldAlert!==+alert))draft.alerted=String(+alert);
      await save(draft);
      dlg.close();
      if(tab===3&&privateView===scope&&!!draft.privateReminder===scope&&reminderMode==='list'){
        reminderFilter=reminderGroup(draft);query='';
      }
      render();
    }catch(error){fail('Não foi possível salvar: '+error.message)}
    finally{saving=false;submit.disabled=false}
  };
  const viewport=window.visualViewport;
  if(viewport){
    const fit=()=>dlg.style.setProperty('--reminder-height',viewport.height+'px');
    const release=()=>{
      if(dlg.open&&dlg.contains(form))return;
      viewport.removeEventListener('resize',fit);
      dlg.removeEventListener('close',release);
      if(!dlg.classList.contains('reminder-screen')||!dlg.open)dlg.style.removeProperty('--reminder-height');
    };
    dlg.addEventListener('close',release);
    viewport.addEventListener('resize',fit);
    fit();
  }
  update();
  titleHead.focus();
}
function edit(type,initial={}){if(!recordVisible({...initial,type}))return hikkiAlert('Área protegida. Abra a área correspondente primeiro.');if(type==='note')return noteEditor(initial);if(type==='diary')return initial.id?diaryReader(initial.id):diaryEditor(initial);if(type==='reminder')return reminderEditor(initial);if(type==='session')return studySession(initial);if(type==='flash')return studyFlashEditor(initial);const r={id:uid(),type,created:Date.now(),body:'',...initial};resetDialog();
dlg.classList.add('space-editor');
dlg.dataset.editor=type;
const editorHead=document.createElement('div');
editorHead.className='screen-head';
const h=document.createElement('h2');
h.textContent=types[type];
if(type==='topic'){
  dlg.classList.add('study-screen');
  if(initial.id)rememberStudyPoint('topic',{id:initial.id});
}
const editorStatus=document.createElement('small');
editorStatus.setAttribute('role','status');
editorStatus.textContent=get(r.id)?'Salvo':'';
const back=button('‹',()=>dlg.dispatchEvent(new Event('cancel',{cancelable:true})),'screen-back');
back.setAttribute('aria-label','Voltar');
editorHead.append(back,h,editorStatus);
dlg.append(editorHead);
const f=document.createElement('form');dlg.append(f);const F=(...a)=>f.append(field(...a));F('title',type==='flash'?'Pergunta':'Título',r.title);if(['subject','unit','topic'].includes(type))f.elements.title.required=true;if(type==='folder'){
  dlg.classList.add('notes-folder-editor');
  h.textContent=r.title?'Personalizar pasta':'Nova pasta';
  F('description','Descrição (opcional)',r.description);
  F('defaultNoteKind','Tipo sugerido',r.defaultNoteKind||'','select',[['','Nenhuma sugestão'],...Object.entries(noteKinds)]);
  const descendants=new Set(active('folder').filter(entry=>noteFolderTrail(entry).some(parent=>parent.id===r.id)).map(entry=>entry.id));
  F('parent','Pasta superior',r.parent||'','select',[['','Sem pasta'],...active('folder').filter(entry=>!descendants.has(entry.id)&&entry.id!==r.id).map(entry=>[entry.id,title(entry)])]);
}if(type==='folder'||type==='subject')folderStyle(f,r);if(!['folder','subject','unit'].includes(type))F('body',type==='flash'?'Resposta':'Conteúdo',r.body,'textarea');if(type==='topic'){const area=f.elements.body,bar=document.createElement('div');bar.className='row format';area.parentElement.before(bar);for(const [label,mark] of [['Negrito','**'],['Itálico','_']])add(bar,label,()=>{const a=area.selectionStart,b=area.selectionEnd;area.setRangeText(mark+area.value.slice(a,b)+mark,a,b,'select');area.focus();schedule()});const preview=document.createElement('div');preview.className='card';preview.hidden=true;area.parentElement.after(preview);add(bar,'Prévia',()=>{preview.hidden=!preview.hidden;preview.innerHTML=formatted(area.value)});area.addEventListener('input',()=>{if(!preview.hidden)preview.innerHTML=formatted(area.value)})}if(type==='subject'){F('category','Origem',r.category);F('studyHours','Carga horária (horas)',r.studyHours,'number');f.elements.studyHours.min=0}if(type==='topic'){
  F('studyStatus','Situação',r.studyStatus||(r.done?'learned':'new'),'select',
    [['new','Não iniciado'],['studying','Estudando'],['review','Precisa de revisão'],['learned','Aprendido']]);
}let tags=[...(r.tags||[])];
let attachments=[...(r.attachments||[])];if(type==='topic'){
const info=document.createElement('small');
info.textContent=r.updated?'Atualizado em '+new Date(r.updated).toLocaleString('pt-BR'):'Novo conteúdo';
f.prepend(info);
const chips=document.createElement('div');
chips.className='reminder-tags';
const drawTags=()=>{
  chips.replaceChildren();
  for(const value of tags){
    const chip=document.createElement('span');
    chip.textContent=value;
    chips.append(labelTone(chip,value));
  }
};
drawTags();
add(f,'Etiquetas',()=>labelManager(tags,values=>{tags=values;drawTags();schedule()},false,'Etiquetas do conteúdo'));
f.append(chips);
for(const item of active('reminder').filter(item=>item.link===r.id))add(f,'Lembrete: '+title(item),async()=>{
  await flush();dlg.close();edit('reminder',item);
});
add(f,'Vincular lembrete',async()=>{
  dirty=true;await flush();dlg.close();
  edit('reminder',{link:r.id,date:today(),title:title(get(r.id)||r),reminderKind:'linked'});
});
const list=document.createElement('div');
list.className='editor-attachments';
f.append(list);const draw=()=>{clearDialogUrls();list.dataset.layout=f.elements.attachmentView?.value||'grid';list.replaceChildren();attachments.forEach((a,i)=>{const c=document.createElement('div');c.className='card';const url=URL.createObjectURL(a.blob);dialogUrls.push(url);if(a.blob.type.startsWith('image/')){const im=document.createElement('img');im.loading='lazy';im.src=url;im.alt=a.name;c.append(im);
if(type==='diary'&&i===0){const cover=document.createElement('small');cover.className='cover-label';cover.textContent='Capa';c.append(cover)}}else{const l=document.createElement('a');l.href=url;l.download=a.name;l.textContent=a.name;c.append(l)}add(c,'Remover',async()=>{if(await hikkiConfirm('Remover este anexo do conteúdo?')){attachments.splice(i,1);draw();schedule()}});list.append(c)})};draw();const inp=document.createElement('input');inp.type='file';inp.multiple=true;if(type!=='topic')inp.accept='image/*';inp.onchange=act(async()=>{const files=Array.from(inp.files);inp.value='';pendingAttachments++;try{attachments.push(...await Promise.all(files.map(prepareAttachment)));draw();schedule()}finally{pendingAttachments--}});const pick=document.createElement('button');pick.type='button';pick.textContent=type==='topic'?'Anexos':'Adicionar imagem';if(type==='topic')pick.className='study-attachment';pick.onclick=()=>inp.click();inp.hidden=true;f.append(inp,pick)}let timer,chain=Promise.resolve(),dirty=false,pendingAttachments=0;function snapshot(){const o={...r,...get(r.id),attachments:[...attachments]};for(const e of f.elements)if(e.name&&e.name!=='diaryMoodTag')o[e.name]=e.type==='checkbox'?e.checked:e.value;
if(type==='topic'){o.done=o.studyStatus==='learned';o.tags=tags}
return o}function flush(){if(pendingAttachments)return Promise.reject(Error('Aguarde o processamento dos anexos.'));clearTimeout(timer);if(!dirty)return chain;dirty=false;const o=snapshot();if(!f.checkValidity()){dirty=true;return Promise.reject(Error('Confira os campos do formulário.'))}chain=chain.catch(()=>{}).then(()=>save(o)).then(()=>{editorStatus.textContent='Salvo'}).catch(e=>{dirty=true;editorStatus.textContent='Falha ao salvar';throw e});return chain}function schedule(){dirty=true;editorStatus.textContent='Salvando…';clearTimeout(timer);timer=setTimeout(()=>{if(!pendingAttachments&&f.checkValidity())flush().catch(e=>hikkiAlert(e.message))},500)}f.oninput=schedule;f.onsubmit=e=>e.preventDefault();const controls=document.createElement('div');controls.className='row';dlg.append(controls);add(controls,'Salvar e fechar',async()=>{dirty=true;await flush();dlg.close();render()},'primary');add(controls,'Fechar',async()=>{await flush();dlg.close();render()});if(true){if(type!=='topic')add(controls,'Excluir',async()=>{if(!get(r.id)&&!dirty){dlg.close();render();return}if(!await hikkiConfirm('Mover para a lixeira?'))return;await flush();await save({...r,...get(r.id),deleted:true});dlg.close();render()},'danger');if(type==='subject')add(controls,'+ Lembrete vinculado',async()=>{dirty=true;await flush();dlg.close();edit('reminder',{link:r.id,date:today(),title:title(get(r.id)||r)})});}dlg.oncancel=e=>{e.preventDefault();flush().then(()=>{dlg.close();render()}).catch(e=>hikkiAlert(e.message))};const symbols={'Salvar e fechar':'✓','Fechar':'×','Excluir':'trash','+ Lembrete vinculado':'bell','+ Flashcard':'cards','Abrir vínculo':'link','Negrito':'B','Itálico':'I','Prévia':'eye','Adicionar imagem':'image','Anexar arquivo':'clip','Remover':'×'};const paths={trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',cards:'M5 4h14v16H5zM8 8h8M8 12h8',link:'M10 13l4-4M8 16l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 5 0M13 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-5 0',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',image:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M15 7h.01',clip:'M8 13l7-7a3 3 0 0 1 4 4L9 20a5 5 0 0 1-7-7L13 2'};for(const b of dlg.querySelectorAll('button')){const label=b.textContent.trim(),sym=symbols[label];if(!sym)continue;b.title=label;b.setAttribute('aria-label',label);b.classList.add('editor-icon');if(paths[sym])b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[sym]+'"/></svg>';else b.textContent=sym;const caption=document.createElement('span');caption.className='tool-caption';caption.textContent=({'Salvar e fechar':'Salvar','+ Lembrete vinculado':'Lembrete','+ Flashcard':'Flashcard','Adicionar imagem':'Imagem','Anexar arquivo':'Arquivo'})[label]||label;b.append(caption)}controls.classList.add('editor-actions');dlg.showModal()}

const avaKey='hikkiAvaUrl';let avaBusy=false,avaStatus='';
function parseAva(raw){if(!raw.includes('BEGIN:VCALENDAR')||!raw.includes('END:VCALENDAR'))throw Error('Arquivo não é um calendário válido');const out=[];let e=null;const un=v=>v.replace(/\\[nN]/g,'\n').replace(/\\([,;\\])/g,'$1');for(const line of raw.replace(/\r?\n[ \t]/g,'').split(/\r?\n/)){if(line==='BEGIN:VEVENT'){e={};continue}if(line==='END:VEVENT'){if(e?.UID&&(e.STATUS==='CANCELLED'||e.SUMMARY&&e.DTSTART))out.push(e);e=null;continue}if(!e)continue;const i=line.indexOf(':');if(i<0)continue;const [k,...params]=line.slice(0,i).split(';');
if(['UID','SUMMARY','DESCRIPTION','DTSTART','DTEND','STATUS','URL','RECURRENCE-ID','CATEGORIES'].includes(k)){
  e[k]=un(line.slice(i+1));
  if(k==='DTSTART'||k==='DTEND')e[k+'Zone']=params.find(p=>p.startsWith('TZID='))?.slice(5).replace(/^"|"$/g,'');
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
    const dt=avaDate(event.DTSTART,event.DTSTARTZone);
    if(!dt){ignored++;continue}
    const allDay=event.DTSTART.length===8;
    const end=avaDate(event.DTEND,event.DTENDZone);
    const endDate=end&&allDay&&event.DTEND.length===8?shift(end.date,-1):end?.date;
    if((endDate||dt.date)<today())continue;
    const id=variant?.id||(!root||root.avaContext==null?occurrence:occurrence+'-'+await hash(context));
    const old=items.get(id)||get(id);
    if(old?.deleted)continue;
    const next={...old,id,type:'reminder',title:event.SUMMARY,body:event.DESCRIPTION||'',category:'Unigrande',...dt,
      source:'ava',avaOccurrence:occurrence,avaContext:context,avaCancelled:false,avaEnd:endDate||dt.date,avaAllDay:allDay,
      leadMinutes:old?.leadMinutes??studyProfile()?.leadMinutes??0,
      notificationPrivacy:'private',folderIcon:'calendar',folderColor:folderColors[1],repeat:'none',
      created:old?.created||Date.now(),updated:Date.now()};
    if(old?.avaCancelled)next.done=false;
    if(!old){added++;items.set(id,next)}
    else if(['title','body','date','time','avaContext','avaCancelled','avaEnd','avaAllDay'].some(key=>old[key]!==next[key])){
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
const studyKinds=[['reading','Leitura'],['class','Aula'],['exercises','Exercícios'],['review','Revisão'],['assessment','Avaliação'],['practice','Prática']];
const studyRatings=[['','Sem avaliação'],['hard','Tive dificuldades'],['partial','Entendi parcialmente'],['well','Entendi bem'],['great','Aprendi bastante']];
const studyColors=['#98bdf2','#9bcfb6','#c5aaf2','#e4bb86','#e6a6bc'];
const studyOrder=(a,b)=>(a.studyOrder??a.created??0)-(b.studyOrder??b.created??0)||a.id.localeCompare(b.id);
const studyItems=(type,parent)=>active(type).filter(r=>!r.archived&&(parent===undefined||r.parent===parent)).sort(studyOrder);
const studyUnits=id=>studyItems('unit',id);
const studyTasks=r=>Array.isArray(r?.studyTasks)?r.studyTasks:[];
const unitComplete=r=>studyTasks(r).length?studyTasks(r).every(task=>task.done):!!r.unitComplete;
const courseStatus=r=>{
  const units=studyUnits(r.id);
  if(units.length&&units.every(unitComplete))return 'Concluída';
  return units.some(u=>unitComplete(u)||studyTasks(u).some(task=>task.done)||studyItems('topic',u.id).some(x=>x.done||x.studyStatus&&x.studyStatus!=='new'))?'Em andamento':'Não iniciada';
};
const studyProfile=()=>active('college').find(r=>r.id==='study-college');
const studySeconds=r=>Math.max(0,Number(r.durationSeconds??Number(r.minutes)*60)||0);
const studyTotal=records=>records.reduce((sum,record)=>sum+studySeconds(record),0);
function studyDuration(seconds){
  if(seconds>0&&seconds<60)return Math.floor(seconds)+' s';
  const minutes=Math.round(seconds/60);
  return (minutes>=60?Math.floor(minutes/60)+' h ':'')+(minutes%60)+' min';
}
function studyRelations(record){
  const parent=get(record.parent);
  const module=parent?.type==='unit'?parent:parent?.type==='topic'?get(parent.parent):get(record.unitId);
  return {unitId:module?.id||record.unitId||'',subjectId:module?.parent||record.subjectId||''};
}
function studyFrame(label,back=()=>dlg.close()){
  const head=settingsFrame(label,back);
  dlg.classList.add('study-screen');
  head.tabIndex=-1;
  head.focus();
}
function studySection(container,title,action,run){sectionHeader(container,title,action,run)}
function rememberedUnit(course){
  const previous=get(localStorage.getItem('lastStudyUnit'));
  return studyUnits(course.id).find(r=>r.id===previous?.id)||studyUnits(course.id).find(r=>!unitComplete(r))||studyUnits(course.id)[0];
}
function studyResume(box,record){
  if(!record)return;
  const module=rememberedUnit(record);
  const task=studyTasks(module).find(item=>!item.done);
  const units=studyUnits(record.id);
  if(module){
    const detail=document.createElement('p');
    detail.textContent=title(module)+(task?' · Próxima atividade: '+task.title:unitComplete(module)?' · Unidade concluída':'');
    box.append(detail);
  }
  box.append(progressMeter(units.filter(unitComplete).length,units.length,'Unidades concluídas'));
}
const studyWeekdays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
function studyWeekDays(value=today()){
  const weekday=new Date(value+'T12:00:00').getDay();
  const monday=shift(value,-((weekday+6)%7));
  return studyWeekdays.map((_,i)=>shift(monday,i));
}
function studyGraph(box,sessions,days=studyWeekDays(),vertical=false){
  const totals=new Map(days.map(day=>[day,0]));
  for(const record of sessions)if(totals.has(record.date))totals.set(record.date,totals.get(record.date)+studySeconds(record));
  const max=Math.max(1,...totals.values());
  const graph=document.createElement('div');
  graph.className=vertical?'study-week-graph':'study-day-chart';
  days.forEach((day,index)=>{
    const value=totals.get(day);
    const name=days.length===7?studyWeekdays[index]:shortDate(day,{day:'2-digit',month:'2-digit'});
    const entry=document.createElement('div');
    const text=document.createElement('small');
    text.textContent=name;
    const bar=document.createElement('progress');
    bar.max=max;
    bar.value=value;
    bar.setAttribute('aria-label',name+' · '+studyDuration(value));
    entry.append(text,bar);
    if(!vertical){
      const amount=document.createElement('small');
      amount.textContent=studyDuration(value);
      entry.append(amount);
    }else{
      const fill=document.createElement('span');
      fill.setAttribute('aria-hidden','true');
      fill.style.setProperty('--study-bar',value/max*100+'%');
      entry.append(fill);
      text.title=studyDuration(value);
    }
    graph.append(entry);
  });
  box.append(graph);
}
function studyMetrics(box,metrics){
  const grid=document.createElement('div');
  grid.className='study-metrics';
  for(const [value,label] of metrics)tile(grid,'<strong>'+esc(value)+'</strong><small>'+esc(label)+'</small>','study-metric');
  box.append(grid);
}
function studyRow(container,icon,label,meta,open,aria){
  const row=button('',
    open,'study-entry');
  row.innerHTML='<span class="study-glyph">'+icon+'</span><span><strong>'+esc(label)+'</strong><small>'+esc(meta)+'</small></span><span aria-hidden="true">›</span>';
  if(aria)row.setAttribute('aria-label',aria);
  container.append(row);
  return row;
}
function studyListMenu(record,records){
  const p=notesSubdialog('Opções de '+title(record));
  p.classList.add('study-popover');
  add(p,'Editar',()=>{p.close();edit(record.type,record)});
  for(const [offset,label] of [[-1,'Mover para cima'],[1,'Mover para baixo']]){
    const target=records[records.indexOf(record)+offset];
    if(target)add(p,label,async()=>{
      const ordered=[...records];
      const from=ordered.indexOf(record),to=ordered.indexOf(target);
      [ordered[from],ordered[to]]=[ordered[to],ordered[from]];
      await write(ordered.map((item,index)=>({...get(item.id),studyOrder:index})));
      p.close();render();
    });
  }
  add(p,record.archived?'Restaurar do arquivo':'Arquivar',async()=>{
    await save({...get(record.id),archived:!record.archived});p.close();render();
  });
  add(p,'Mover para a lixeira',async()=>{
    if(!await hikkiConfirm('Mover '+title(record)+' para a lixeira? Registros associados ficam ocultos até a restauração.'))return;
    await save({...get(record.id),deleted:true});p.close();render();
  },'danger');
}
function studyManage(type,parent){
  const p=notesSubdialog(type==='subject'?'Matérias arquivadas':'Unidades arquivadas');
  p.classList.add('study-popover');
  const archived=active(type).filter(r=>r.archived&&(!parent||r.parent===parent));
  if(!archived.length)p.append('Nenhum item arquivado.');
  for(const r of archived)add(p,'Restaurar '+title(r),async()=>{
    await save({...get(r.id),archived:false});
    p.close();render();
  });
}
let unitSection='overview';
function openStudyUnit(record){
  rememberStudyPoint('unit',{id:record.id});
  unit=record.id;
  unitSection='overview';
  localStorage.setItem('lastStudyUnit',record.id);
  localStorage.setItem('lastStudySubject',record.parent);
  render();
}
function studyPlans(module,box){
  const tasks=studyTasks(module);
  if(!tasks.length){
    const empty=document.createElement('p');
    empty.textContent='Adicione atividades ou marque a unidade como concluída.';
    box.append(empty);
    add(box,module.unitComplete?'Reabrir unidade':'Concluir unidade',async()=>{
      await save({...get(module.id),unitComplete:!module.unitComplete});render();
    });
    return;
  }
  const list=document.createElement('ul');
  list.className='study-plan';
  for(const task of tasks){
    const item=document.createElement('li');
    const label=document.createElement('label');
    const toggle=document.createElement('input');
    toggle.type='checkbox';
    toggle.checked=!!task.done;
    toggle.dataset.studyActivity=task.id;
    toggle.onchange=act(async()=>{
      rememberStudyPoint('activity',{id:module.id,activity:task.id});
      const current=get(module.id);
      await save({...current,studyTasks:studyTasks(current).map(entry=>entry.id===task.id?{...entry,done:toggle.checked}:entry)});
      render();
    });
    label.append(toggle,document.createTextNode(task.title));
    item.append(label);
    list.append(item);
  }
  box.append(list);
}
function studyEditPlan(module){
  const p=notesSubdialog('Editar plano de estudo');
  p.classList.add('study-popover');
  const state=studyTasks(module).map(task=>({...task}));
  const list=document.createElement('div');
  const form=document.createElement('form');
  const input=field('activity','Nova atividade');
  input.querySelector('input').required=true;
  const addAction=document.createElement('button');
  addAction.textContent='Adicionar atividade';
  form.append(input,addAction);
  const draw=()=>{
    list.replaceChildren();
    for(const [index,task] of state.entries()){
      const row=document.createElement('div');
      row.className='study-plan-edit';
      const label=field('task','Atividade '+(index+1),task.title);
      label.querySelector('input').oninput=event=>{task.title=event.target.value};
      row.append(label);
      for(const [offset,caption] of [[-1,'Subir'],[1,'Descer']])if(state[index+offset])add(row,caption,()=>{
        [state[index],state[index+offset]]=[state[index+offset],state[index]];draw();
      });
      add(row,'Remover',()=>{state.splice(index,1);draw()});
      list.append(row);
    }
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const title=form.elements.activity.value.trim();
    if(!title)return;
    state.push({id:uid(),title,done:false});form.reset();draw();
  };
  p.append(list,form);
  add(p,'Salvar plano',async()=>{
    if(state.some(task=>!task.title.trim()))throw Error('Preencha o nome de todas as atividades.');
    await save({...get(module.id),studyTasks:state.map(task=>({...task,title:task.title.trim()})),unitComplete:false});
    p.close();render();
  },'primary');
  draw();
}
function study(){
  const course=studyItems('subject').find(r=>r.id===subject);
  const module=course&&studyUnits(course.id).find(r=>r.id===unit);
  main.replaceChildren();
  const current=readStudyTimer();
  if(current)add(main,current.finished?'Sessão pronta para registrar':'◉ Sessão '+(current.paused?'pausada':'em andamento'),
    ()=>current.finished?studySession({},current):studyTimer(),'study-active');
  if(!course){
    const head=document.createElement('div');
    head.className='study-heading';
    head.innerHTML='<h1>Estudos<span>.</span></h1><p>Aprenda no seu próprio ritmo.</p>';
    main.append(head);
    const college=studyProfile();
    const next=academicEvents().find(r=>!r.done&&(r.avaEnd||r.date)>=today());
    const card=tile(main,'','study-college');
    studyRow(card,tabIcon(4),'Minha faculdade',college?[college.institution,college.course].filter(Boolean).join(' · '):'Configurar instituição e curso',studyCollege);
    tile(card,'<small>Próximo compromisso</small><strong>'+esc(next?title(next):'Nenhum compromisso acadêmico próximo')+
      '</strong>'+(next?'<small>'+esc(academicDate(next))+'</small>':''),'study-next');
    const access=document.createElement('div');
    access.className='study-actions';
    add(access,'Acessar AVA',()=>openAcademicLink(college?.avaUrl||legacyAvaUrl));
    add(access,'Calendário',studyCollege);
    card.append(access);
    const recent=lastSubject();
    if(recent){
      studySection(main,'Continue aprendendo');
      const resume=tile(main,'<h3>'+esc(title(recent))+'</h3>','study-resume-card');
      studyResume(resume,recent);
      add(resume,'Continuar estudo ›',()=>enterStudy(recent),'tile-action');
    }
    const week=studyWeekDays();
    const sessions=active('session').filter(r=>week.includes(r.date));
    const summary=tile(main,'<div class="section-head"><h2>Minha semana</h2><small>'+studyDuration(studyTotal(sessions))+'</small></div>','study-week-card');
    studyGraph(summary,sessions,week,true);
    studySection(main,'Minhas matérias','+ Nova',()=>edit('subject'));
    const courses=studyItems('subject');
    if(!courses.length)tile(main,'<p>Nenhuma matéria cadastrada.</p>','study-empty');
    for(const record of courses){
      const line=document.createElement('div');
      line.className='study-entry-wrap';
      studyRow(line,folderGlyph(record.folderIcon||'book',record.folderColor),title(record),
        [record.category||'Independente',studyUnits(record.id).length+' unidade(s)',courseStatus(record)].join(' · '),
        ()=>{subject=record.id;localStorage.setItem('lastStudySubject',subject);render()},'Abrir '+title(record));
      add(line,'⋯',()=>studyListMenu(record,courses),'study-row-menu');
      line.lastChild.setAttribute('aria-label','Opções de '+title(record));
      main.append(line);
    }
    if(active('subject').some(r=>r.archived))add(main,'Matérias arquivadas',()=>studyManage('subject'),'text-action');
    const actions=document.createElement('div');
    actions.className='study-dashboard-tools';
    for(const [label,icon,action] of [['Estudar agora','clock',studyTimer],['Registrar sessão','book',()=>studySession()],
      ['Flashcards','checklist',()=>studyFlashcards()],['Histórico','calendar',studyHistory]]){
      const item=button('',()=>action());
      item.innerHTML=folderGlyph(icon)+'<span>'+label+'</span>';
      actions.append(item);
    }
    main.append(actions);
    return;
  }
  add(main,'‹ '+(module?title(course):'Estudos'),()=>{if(module)unit='';else subject='';render()},'text-action');
  const head=tile(main,'<h1>'+esc(title(module||course))+'</h1><p>'+esc(module?'Unidade · '+(unitComplete(module)?'Concluída':'Em estudo'):
    [course.category||'Independente',course.studyHours?course.studyHours+' horas':'',courseStatus(course)].filter(Boolean).join(' · '))+'</p>','study-heading');
  if(!module){
    const units=studyUnits(course.id);
    const flashes=active('flash').filter(r=>studyRelations(r).subjectId===course.id);
    const tasks=units.flatMap(studyTasks);
    head.append(progressMeter(units.filter(unitComplete).length,units.length,'Unidades concluídas'));
    studyMetrics(main,[[studyDuration(studyTotal(active('session').filter(r=>studyRelations(r).subjectId===course.id))),'Estudadas'],
      [tasks.filter(r=>r.done).length+'/'+tasks.length,'Atividades'],[flashes.length,'Flashcards']]);
    studySection(main,'Unidades','+ Unidade',()=>edit('unit',{parent:course.id}));
    for(const [index,r] of units.entries()){
      const line=document.createElement('div');
      line.className='study-entry-wrap';
      studyRow(line,String(index+1).padStart(2,'0'),title(r),unitComplete(r)?'Concluída':studyTasks(r).some(x=>x.done)?'Em andamento':'Não iniciada',
        ()=>openStudyUnit(r),'Abrir '+title(r));
      add(line,'⋯',()=>studyListMenu(r,units),'study-row-menu');
      line.lastChild.setAttribute('aria-label','Opções de '+title(r));
      main.append(line);
    }
    if(!units.length)tile(main,'<p>Nenhuma unidade cadastrada.</p>','study-empty');
    if(active('unit').some(r=>r.parent===course.id&&r.archived))add(main,'Unidades arquivadas',()=>studyManage('unit',course.id),'text-action');
    return;
  }
  const tasks=studyTasks(module);
  head.append(progressMeter(tasks.filter(r=>r.done).length,tasks.length,'Atividades concluídas'));
  segmented(main,[['overview','Visão geral'],['materials','Materiais'],['revision','Revisão']],unitSection,value=>{unitSection=value;render()});
  if(unitSection==='materials'){studyMaterials(module);return}
  if(unitSection==='revision'){
    studySection(main,'Flashcards','+ Cartão',()=>studyFlashEditor({unitId:module.id,subjectId:course.id}));
    add(main,'Abrir flashcards da unidade',()=>studyFlashcards(module.id));
    studyAssessmentList(main,active('assessment').filter(r=>studyRelations(r).unitId===module.id),()=>studyAssessment({unitId:module.id,subjectId:course.id}));
    return;
  }
  studySection(main,'Plano de estudo','Editar plano',()=>studyEditPlan(module));
  studyPlans(module,tile(main,'','study-plan-card'));
  studySection(main,'Meus conteúdos','+ Conteúdo',()=>edit('topic',{parent:module.id}));
  const contents=studyItems('topic',module.id);
  if(!contents.length)tile(main,'<p>Nenhum conteúdo nesta unidade.</p>','study-empty');
  contents.forEach(topicCard);
  const actions=document.createElement('div');
  actions.className='study-actions';
  add(actions,'Estudar agora',()=>studyTimer(),'primary');
  add(actions,'Lixeira da unidade',()=>unitTrash(module.id));
  main.append(actions);
}
const timerKey='hikkiStudyTimer';
function readStudyTimer(){
  try{
    const stored=JSON.parse(localStorage.getItem(timerKey)||'null');
    if(stored?.id)return get(stored.id)?null:stored;
  }catch{}
  const then=Number(localStorage.getItem('studyStart'));
  if(!then)return null;
  const legacy={id:uid(),started:then,paused:Number(localStorage.getItem('studyPaused'))||0,elapsed:0,notes:'',subjectId:subject,unitId:unit};
  storeStudyTimer(legacy);
  localStorage.removeItem('studyStart');
  localStorage.removeItem('studyPaused');
  return legacy;
}
function storeStudyTimer(timer){localStorage.setItem(timerKey,JSON.stringify(timer))}
function timerSeconds(timer){return Math.floor(((timer.elapsed||0)+(timer.started?Math.max(0,(timer.paused||Date.now())-timer.started):0))/1000)}
function studyLocation(form,record,changed=()=>{}){
  const courses=active('subject').filter(r=>!r.archived||r.id===record.subjectId).sort(studyOrder);
  const courseField=field('subjectId','Matéria',record.subjectId,'select',[['','Estudo livre'],...courses.map(r=>[r.id,title(r)])]);
  const unitField=field('unitId','Unidade',record.unitId,'select');
  const course=courseField.querySelector('select'),module=unitField.querySelector('select');
  const refresh=value=>{
    const units=course.value?active('unit').filter(r=>r.parent===course.value&&(!r.archived||r.id===value)).sort(studyOrder):[];
    module.replaceChildren(new Option('Sem unidade',''),...units.map(r=>new Option(title(r),r.id)));
    module.value=units.some(r=>r.id===value)?value:'';
  };
  form.append(courseField,unitField);
  course.onchange=()=>{refresh('');changed(course.value,module.value)};
  module.onchange=()=>changed(course.value,module.value);
  refresh(record.unitId);
  return {course,module};
}
function updateClock(){
  const elapsed=$('#studyElapsed');
  if(!elapsed)return;
  const timer=readStudyTimer();
  if(!timer)return;
  const seconds=timerSeconds(timer);
  elapsed.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
}
function studyTimer(){
  let timer=readStudyTimer();
  if(timer?.finished){studySession({},timer);return}
  if(!timer){
    timer={id:uid(),started:Date.now(),paused:0,elapsed:0,notes:'',subjectId:subject,unitId:unit};
    storeStudyTimer(timer);
  }
  studyFrame('Modo estudo',()=>{dlg.close();render()});
  const panel=document.createElement('div');
  panel.className='study-form';
  dlg.append(panel);
  studyLocation(panel,timer,(subjectId,unitId)=>{Object.assign(timer,{subjectId,unitId});storeStudyTimer(timer)});
  const clock=tile(panel,'<small>TEMPO DE ESTUDO</small><strong id="studyElapsed"></strong><small class="timer-state"></small>','study-ring');
  const actions=document.createElement('div');
  actions.className='study-actions';
  const pause=button('',()=>{
    if(timer.paused){
      timer.elapsed+=(timer.paused-timer.started);
      timer.started=Date.now();timer.paused=0;
    }else timer.paused=Date.now();
    storeStudyTimer(timer);draw();
  });
  actions.append(pause);
  add(actions,'Finalizar',()=>{
    timer={...timer,elapsed:Math.max(1000,(timer.elapsed||0)+Math.max(0,(timer.paused||Date.now())-timer.started)),
      started:0,paused:0,finished:true,date:today()};
    storeStudyTimer(timer);
    studySession({},timer);
  },'primary');
  panel.append(actions);
  const notes=field('notes','Anotações rápidas',timer.notes,'textarea');
  notes.querySelector('textarea').oninput=event=>{timer.notes=event.target.value;storeStudyTimer(timer)};
  panel.append(notes);
  function draw(){
    pause.textContent=timer.paused?'Retomar':'Pausar';
    clock.querySelector('.timer-state').textContent=timer.paused?'Sessão pausada':'Sessão em andamento';
    clock.classList.toggle('paused',!!timer.paused);
    updateClock();
  }
  draw();
}
function studyForm(form,saveForm,label='Salvar'){
  const submit=document.createElement('button');
  submit.className='primary study-save';
  submit.textContent=label;
  form.append(submit);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    submit.disabled=true;
    try{await saveForm(form.elements)}
    catch(error){hikkiAlert(error.message)}
    finally{submit.disabled=false}
  };
  dlg.append(form);
}
function studyDateField(value){
  const label=field('date','Data',value,'date');
  label.classList.add('study-date');
  const input=label.querySelector('input');
  const mirror=document.createElement('span');
  mirror.setAttribute('aria-hidden','true');
  const update=()=>{mirror.textContent=input.value.split('-').reverse().join('/')};
  input.addEventListener('input',update);
  update();
  label.append(mirror);
  return label;
}
function studyChoices(name,label,options,value){
  const group=document.createElement('fieldset');
  group.className='study-choices study-'+name;
  const heading=document.createElement('legend');
  heading.textContent=label;
  group.append(heading);
  for(const [key,text] of options){
    const option=document.createElement('label');
    const radio=document.createElement('input');
    radio.type='radio';radio.name=name;radio.value=key;radio.checked=key===value;
    option.append(radio,document.createTextNode(text));
    group.append(option);
  }
  return group;
}
function studySession(record={},timer=null,returnTo=null){
  const initial={subjectId:subject,unitId:unit,title:'',date:today(),...record};
  const draft=timer?.draft||initial;
  const id=record.id||timer?.id||uid();
  const seconds=timer?timerSeconds(timer):studySeconds(record);
  const shownMinutes=Math.max(1,Math.round(seconds/60));
  let dirty=false;
  studyFrame(record.id?'Editar sessão':'Registrar sessão',async()=>{
    if(dirty&&!timer&&!await hikkiConfirm('Descartar as alterações da sessão?'))return;
    if(returnTo)returnTo();else{dlg.close();render()}
  });
  const form=document.createElement('form');
  form.className='study-form';
  studyLocation(form,{...initial,...(timer||{}),...timer?.draft});
  form.append(field('title','Assunto livre',draft.title||''),studyChoices('sessionKind','Tipo de estudo',studyKinds,draft.sessionKind||'reading'));
  const minutes=field('minutes','Minutos',draft.minutes??(seconds?shownMinutes:''),'number');
  Object.assign(minutes.querySelector('input'),{min:1,max:100000,required:true});
  form.append(minutes);
  const presets=document.createElement('div');
  presets.className='study-actions study-presets';
  for(const value of [15,30,45,60])add(presets,value+' min',()=>{
    form.elements.minutes.value=value;
    form.dispatchEvent(new Event('input',{bubbles:true}));
  });
  form.append(presets,studyDateField(draft.date||timer?.date||today()),
    studyChoices('rating','Como foi seu aprendizado? (opcional)',studyRatings,draft.rating||''),
    field('body','Observações (opcional)',draft.body??timer?.notes??'','textarea'));
  form.elements.date.required=true;
  form.oninput=()=>{
    dirty=true;
    if(timer){
      timer.draft=Object.fromEntries(new FormData(form));
      storeStudyTimer(timer);
    }
  };
  studyForm(form,async fields=>{
    const count=Number(fields.minutes.value);
    if(!Number.isFinite(count)||count<=0)throw Error('Informe uma duração positiva.');
    const values=Object.fromEntries(new FormData(form));
    const course=get(values.subjectId),module=get(values.unitId);
    await save({...record,...values,title:values.title.trim()||title(module||course||{type:'session'}),id,type:'session',created:record.created||Date.now(),
      minutes:count,durationSeconds:seconds&&count===shownMinutes?seconds:count*60});
    if(timer&&readStudyTimer()===null)localStorage.removeItem(timerKey);
    if(returnTo)returnTo();else{dlg.close();render()}
  },'Salvar sessão');
  if(timer)add(form,'Descartar sessão do cronômetro',async()=>{
    if(!await hikkiConfirm('Descartar o tempo e as anotações desta sessão?'))return;
    if(readStudyTimer()?.id===timer.id)localStorage.removeItem(timerKey);
    dlg.close();render();
  },'danger');
  if(record.id)add(form,'Excluir sessão',async()=>{
    if(!await hikkiConfirm('Mover esta sessão para a lixeira?'))return;
    await save({...get(id),deleted:true});
    if(returnTo)returnTo();else{dlg.close();render()}
  },'danger');
}
function studyHistory(period='week',selected=''){
  studyFrame('Meu aprendizado');
  const filter=document.createElement('div');
  filter.className='study-form study-filter';
  const periods=[['week','Esta semana'],['last','Semana passada'],['month','Este mês'],['all','Todo o histórico']];
  filter.append(field('period','Período',period,'select',periods),field('subject','Matéria',selected,'select',
    [['','Todas'],...active('subject').map(r=>[r.id,title(r)])]));
  const [p,s]=filter.querySelectorAll('select');
  filter.onchange=()=>studyHistory(p.value,s.value);
  dlg.append(filter);
  const from=period==='last'?shift(today(),-7):today();
  const week=studyWeekDays(from);
  const month=today().slice(0,7);
  const sessions=active('session').filter(r=>(!selected||studyRelations(r).subjectId===selected)&&
    (period==='all'||(period==='month'?r.date?.startsWith(month):week.includes(r.date)))).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||studyOrder(b,a));
  studyMetrics(dlg,[[studyDuration(studyTotal(sessions)),'Tempo estudado'],[sessions.length,'Sessões realizadas']]);
  const timeline=tile(dlg,'<h2>Tempo por dia</h2>','study-history-section');
  if(period==='week'||period==='last')studyGraph(timeline,sessions,week);
  else if(sessions.length)studyGraph(timeline,sessions,[...new Set(sessions.map(r=>r.date).filter(Boolean))].sort());
  else timeline.append('Nenhuma sessão neste período.');
  const sums=new Map();
  for(const record of sessions){
    const key=studyRelations(record).subjectId;
    sums.set(key,(sums.get(key)||0)+studySeconds(record));
  }
  const distribution=tile(dlg,'<h2>Distribuição por matéria</h2>','study-history-section');
  const total=studyTotal(sessions)||1;
  let i=0;
  for(const [id,seconds] of [...sums].sort((a,b)=>b[1]-a[1])){
    const label=title(get(id)||{title:id?'Matéria indisponível':'Estudo livre'});
    const item=progressMeter(seconds,total,label+' · '+studyDuration(seconds));
    item.querySelector('small').textContent=label+' · '+studyDuration(seconds)+' · '+Math.round(seconds/total*100)+'%';
    item.style.setProperty('--study-bar-color',studyColors[i++%studyColors.length]);
    distribution.append(item);
  }
  if(!sums.size)distribution.append('Sem tempo registrado.');
  studySection(dlg,'Sessões recentes');
  for(const r of sessions)studyRow(dlg,folderGlyph('clock'),title(r),
    [r.date?shortDate(r.date):'Sem data',studyKinds.find(([id])=>id===r.sessionKind)?.[1],studyDuration(studySeconds(r))].filter(Boolean).join(' · '),
    ()=>studySession(r,null,()=>studyHistory(period,selected)));
}
function studyFlashEditor(record={},returnTo=null){
  const initial={...studyRelations(record),...record};
  studyFrame(record.id?'Editar flashcard':'Novo flashcard',()=>returnTo?returnTo():dlg.close());
  const form=document.createElement('form');
  form.className='study-form';
  studyLocation(form,initial);
  form.append(field('title','Pergunta',record.title),field('body','Resposta',record.body,'textarea'));
  const content=field('parent','Conteúdo vinculado',record.parent||'','select');
  form.append(content);
  const select=form.elements.parent;
  const refresh=()=>{
    const module=form.elements.unitId.value;
    select.replaceChildren(new Option('Nenhum',''),...studyItems('topic',module).filter(r=>module&&r.parent===module).map(r=>new Option(title(r),r.id)));
  };
  refresh();
  if(record.parent){
    if(!Array.from(select.options).some(option=>option.value===record.parent))select.add(new Option('Vínculo anterior',record.parent));
    select.value=record.parent;
  }
  form.onchange=event=>{if(['subjectId','unitId'].includes(event.target.name))refresh()};
  form.elements.title.required=true;form.elements.body.required=true;
  studyForm(form,async fields=>{
    const values=Object.fromEntries(new FormData(form));
    if(!values.title.trim()||!values.body.trim())throw Error('Preencha a pergunta e a resposta.');
    if(!values.parent)delete values.parent;
    const next={...record,...values,parent:values.parent||'',id:record.id||uid(),type:'flash',created:record.created||Date.now()};
    await save(next);
    if(returnTo)returnTo();else{dlg.close();render()}
  });
  if(record.id)add(form,'Excluir flashcard',async()=>{
    if(!await hikkiConfirm('Mover este flashcard para a lixeira?'))return;
    await save({...get(record.id),deleted:true});
    if(returnTo)returnTo();else{dlg.close();render()}
  },'danger');
}
function studyFlashcards(context='',scope='all'){
  studyFrame(context?'Flashcards da unidade':'Flashcards');
  const back=()=>studyFlashcards(context,scope);
  const records=studyItems('flash').filter(r=>!context||studyRelations(r).unitId===context);
  const due=records.filter(r=>!r.nextReview||r.nextReview<=today());
  const filters=document.createElement('div');
  filters.className='study-actions';
  add(filters,'+ Novo',()=>studyFlashEditor({unitId:context,subjectId:get(context)?.parent||''},back),'primary');
  if(due.length)add(filters,'Revisar pendentes ('+due.length+')',()=>studyReview(due,back));
  if(records.length)add(filters,'Revisar todos',()=>studyReview(records,back));
  dlg.append(filters);
  segmented(dlg,[['all','Todos'],['due','Pendentes']],scope,value=>studyFlashcards(context,value));
  const visible=scope==='due'?due:records;
  if(!visible.length)tile(dlg,'<p>Nenhum flashcard nesta seleção.</p>','study-empty');
  for(const r of visible)studyRow(dlg,folderGlyph('checklist'),title(r),
    [get(studyRelations(r).unitId)?.title,r.nextReview?'Revisão '+shortDate(r.nextReview):'A revisar'].filter(Boolean).join(' · '),
    ()=>studyFlashEditor(r,back));
}
function studyReview(records,back,index=0,revealed=false){
  studyFrame('Revisão',back);
  dlg.append(progressMeter(index,records.length,'Cartões revisados'));
  if(index>=records.length){rememberStudyPoint('review',{ids:[]});tile(dlg,'<h2>Revisão concluída</h2><p>'+records.length+' cartão(ões) revisado(s).</p>','study-flashcard');add(dlg,'Voltar aos flashcards',back);return}
  rememberStudyPoint('review',{ids:records.slice(index).map(item=>item.id)});
  const record=get(records[index].id);
  const card=button('',()=>studyReview(records,back,index,!revealed),'study-flashcard');
  card.innerHTML='<small>'+(revealed?'RESPOSTA':'PERGUNTA')+'</small><strong>'+esc(revealed?record.body:title(record))+'</strong><small>Toque para virar o cartão</small>';
  dlg.append(card);
  if(!revealed){add(dlg,'Revelar resposta',()=>studyReview(records,back,index,true),'study-reveal');return}
  const actions=document.createElement('div');
  actions.className='study-actions study-grades';
  let pending=false;
  for(const [grade,days] of [['Difícil',1],['Razoável',3],['Fácil',7]])add(actions,grade,async()=>{
    if(pending)return;
    pending=true;
    try{
      const current=get(record.id);
      await save({...current,nextReview:shift(today(),days),reviewHistory:[...(current.reviewHistory||[]),{grade,date:today()}]});
      studyReview(records,back,index+1);
    }finally{pending=false}
  });
  dlg.append(actions);
}
function studyWebUrl(value){
  try{const url=new URL(value);if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href}catch{}
  return '';
}
function openAcademicLink(value){
  const url=studyWebUrl(value);
  if(!url){studyCollegeSettings();return}
  window.open(url,'_blank','noopener,noreferrer');
}
function studyMaterials(module){
  studySection(main,'Materiais de estudo','+ Material',()=>studyMaterialEditor(module));
  const materials=studyItems('material',module.id);
  const withFiles=studyItems('topic',module.id).filter(r=>r.attachments?.length);
  if(!materials.length&&!withFiles.length)tile(main,'<p>Nenhum material nesta unidade.</p>','study-empty');
  for(const r of materials){
    const box=tile(main,'<h3>'+esc(title(r))+'</h3>','study-material');
    if(studyWebUrl(r.url))add(box,'Abrir link ↗',()=>window.open(studyWebUrl(r.url),'_blank','noopener,noreferrer'));
    for(const attachment of r.attachments||[])studyAttachment(box,attachment);
    add(box,'Editar',()=>studyMaterialEditor(module,r));
  }
  for(const r of withFiles){
    const box=tile(main,'<h3>'+esc(title(r))+'</h3>','study-material');
    for(const attachment of r.attachments)studyAttachment(box,attachment);
    add(box,'Abrir conteúdo',()=>edit('topic',r));
  }
}
function studyAttachment(box,attachment){
  const line=document.createElement('div');
  line.className='study-attachment-row';
  const label=document.createElement('small');
  label.textContent=attachment.name+' · '+(attachment.blob?.type||'Arquivo');
  line.append(label);
  add(line,'Abrir arquivo',()=>{
    if(!attachment.blob?.size)throw Error('O arquivo não está disponível.');
    const href=URL.createObjectURL(attachment.blob);
    const link=document.createElement('a');
    link.href=href;link.download=attachment.name;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),60000);
  });
  if(attachment.blob?.size&&navigator.canShare){
    const file=new File([attachment.blob],attachment.name,{type:attachment.blob.type});
    if(navigator.canShare({files:[file]}))add(line,'Compartilhar',async()=>{
      try{await navigator.share({files:[file]})}catch(error){if(error.name!=='AbortError')throw error}
    });
  }
  box.append(line);
}
function studyMaterialEditor(module,record={}){
  studyFrame(record.id?'Editar material':'Novo material');
  const form=document.createElement('form');
  form.className='study-form';
  form.append(field('title','Nome',record.title),field('url','Link (opcional)',record.url,'url'));
  const files=field('files','Anexar arquivos','','file');
  files.querySelector('input').multiple=true;
  form.append(files);
  form.elements.title.required=true;
  let attachments=[...(record.attachments||[])];
  const existing=document.createElement('div');
  form.append(existing);
  const show=()=>{
    existing.replaceChildren();
    for(const entry of attachments){
      const row=document.createElement('div');
      studyAttachment(row,entry);
      add(row,'Remover anexo',async()=>{
        if(await hikkiConfirm('Remover este anexo do material?')){attachments=attachments.filter(x=>x!==entry);show()}
      },'danger');
      existing.append(row);
    }
  };
  show();
  studyForm(form,async fields=>{
    const title=fields.title.value.trim();
    const raw=fields.url.value.trim();
    const url=studyWebUrl(raw);
    if(!title||raw&&!url)throw Error('Informe um nome e um link HTTP ou HTTPS válido.');
    const next=attachments.concat(await Promise.all([...fields.files.files].map(prepareAttachment)));
    if(!next.length&&!url)throw Error('Adicione um arquivo ou um link.');
    await save({...record,id:record.id||uid(),type:'material',parent:module.id,title,url,attachments:next,created:record.created||Date.now()});
    dlg.close();render();
  });
  if(record.id)add(form,'Mover material para a lixeira',async()=>{
    if(!await hikkiConfirm('Mover o material para a lixeira?'))return;
    await save({...get(record.id),deleted:true});dlg.close();render();
  },'danger');
}
const legacyAvaUrl='https://ava.unigrande.edu.br/avaunigrande/my/';
const academicEvents=()=>active('reminder').filter(r=>r.source==='ava'&&!r.avaCancelled).sort(reminderOrder);
function academicDate(r){
  const start=shortDate(r.date);
  if(r.avaEnd&&r.avaEnd!==r.date)return start+' a '+shortDate(r.avaEnd);
  return start+(r.avaAllDay?' · Dia inteiro':r.time?' · '+r.time:'');
}
function studyCollegeSettings(){
  const record=studyProfile()||{};
  studyFrame('Configurar faculdade',studyCollege);
  const form=document.createElement('form');
  form.className='study-form';
  form.append(field('institution','Instituição',record.institution),field('course','Curso',record.course),
    field('modality','Modalidade',record.modality,'select',[['','Não informada'],['Presencial','Presencial'],['Remoto','Remoto'],['Híbrido','Híbrido']]),
    field('avaUrl','Endereço do AVA',record.avaUrl,'url'),field('portalUrl','Endereço do portal do aluno',record.portalUrl,'url'),
    field('leadMinutes','Antecedência dos avisos do calendário',String(record.leadMinutes??0),'select',reminderLeads.map(([n,label])=>[String(n),label])));
  form.elements.institution.required=true;
  studyForm(form,async()=>{
    const values=Object.fromEntries(new FormData(form));
    if(!values.institution.trim()||['avaUrl','portalUrl'].some(key=>values[key]&&!studyWebUrl(values[key])))throw Error('Informe a instituição e endereços HTTP ou HTTPS válidos.');
    const next={...record,...values,id:'study-college',type:'college',title:values.institution.trim(),leadMinutes:Number(values.leadMinutes)};
    const changed=next.leadMinutes!==(record.leadMinutes??0);
    await write([next,...(changed?academicEvents().filter(r=>!r.done).map(r=>({...r,leadMinutes:next.leadMinutes,alerted:null})):[])]);
    studyCollege();render();
  });
}
let academicStart='',academicEnd='';
function studyCollege(){
  studyFrame('Minha faculdade');
  const record=studyProfile();
  const header=tile(dlg,'<h2>'+esc(record?.institution||'Configure sua faculdade')+'</h2><p>'+
    esc([record?.course,record?.modality].filter(Boolean).join(' · ')||'Adicione instituição, curso e links para centralizar seu calendário.')+'</p>','study-college-bio');
  add(header,'Configurar faculdade e avisos',studyCollegeSettings);
  const links=document.createElement('div');
  links.className='study-actions';
  add(links,'Acessar AVA ↗',()=>openAcademicLink(record?.avaUrl||legacyAvaUrl));
  add(links,record?.portalUrl?'Portal do aluno ↗':'Configurar portal do aluno',()=>openAcademicLink(record?.portalUrl));
  dlg.append(links);
  studySection(dlg,'Calendário acadêmico');
  const range=document.createElement('div');
  range.className='study-form study-filter';
  range.append(field('begin','Desde',academicStart,'date'),field('end','Até',academicEnd,'date'));
  range.onchange=()=>{
    const [start,end]=range.querySelectorAll('input');
    academicStart=start.value;academicEnd=end.value;studyCollege();
  };
  dlg.append(range);
  const events=academicEvents().filter(r=>(r.avaEnd||r.date)>=(academicStart||today())&&(!academicEnd||r.date<=academicEnd));
  if(!events.length)tile(dlg,'<p>Nenhum compromisso no período.</p>','study-empty');
  for(const r of events)studyRow(dlg,folderGlyph('calendar'),title(r),academicDate(r),()=>edit('reminder',r));
  const importer=tile(dlg,'<h3>Importação do calendário</h3><p>'+
    esc(localStorage.getItem('avaLast')?'Última atualização · '+localStorage.getItem('avaLast'):'Calendário ainda não importado.')+'</p>','study-college-bio');
  if(avaStatus){
    const result=document.createElement('p');
    result.setAttribute('role','status');result.textContent=avaStatus;importer.append(result);
  }
  const file=document.createElement('input');
  file.type='file';file.accept='.ics,text/calendar';file.hidden=true;
  file.onchange=act(async()=>{
    if(!file.files[0])return;
    await importAva(await file.files[0].text());
    studyCollege();
  });
  importer.append(file);
  add(importer,'Importar calendário (.ics)',()=>file.click(),'primary');
  if(localStorage.getItem(avaKey))add(importer,'Sincronizar calendário',async()=>{await syncAva();studyCollege()});
  studyAssessmentList(dlg,active('assessment'),()=>studyAssessment({},studyCollege),studyCollege);
}
function studyAssessmentList(root,records,create,returnTo=null){
  studySection(root,'Avaliações','+ Nova',create);
  if(!records.length)tile(root,'<p>Nenhuma avaliação registrada.</p>','study-empty');
  for(const r of [...records].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||studyOrder(a,b)))studyRow(root,folderGlyph('checklist'),title(r),
    r.score+' / '+r.maxScore+(r.date?' · '+shortDate(r.date):''),()=>studyAssessment(r,returnTo));
}
function studyAssessment(record={},returnTo=null){
  const finished=()=>{if(returnTo)returnTo();else{dlg.close();render()}};
  studyFrame(record.id?'Editar avaliação':'Nova avaliação',finished);
  const form=document.createElement('form');
  form.className='study-form';
  studyLocation(form,record);
  form.append(field('title','Título',record.title),field('date','Data',record.date||today(),'date'),
    field('score','Nota obtida',record.score,'number'),field('maxScore','Nota máxima',record.maxScore,'number'),
    field('body','Observações',record.body,'textarea'));
  for(const key of ['title','date','score','maxScore'])form.elements[key].required=true;
  for(const key of ['score','maxScore'])Object.assign(form.elements[key],{step:'any',min:0});
  studyForm(form,async()=>{
    const values=Object.fromEntries(new FormData(form));
    const score=Number(values.score),maxScore=Number(values.maxScore);
    if(!values.title.trim()||!(maxScore>0)||score<0||score>maxScore)throw Error('Informe um título e uma nota entre zero e a nota máxima.');
    await save({...record,...values,score,maxScore,id:record.id||uid(),type:'assessment',created:record.created||Date.now()});
    finished();
  });
  if(record.id)add(form,'Excluir avaliação',async()=>{
    if(!await hikkiConfirm('Mover esta avaliação para a lixeira?'))return;
    await save({...get(record.id),deleted:true});finished();
  },'danger');
}
function globalSearch(initial='',initialScope=0){
  if(locked)return;
  settingsFrame('Pesquisa global',()=>dlg.close());
  dlg.classList.add('global-search-screen');
  const search=document.createElement('div');
  search.className='global-search-field';
  const input=document.createElement('input');
  input.type='search';
  input.placeholder='Pesquisar todos os registros';
  input.setAttribute('aria-label','Pesquisar todos os registros');
  input.value=typeof initial==='string'?initial:'';
  const clear=button('×',()=>{input.value='';input.focus();schedule(true)});
  clear.setAttribute('aria-label','Limpar pesquisa');
  search.append(input,clear);
  const filter=document.createElement('div');
  filter.className='global-search-filters';
  const results=document.createElement('div');
  results.className='global-results';
  dlg.append(search,filter,results);
  const areas=[[],['note','folder'],['diary'],['reminder'],['subject','unit','topic','flash','session','college','material','assessment']];
  const labels=['Tudo','Notas','Diário','Lembretes','Estudos'];
  let scope=initialScope,timer=null;
  function drawFilters(){
    filter.replaceChildren();
    segmented(filter,labels.map((label,index)=>[index,label]),scope,value=>{
      scope=value;drawFilters();schedule(true);
      filter.querySelector('[aria-pressed="true"]')?.focus();
    });
  }
  const allowed=r=>{
    if(locked||!r||r.deleted||r.archived||hiddenByParent(r)||r.privateReminder||!recordVisible(r))return false;
    for(let parent=get(r.parent);parent;parent=get(parent.parent))if(parent.archived)return false;
    return true;
  };
  function open(r){
    if(!allowed(get(r.id)))return schedule(true);
    const from=input.value;
    const original=search;
    function returnToSearch(){
      if(dlg.open&&dlg.contains(original))return;
      dlg.removeEventListener('close',returnToSearch);
      if(!locked&&!dlg.open)globalSearch(from,scope);
    }
    if(r.type==='material')studyMaterialEditor(get(r.parent),r);
    else if(r.type==='college')studyCollege();
    else if(r.type==='assessment')studyAssessment(r);
    else edit(r.type,r);
    if(dlg.open&&!dlg.contains(original))dlg.addEventListener('close',returnToSearch);
  }
  function update(){
    if(!dlg.open||!dlg.contains(search))return;
    clear.hidden=!input.value;
    results.replaceChildren();
    const words=normalizeSearch(input.value).trim().split(/\s+/).filter(Boolean);
    if(!words.length){tile(results,'<p>Pesquise títulos, conteúdos ou etiquetas do seu espaço.</p>','home-empty');return}
    const groups=new Map();
    const typesByArea=new Map(areas.flatMap((kinds,index)=>kinds.map(kind=>[kind,index])));
    for(const r of rows){
      const group=typesByArea.get(r.type);
      if(!group||scope&&group!==scope||!allowed(r))continue;
      const hay=normalizeSearch([r.title,r.body,r.category,r.tasks,r.mood,r.date,r.institution,r.course,
        r.notificationMessage,r.description,r.url,...(Array.isArray(r.tags)?r.tags:[]),...(Array.isArray(r.moodTags)?r.moodTags:[]),
        ...studyTasks(r).map(task=>task.title)].join(' '));
      if(!words.every(word=>hay.includes(word)))continue;
      if(!groups.has(group))groups.set(group,[]);
      groups.get(group).push(r);
    }
    for(const [j,records] of [...groups].sort((a,b)=>a[0]-b[0])){
      sectionHeader(results,labels[j]);
      const group=document.createElement('div');
      group.className='global-result-group';
      results.append(group);
      let shown=0;
      function drawMore(){
        group.querySelector('.search-more')?.remove();
        for(const r of records.slice(shown,shown+20)){
          const row=button('',()=>open(r),'search-result tone-'+j);
          row.innerHTML=tabIcon(j)+'<span><strong>'+esc(title(r))+'</strong><small>'+
            esc(shortPreview(r.body||r.description||r.category||(r.tags||[]).join(' · ')||types[r.type],95))+'</small></span><span aria-hidden="true">›</span>';
          group.append(row);
        }
        shown+=20;
        if(shown<records.length)add(group,'Mostrar mais em '+labels[j],drawMore,'search-more');
      }
      drawMore();
    }
    if(!groups.size)tile(results,'<p>Nenhum registro encontrado.</p>','home-empty');
  }
  function schedule(immediate=false){
    clearTimeout(timer);
    if(immediate)update();else timer=setTimeout(update,125);
  }
  input.oninput=()=>schedule();
  input.onkeydown=event=>{if(event.key==='Enter')schedule(true)};
  drawFilters();
  update();
  input.focus();
}
let backupBusy=false;async function backup(verified=false){if(localStorage.getItem('pin')&&verified!==true){askAreaPin(()=>backup(true));return}if(backupBusy)return hikkiAlert('Já existe um backup em andamento.');backupBusy=true;try{const data=[],noteLabels=[],diaryFeelings=[];for(const r of rows){
if(r.type==='diaryFeeling'){if(!r.deleted)diaryFeelings.push(r.title);continue}
if(r.type==='noteLabel'){
  if(!r.deleted)noteLabels.push({title:r.title,color:safeColor(r.color)});
  continue;
}
const attachments=[];for(const a of r.attachments||[]){const b=new Uint8Array(await a.blob.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));attachments.push({name:a.name,type:a.blob.type,data:btoa(s),caption:a.caption,paragraph:a.paragraph})}data.push({...r,attachments});await new Promise(resolve=>setTimeout(resolve,0))}const blob=new Blob([packBackup(JSON.stringify({format:'hikki-notes',version:1,items:data,homeLayout:homePreferences(),appearance:{theme:currentTheme(),custom:activeCustomTheme()},...(noteLabels.length?{noteLabels}: {}),...(diaryFeelings.length?{diaryFeelings}: {})}))],{type:'application/zip'});const name='hikki-backup-'+today()+'-'+Date.now()+'.zip';if(window.Capacitor?.isNativePlatform?.()){const plugin=window.Capacitor.Plugins.HikkiBackup;if(!plugin)throw Error('Seletor nativo indisponível (R45)');await plugin.begin();for(let offset=0;offset<blob.size;offset+=196608){const bytes=new Uint8Array(await blob.slice(offset,offset+196608).arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));await plugin.append({data:btoa(raw)});await new Promise(resolve=>setTimeout(resolve,0))}const result=await plugin.save({name});if(result?.bytes!==blob.size||blob.size<22)throw Error('Gravação não confirmada');localStorage.setItem('lastBackup',today());hikkiAlert('Backup salvo e verificado: '+name+' ('+result.bytes+' bytes)')}else{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);hikkiAlert('Download solicitado. Confira o arquivo na pasta de downloads.')}}catch(e){hikkiAlert('Não foi possível exportar o backup: '+(e.message||e))}finally{backupBusy=false}}async function restore(file,verified=false){if(!file||file.size===0)throw Error('Arquivo vazio (0 bytes). Gere um novo backup.');if(localStorage.getItem('pin')&&!verified){askAreaPin(()=>restore(file,true));return}const b=JSON.parse(await unpackBackup(file));if(b.format!=='hikki-notes'||b.version!==1||!Array.isArray(b.items))throw Error('Backup incompatível');const ids=new Set();const items=b.items.map(r=>{if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||!Object.hasOwn(types,r.type)|| (r.attachments!=null&&!Array.isArray(r.attachments)))throw Error('Registro inválido');ids.add(r.id);if(r.tags!=null&&(!Array.isArray(r.tags)||r.tags.some(tag=>typeof tag!=='string')))throw Error('Etiquetas inválidas');if(r.moodTags!=null&&(!Array.isArray(r.moodTags)||r.moodTags.some(tag=>typeof tag!=='string')))throw Error('Sentimentos inválidos');for(const k of ['title','body','category','date','time','tasks','parent','link','mood'])if(r[k]!=null&&typeof r[k]!=='string')throw Error('Campo inválido: '+k);return {...r,attachments:(r.attachments||[]).map(a=>{if(!a||typeof a.name!=='string'||typeof a.data!=='string'||typeof a.type!=='string')throw Error('Anexo inválido');return {name:a.name,blob:new Blob([Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))],{type:a.type}),...(typeof a.caption==='string'?{caption:a.caption}:{}),...(Number.isInteger(a.paragraph)?{paragraph:a.paragraph}:{})}})}});if(!await hikkiConfirm('Mesclar backup com os dados atuais? Registros com o mesmo ID serão substituídos.'))return;if(items.some(r=>r.privateReminder)&&!localStorage.getItem('pin'))return hikkiAlert('Configure um PIN antes de restaurar este backup com lembretes privados.');const labels=[];
if(b.noteLabels!==undefined){
  if(!Array.isArray(b.noteLabels))throw Error('Cores de etiqueta inválidas');
  const colors=new Map();
  for(const label of b.noteLabels){
    if(typeof label?.title!=='string'||!label.title.trim()||safeColor(label.color,'')==='')throw Error('Cor de etiqueta inválida');
    colors.set(label.title,label.color);
  }
  for(const [title,color] of colors)labels.push({id:labelRecord(title)?.id||uid(),type:'noteLabel',title,color});
}
const feelings=[];
if(b.diaryFeelings!==undefined){
  if(!Array.isArray(b.diaryFeelings)||b.diaryFeelings.some(name=>typeof name!=='string'||!name.trim()||name.length>64))throw Error('Sentimentos inválidos');
  for(const [key,title] of new Map(b.diaryFeelings.map(name=>[diaryFeelingKey(name),name.trim()])))feelings.push({
    id:'diary-feeling:'+encodeURIComponent(key),type:'diaryFeeling',title
  });
}
await write([...items,...labels,...feelings]);
if(b.homeLayout&&typeof b.homeLayout==='object'&&!Array.isArray(b.homeLayout))localStorage.setItem(homePreferenceKey,JSON.stringify(normalizeHome(b.homeLayout)));
if(b.appearance&&typeof b.appearance==='object'){
  const restored=b.appearance.theme;
  const palette=normalizeCustomTheme(b.appearance.custom);
  if(b.appearance.custom&&customThemeValid(palette))localStorage.setItem(customThemeKey,JSON.stringify(palette));
  if(typeof restored==='string'&&Object.hasOwn(themes,restored))localStorage.setItem('hikkiTheme',restored);
  applyTheme();
}
dlg.close();render();hikkiAlert('Backup restaurado com sucesso: '+items.length+' registro(s).')}
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('')}function lock(){main.classList.remove('notes-space','diary-space','sport-space');clearCalendarUrls();privateView=false;areaGranted=false;locked=true;main.dataset.tab='0';dlg.close();$('#nav').replaceChildren();main.innerHTML='<h1>Hikki Notes</h1><p>Digite seu PIN</p>';const i=document.createElement('input');i.type='password';main.append(i);add(main,'Desbloquear',async()=>{if(await hash(i.value)===localStorage.getItem('pin')){grantPinSession();locked=false;render();openNotificationMatch();openLinkedNote()}else hikkiAlert('PIN incorreto')},'primary')}
setInterval(updateClock,1000);function notificationPayload(r){const linked=get(r.link);
const linkedArea=({note:1,diary:2,subject:4,unit:4,topic:4,flash:4})[linked?.type];
const visible=r.notificationPrivacy==='public'&&!r.privateReminder&&!areaNeedsPin(3)&&!areaNeedsPin(linkedArea)&&!pinAreas().includes('all');return [visible?(r.title||'Lembrete'):'Hikki Notes',{body:visible?(r.notificationMessage||r.body||'Você tem um lembrete pendente.'):'Você tem um lembrete pendente. Abra o aplicativo para visualizar.',tag:r.id,icon:'./icon-192.png',timestamp:Date.now(),...(linked?.type==='note'&&!r.privateReminder?{data:{noteReminder:r.id}}:{})}]}let checkingAlerts=false;
const notificationCategories={
  personal:'Lembretes pessoais',academic:'Compromissos acadêmicos',private:'Lembretes privados',sports:'Lembretes pré-jogo'
};
function notificationCategory(record){
  if(record.privateReminder)return 'private';
  if(record.source==='ava')return 'academic';
  if(record.source==='sports'||record.id?.startsWith('football-'))return 'sports';
  return 'personal';
}
const allowsLocalNotification=record=>localStorage.getItem('hikkiAlerts-'+notificationCategory(record))!=='0';
function settingsNotificationCategories(root){
  const group=tile(root,'<h2>Categorias de avisos locais</h2>','settings-notifications');
  for(const [key,label] of Object.entries(notificationCategories)){
    const pref='hikkiAlerts-'+key;
    const toggle=field(key,label,localStorage.getItem(pref)!=='0','checkbox');
    const input=toggle.querySelector('input');
    input.onchange=act(async()=>{
      localStorage.setItem(pref,input.checked?'1':'0');
      await syncNativeAlerts();
    });
    group.append(toggle);
  }
  add(root,'Alertas ao vivo do Meu Time',teamSettings);
}
async function checkAlerts(){
  if(nativeAlerts()||!db||checkingAlerts||!localStorage.getItem('reminderAlerts')||!('Notification' in window)||Notification.permission!=='granted')return;
  checkingAlerts=true;
  try{
    const reg=await navigator.serviceWorker?.getRegistration();
    if(!reg)return;
    const now=Date.now();
    for(const r of rows){
      if(r.type!=='reminder'||r.deleted||r.done||!allowsLocalNotification(r)||r.id.startsWith('football-')&&!teamReminderEnabled(r))continue;
      const due=reminderTimes(r).alert;
      const key=String(+due);
      if(!due||+due>now||r.alerted===key||!reminderLead(r)&&r.alerted===r.date+'T'+r.time)continue;
      const latest=get(r.id);
      if(!latest||latest.deleted||latest.done||+reminderTimes(latest).alert!==+due)continue;
      await reg.showNotification(...notificationPayload(latest));
      const current=get(r.id);
      if(current&&!current.deleted&&!current.done&&+reminderTimes(current).alert===+due)await save({...current,alerted:key});
    }
  }catch(error){console.warn(error)}finally{checkingAlerts=false}
}
setInterval(checkAlerts,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkAlerts()});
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
  dlg.classList.add('app-settings');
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
  settingsFrame('Configurações',()=>dlg.close());
  dlg.classList.add('app-settings');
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
    dlg.classList.add('app-settings');
    const list=group('Preferências');
    list.classList.add('settings-content');
    list.append(...children.filter(Boolean));
    return list;
  }
  const appearance=()=>{
    settingsFrame('Aparência',settings);
    dlg.classList.add('app-settings');
    const gallery=document.createElement('div');
    gallery.className='theme-gallery';
    for(const [id,[name,bg,card,accent]] of Object.entries(themes)){
      const colors=id==='custom'?activeCustomTheme():{background:bg,surface:card,accent};
      const choice=button('',()=>{
        if(id==='custom'){customThemeEditor(appearance);return}
        localStorage.setItem('hikkiTheme',id);
        applyTheme();
        render();
        appearance();
        dlg.querySelector('[data-theme-choice="'+id+'"]')?.focus();
      },'theme-swatch');
      choice.dataset.themeChoice=id;
      choice.setAttribute('aria-pressed',String(currentTheme()===id));
      choice.style.cssText='--swatch-bg:'+colors.background+';--swatch-card:'+colors.surface+';--swatch-accent:'+colors.accent;
      choice.innerHTML='<span class="swatch-preview"><strong>Hikki Notes</strong><i></i><i></i></span><strong>'+name+
        ' Edition</strong><small>'+(currentTheme()===id?'Selecionado':'Selecionar')+'</small>';
      gallery.append(choice);
    }
    dlg.append(gallery);
    const meta=tile(dlg,'<small>TEMA ATIVO</small><h2>'+esc(themes[currentTheme()][0])+' Edition</h2><p>Seu espaço, seu tempo.</p>','settings-theme-live');
    add(meta,'Editar tema Custom',()=>customThemeEditor(appearance),'tile-action');
    const motion=find('animações');
    if(motion)add(dlg,motion.textContent,()=>{motion.click();appearance()},'settings-switch-action');
  };
  let list=group('Personalização');
  entry(list,'Aparência','Temas e animações',0,appearance);
  entry(list,'Tela inicial','Ordem e visibilidade dos cartões',0,()=>personalizeHome(true));
  list=group('Preferências');
  entry(list,'Notificações','Avisos e permissões',3,()=>{
    const content=page('Notificações',find('notificações'));
    settingsNotificationCategories(content);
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
  entry(list,'Ajuda','Backup, acesso e avisos',0,()=>{
    const help=page('Ajuda');
    for(const [title,text] of [
      ['Backup','Exporte um ZIP e guarde uma cópia em local seguro antes de atualizar ou trocar de aparelho.'],
      ['PIN','As áreas protegidas exigem o PIN configurado. A proteção controla o acesso dentro do aplicativo.'],
      ['Avisos','A entrega de avisos depende das permissões e dos canais do Android. Confira o diagnóstico em Notificações.']
    ])tile(help,'<h2>'+title+'</h2><p>'+text+'</p>','settings-info');
  });
  entry(list,'Sobre o Hikki Notes','Versão e créditos',0,openAbout);
  if(localStorage.getItem('hikkiDev')){
    list=group('Central do desenvolvedor');
    entry(list,'Testes de notificações','Permissões e avisos de teste',3,developerPanel);
    entry(list,'Diagnóstico esportivo','ESPN, monitor e Firebase',3,teamDiagnostic);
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
  dlg.classList.add('app-settings');
  const typeByArea=[
    [],['note','folder'],['diary'],['reminder'],['subject','unit','topic','flash','session','college','material','assessment']
  ];
  segmented(dlg,[[0,'Todos'],...tabs.slice(1).map((label,i)=>[i+1,label])],area,trashPage);
  const deleted=rows.filter(r=>r.deleted&&r.type!=='noteLabel'&&r.type!=='diaryFeeling'&&recordVisible(r)&&(!area||typeByArea[area].includes(r.type)));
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
const homeSearchIcon=button('⌕',()=>globalSearch(),'home-header-search');
homeSearchIcon.setAttribute('aria-label','Abrir pesquisa global');
$('#settings').before(homeSearchIcon);
$('#settings').onclick=settings;(async()=>{try{const open=indexedDB.open('hikki-notes',1);open.onupgradeneeded=()=>open.result.createObjectStore('items',{keyPath:'id'});db=await req(open);await load();const incoming=new URLSearchParams(location.hash.slice(1)).get('noteReminder');if(incoming)history.replaceState(null,'',location.pathname+location.search);syncNativeAlerts().catch(console.warn);if(pinAreas().includes('all')&&!pinSession())lock();else render();if(incoming)queueLinkedNote(incoming);if(window.Capacitor?.isNativePlatform?.()&&'serviceWorker'in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.unregister()));if(window.caches){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('hikki-1.0.')).map(k=>caches.delete(k))) }if(navigator.serviceWorker.controller){location.reload();return}}else if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{let requested=false;const offer=()=>{if(!reg.waiting||!navigator.serviceWorker.controller||document.querySelector('#updateNotice'))return;const b=button('Nova versão disponível · Atualizar agora',async()=>{if(dlg.open){hikkiAlert('Feche o editor e salve seus registros antes de atualizar.');return}if(!await hikkiConfirm('Atualizar o Hikki Notes agora? Seus registros serão preservados.'))return;requested=true;reg.waiting?.postMessage({type:'SKIP_WAITING'})});b.id='updateNotice';document.body.prepend(b)};navigator.serviceWorker.addEventListener('controllerchange',()=>{if(requested)location.reload()});const watch=()=>{reg.installing?.addEventListener('statechange',offer);offer()};watch();reg.addEventListener('updatefound',watch);const check=()=>{reg.update().then(offer).catch(()=>{})};check();document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});setInterval(()=>{if(!document.hidden)check()},300000)}).catch(console.error);checkAlerts();listenLocalNotification();openNotificationMatch();if(localStorage.getItem(avaKey))syncAva().catch(console.warn)}catch(e){main.textContent='Erro ao iniciar: '+e.message}})();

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
  if(['subject','unit','topic','flash','session','college','material','assessment'].includes(type)||r.source==='ava')return 'ic_stat_study';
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
    const now=Date.now();
    const pending=new Map((await plugin.getPending()).notifications.filter(n=>n.id>=100000&&n.id<2000000000).map(n=>[n.id,n]));
    const notifications=[];
    const used=new Set();
    if(allowed)for(const r of rows){
      if(r.type!=='reminder'||r.deleted||r.done||!r.date||!r.time||!allowsLocalNotification(r))continue;
      const match=/^football-espn-(\d{1,24})$/.exec(r.id)?.[1];
      if(match&&!teamReminderEnabled(r))continue;
      const at=reminderTimes(r).alert;
      if(!at)continue;
      let id=100000+([...r.id].reduce((h,c)=>(Math.imul(h,31)+c.charCodeAt(0))>>>0,0)%1999800000);
      while(used.has(id))id++;
      used.add(id);
      let [title,opts]=notificationPayload(r);
      if(match&&r.source==='sports'&&title!=='Hikki Notes'){opts={...opts,body:title};title='O Verdão entra em campo '+(reminderLead(r)?'em '+reminderLead(r)+' min':'agora');}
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
function recordVisible(r){if(r.privateReminder)return !locked&&tab===3&&privateView&&(!areaNeedsPin(3)||areaGranted);const i=({note:1,noteLabel:1,folder:1,diary:2,diaryFeeling:2,reminder:3,subject:4,unit:4,topic:4,flash:4,session:4,college:4,material:4,assessment:4})[r.type];return !areaNeedsPin(i)||(tab===i&&(areaGranted||pinSession()))}
function askAreaPin(done,required=false){const d=document.createElement('dialog');d.className='hikki-message';const h=document.createElement('h2');h.textContent='Área protegida';const i=document.createElement('input');i.type='password';i.placeholder='Digite seu PIN';d.append(h,i);add(d,'Desbloquear',async()=>{if(await hash(i.value)!==localStorage.getItem('pin'))return hikkiAlert('PIN incorreto');grantPinSession();d.close();await done()},'primary');if(!required)add(d,'Cancelar',()=>d.close());else d.addEventListener('cancel',e=>e.preventDefault());document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal()}
function areaGate(){clearCalendarUrls();main.replaceChildren();heading('Área protegida','Informe seu PIN para continuar.');add(main,'Desbloquear',()=>askAreaPin(()=>{areaGranted=true;render();openNotificationMatch();openLinkedNote()}),'primary');add(main,'Voltar ao início',()=>go(0))}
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

function topicCard(r){const c=card('');c.classList.add('study-topic');const top=document.createElement('div');top.className='study-topic-top';c.append(top);const open=button(title(r),()=>edit('topic',r),'study-topic-title');top.append(open);const menu=document.createElement('details');menu.className='study-topic-menu';const summary=document.createElement('summary');summary.textContent='⋯';summary.setAttribute('aria-label','Opções do conteúdo');menu.append(summary);top.append(menu);const actions=document.createElement('div');actions.className='study-topic-actions';menu.append(actions);add(actions,r.done?'Marcar não estudado':'Marcar estudado',async()=>{await save({...get(r.id),done:!r.done,studyStatus:r.done?'new':'learned'});render()});add(actions,'Criar lembrete',()=>edit('reminder',{link:r.id,date:today(),title:title(r)}));add(actions,'Criar flashcard',()=>edit('flash',{parent:r.id}));add(actions,'Mover para lixeira',async()=>{if(await hikkiConfirm('Mover este conteúdo para a lixeira?')){await save({...get(r.id),deleted:true});render()}},'danger');const flashes=active('flash').filter(x=>x.parent===r.id);const meta=document.createElement('small');meta.dataset.studyStatus=r.studyStatus||(r.done?'learned':'new');meta.textContent=(({new:'Não iniciado',studying:'Estudando',review:'Precisa de revisão',learned:'Aprendido'})[r.studyStatus]||(r.done?'Aprendido':'Não iniciado'))+' · '+flashes.length+' flashcard(s)';c.append(meta);if(flashes.length){const group=document.createElement('details');group.className='study-flash-group';const label=document.createElement('summary');label.textContent='Flashcards';group.append(label);flashes.forEach(x=>add(group,title(x),()=>edit('flash',x)));c.append(group)}}
function unitTrash(id){resetDialog();const h=document.createElement('h2');h.textContent='Lixeira da unidade';dlg.append(h);const items=rows.filter(r=>r.type==='topic'&&r.parent===id&&r.deleted&&recordVisible(r));if(!items.length){const p=document.createElement('p');p.textContent='Nenhum conteúdo na lixeira.';dlg.append(p)}for(const r of items)add(dlg,'Restaurar: '+title(r),async()=>{await save({...get(r.id),deleted:false});unitTrash(id);render()});add(dlg,'Fechar',()=>dlg.close());if(!dlg.open)dlg.showModal()}

function teamAutoTick(){
  if(document.hidden||locked||teamBusy||dlg.open||!teamExpanded||tab!==3)return;
  const cache=teamCache(),now=Date.now(),games=cache.games||[];
  if(games.some(g=>g.status==='LIVE'&&!liveFresh(g))&&main.querySelector('.sport-card-head strong')?.textContent.includes('AO VIVO'))render();
  if(localStorage.getItem('hikkiTeamAutoSync')==='0')return;
  const live=games.some(g=>g.status==='LIVE'||g.status==='NS'&&now>=Date.parse(g.date)-60000&&now<Date.parse(g.date)+5*3600000);
  const interval=teamFailures?Math.min(900000,60000*2**Math.min(teamFailures,4)):live?60000:3600000;
  if(now-Math.max(cache.at||0,teamAttempt)<interval)return;
  teamSync(true);
}
setInterval(teamAutoTick,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){teamAutoTick();openNotificationMatch();syncNativeAlerts().catch(console.warn)}});

function sportsSimulator(fromSports=false){
 if(!fromSports&&!localStorage.getItem('hikkiDev'))return;
 resetDialog();if(fromSports)dlg.classList.add('sport-simulation');let h=0,a=0,state='pre';const heading=document.createElement('h2');heading.textContent='Simulação esportiva';dlg.append(heading);
 const info=document.createElement('p');info.textContent='TESTE LOCAL — não altera partidas, lembretes ou dados reais. Não utiliza Firebase.';dlg.append(info);
 const score=document.createElement('h2');score.className='card';dlg.append(score);
 const status=document.createElement('p');status.setAttribute('role','status');dlg.append(status);
 const controls=[];function refresh(){score.textContent='Palmeiras '+h+' × '+a+' Adversário · '+({pre:'Não iniciado',in:'Ao vivo',interval:'Intervalo',second:'Segundo tempo',post:'Encerrado'}[state]);for(const [b,valid] of controls)b.disabled=!valid()}
 async function notify(title){refresh();if(fromSports){status.textContent='[TESTE] '+title;return}const body='Palmeiras '+h+' × '+a+' Adversário';const p=nativeAlerts();if(p){if(!await nativePermission())throw Error('Permissão negada');await p.schedule({notifications:[{id:97,smallIcon:'ic_stat_sports',title:'[TESTE] '+title,body,schedule:{at:new Date(Date.now()+15000),allowWhileIdle:true}}]});status.textContent='Aviso local agendado para 15 segundos. Você pode minimizar o app.'}else{const reg=await navigator.serviceWorker?.getRegistration();if(!reg||!('Notification' in window)||await Notification.requestPermission()!=='granted')throw Error('Notificações indisponíveis');await reg.showNotification('[TESTE] '+title,{body,tag:'sports-simulation'});status.textContent='Aviso local solicitado.'}}
 function control(label,valid,fn){const b=button(label,async()=>{if(!valid())return;await fn()});controls.push([b,valid]);dlg.append(b)}
 control('Iniciar partida',()=>state==='pre',async()=>{state='in';await notify('Começou a partida')});
 control('Gol do Palmeiras',()=>['in','second'].includes(state),async()=>{h++;await notify('GOOOOL DO VERDÃO!')});
 control('Gol do adversário',()=>['in','second'].includes(state),async()=>{a++;await notify('Gol do adversário')});
 control('Intervalo',()=>state==='in',async()=>{state='interval';await notify('Intervalo de jogo')});
 control('Segundo tempo',()=>state==='interval',async()=>{state='second';await notify('Começou o segundo tempo!')});
 control('Anular gol do Palmeiras',()=>['in','second'].includes(state)&&h>0,async()=>{h--;await notify('Placar corrigido')});
 control('Anular gol do adversário',()=>['in','second'].includes(state)&&a>0,async()=>{a--;await notify('Placar corrigido')});
 control('Encerrar partida',()=>['in','second'].includes(state),async()=>{state='post';await notify('Fim de jogo — '+(h>a?'vitória do Verdão!':h<a?'derrota do Verdão':'empate'))});
 if(fromSports)add(dlg,'Voltar ao diagnóstico',teamDiagnostic);
 add(dlg,'Reiniciar simulação',async()=>{if(!fromSports&&nativeAlerts())await nativeAlerts().cancel({notifications:[{id:97}]});h=a=0;state='pre';status.textContent='';refresh()});
 const sports=window.Capacitor?.Plugins?.HikkiSports;
 if(!fromSports&&sports?.setRemoteTest){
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

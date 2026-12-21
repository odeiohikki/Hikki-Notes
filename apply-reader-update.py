#!/usr/bin/env python3
from pathlib import Path
import re
root=Path(".")
app_path=root/"app.js"; css_path=root/"style.css"; prep_path=root/"native"/"prepare_android.py"
app=app_path.read_text(); css=css_path.read_text(); prep=prep_path.read_text()
old_resize = """  function resizeBody(){
    if(!body.isConnected)return;
    body.style.height='auto';
    body.style.height=Math.max(112,body.scrollHeight+2)+'px';
  }"""
new_resize = """  let lastBodyLength=body.value.length;
  function resizeBody(){
    if(!body.isConnected)return;
    const current=Math.max(112,body.offsetHeight||112);
    const needed=Math.max(112,body.scrollHeight+2);
    if(needed>current+1){
      body.style.height=needed+'px';
    }else if(body.value.length<lastBodyLength){
      body.style.height='auto';
      body.style.height=Math.max(112,body.scrollHeight+2)+'px';
    }
    lastBodyLength=body.value.length;
  }"""
if old_resize not in app: raise SystemExit("note editor resizeBody anchor missing")
app=app.replace(old_resize,new_resize,1)
app=app.replace("function resetDialog(){dlg.classList.remove(","function resetDialog(){if(typeof faithSelectionHandler==='function'){document.removeEventListener('selectionchange',faithSelectionHandler);faithSelectionHandler=null}dlg.classList.remove(",1)
start=app.find("async function faithChapter(book,chapter,focusVerse=null){")
end=app.find("\nfunction faithEditNote(",start)
if start<0 or end<0: raise SystemExit("faithChapter boundaries missing")
reader = r'''let faithSelectionHandler=null;
async function faithChapter(book,chapter,focusVerse=null){
  let data;try{data=await loadFaithBible()}catch(error){return hikkiAlert(error.message)}
  const source=data.books[faithSourceBookId(book.id)],verses=source?.chapters?.[String(chapter)];
  if(!verses)return hikkiAlert('Este capítulo não está disponível no arquivo BPM incorporado.');
  let history=[];try{history=JSON.parse(localStorage.getItem(faithHistoryKey)||'[]')}catch{}
  history=[{book:book.id,chapter,at:Date.now()},...history.filter(x=>x.book!==book.id||x.chapter!==chapter)].slice(0,30);
  localStorage.setItem(faithHistoryKey,JSON.stringify(history));
  resetDialog();dlg.classList.add('settings-screen','faith-screen','faith-reader');
  dlg.style.setProperty('--faith-font-size',(localStorage.getItem(faithFontKey)||'18')+'px');
  dlg.dataset.faithTheme=localStorage.getItem(faithThemeKey)||'system';
  const header=document.createElement('div');header.className='faith-top';
  header.append(button('‹ '+book.name,()=>faithBook(book),'faith-back'));
  const heading=document.createElement('h2');heading.textContent=book.name+' '+chapter;header.append(heading);
  const settingsButton=button('Aa',faithSettings,'faith-icon');settingsButton.setAttribute('aria-label','Ajustes de leitura');header.append(settingsButton);dlg.append(header);
  const meta=document.createElement('div');meta.className='faith-reader-meta';
  const metaLabel=document.createElement('small');metaLabel.textContent='Bíblia Portuguesa Mundial · '+verses.length+' versículos';meta.append(metaLabel);
  const chapterRef=faithReference(book,chapter),chapterFav=rows.find(r=>r.type==='faithBookmark'&&!r.deleted&&r.ref===chapterRef);
  add(meta,chapterFav?'★ Salvo':'☆ Salvar capítulo',async()=>{if(chapterFav)await save({...chapterFav,deleted:true});else await save({id:uid(),type:'faithBookmark',ref:chapterRef,book:book.id,chapter,created:Date.now()});faithChapter(book,chapter,focusVerse)},'faith-reader-bookmark');dlg.append(meta);
  const notice=document.createElement('p');notice.className='faith-translation-note';notice.textContent='BPM · tradução em desenvolvimento e ainda em revisão.';dlg.append(notice);
  const page=document.createElement('section');page.className='faith-reader-page';page.setAttribute('aria-label',book.name+' capítulo '+chapter);
  const toolbar=document.createElement('div');toolbar.className='faith-selection-toolbar';toolbar.hidden=true;toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Ações para o trecho selecionado');
  const status=document.createElement('span');status.className='faith-selection-status';status.textContent='Trecho selecionado';toolbar.append(status);
  let selectedContext=null;
  const currentSelection=()=>{
    const sel=window.getSelection();if(!sel||sel.isCollapsed||!sel.rangeCount)return null;
    const range=sel.getRangeAt(0),sn=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement,en=range.endContainer.nodeType===1?range.endContainer:range.endContainer.parentElement;
    const sv=sn?.closest?.('[data-faith-verse]'),ev=en?.closest?.('[data-faith-verse]');
    if(!sv||sv!==ev)return null;
    const st=sn.closest?.('.faith-verse-text'),et=en.closest?.('.faith-verse-text');if(!st||st!==et)return null;
    const text=sel.toString().trim();return text?{verseNumber:sv.dataset.faithVerse,text}:null;
  };
  const tool=(label,fn)=>{const b=button(label,fn,'faith-reader-tool');b.addEventListener('mousedown',e=>e.preventDefault());toolbar.append(b)};
  tool('Grifar',async()=>{const c=selectedContext||currentSelection();if(!c)return;const ref=faithReference(book,chapter,c.verseNumber),old=rows.find(r=>r.type==='faithMark'&&!r.deleted&&r.ref===ref&&r.kind==='highlight'&&r.selectedText===c.text);if(!old)await save({id:uid(),type:'faithMark',ref,book:book.id,chapter,verse:c.verseNumber,kind:'highlight',color:'gold',selectedText:c.text,created:Date.now()});faithChapter(book,chapter,c.verseNumber)});
  tool('Copiar',async()=>{const c=selectedContext||currentSelection();if(!c)return;try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(c.text);else{const t=document.createElement('textarea');t.value=c.text;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.select();if(!document.execCommand('copy'))throw Error('Cópia não disponível.');t.remove()}status.textContent='Trecho copiado'}catch(e){hikkiAlert('Não foi possível copiar: '+e.message)}});
  tool('Anotar',()=>{const c=selectedContext||currentSelection();if(c)faithEditNote(book,chapter,c.verseNumber,c.text)});
  tool('Favoritar',async()=>{const c=selectedContext||currentSelection();if(!c)return;const ref=faithReference(book,chapter,c.verseNumber),old=rows.find(r=>r.type==='faithMark'&&!r.deleted&&r.ref===ref&&r.kind==='favorite');if(old)await save({...old,deleted:true});else await save({id:uid(),type:'faithMark',ref,book:book.id,chapter,verse:c.verseNumber,kind:'favorite',created:Date.now()});faithChapter(book,chapter,c.verseNumber)});
  page.append(toolbar);
  const ph=document.createElement('h3');ph.className='faith-page-heading';ph.textContent=book.name+' · '+chapter;page.append(ph);
  const body=document.createElement('div');body.className='faith-reader-content';
  const flow=document.createElement('p');flow.className='faith-verses';flow.setAttribute('aria-label','Texto bíblico');
  const saved=rows.filter(r=>r.type==='faithMark'&&!r.deleted&&r.kind==='highlight'&&r.book===book.id&&Number(r.chapter)===Number(chapter)&&r.selectedText);
  const appendText=(target,content,marks)=>{
    const spans=[];for(const mark of marks){const phrase=String(mark.selectedText||'');if(!phrase)continue;let from=0,i;while((i=content.indexOf(phrase,from))!==-1){spans.push({start:i,end:i+phrase.length,color:mark.color||'gold'});from=i+phrase.length}}
    spans.sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start));let cursor=0;
    for(const span of spans){if(span.start<cursor)continue;target.append(document.createTextNode(content.slice(cursor,span.start)));const mark=document.createElement('mark');mark.className='faith-inline-highlight faith-highlight-'+span.color;mark.textContent=content.slice(span.start,span.end);target.append(mark);cursor=span.end}
    target.append(document.createTextNode(content.slice(cursor)));
  };
  for(const verse of verses){const ref=faithReference(book,chapter,verse.n),v=document.createElement('span');v.className='faith-verse';v.dataset.faithVerse=verse.n;const n=document.createElement('sup');n.className='faith-verse-number';n.textContent=verse.n;const t=document.createElement('span');t.className='faith-verse-text';appendText(t,verse.t,saved.filter(m=>m.ref===ref));v.append(n,document.createTextNode(' '),t);flow.append(v,document.createTextNode(' '))}
  body.append(flow);page.append(body);dlg.append(page);
  const nav=document.createElement('div');nav.className='faith-chapter-nav';if(chapter>1)add(nav,'← Capítulo anterior',()=>faithChapter(book,chapter-1),'faith-action');if(chapter<book.chapters)add(nav,'Próximo capítulo →',()=>faithChapter(book,chapter+1),'faith-action');add(nav,'Voltar aos livros',faithOpen,'faith-action');dlg.append(nav);
  faithSelectionHandler=()=>{selectedContext=currentSelection();toolbar.hidden=!selectedContext;if(selectedContext)status.textContent='Selecione uma ação'};document.addEventListener('selectionchange',faithSelectionHandler);
  let swipe=null;body.addEventListener('touchstart',e=>{if(e.touches.length===1)swipe={x:e.touches[0].clientX,y:e.touches[0].clientY}},{passive:true});
  body.addEventListener('touchend',e=>{if(!swipe||e.changedTouches.length!==1)return;const dx=e.changedTouches[0].clientX-swipe.x,dy=e.changedTouches[0].clientY-swipe.y;swipe=null;if(Math.abs(dx)<85||Math.abs(dy)>65||window.getSelection()?.toString())return;if(dx<0&&chapter<book.chapters)faithChapter(book,chapter+1);else if(dx>0&&chapter>1)faithChapter(book,chapter-1)},{passive:true});
  if(focusVerse)requestAnimationFrame(()=>dlg.querySelector('[data-faith-verse="'+CSS.escape(String(focusVerse))+'"]')?.scrollIntoView({block:'center',behavior:'smooth'}));
  if(!dlg.open)dlg.showModal();
}'''
app=app[:start]+reader+app[end:]
app=app.replace("function faithEditNote(book,chapter,verse){","function faithEditNote(book,chapter,verse,selectedText=''){",1)
app=app.replace("field.value=prior?.body||'';dlg.append(field);","field.value=prior?.body||(selectedText?'Trecho selecionado: “'+selectedText+'”\\n\\n':'');dlg.append(field);",1)
app,n=re.subn(r"APP_VERSION='2\.0\.0-rc\.7';","APP_VERSION='2.0.0-rc.9';",app,count=1)
if n!=1: raise SystemExit("APP_VERSION RC7 marker missing")
# Corrige o atalho da tela inicial: button() recebe callback, não o nome da função.
old_faith_card = "const faithCard=button('','faithOpen','faith-home-card');"
new_faith_card = "const faithCard=button('',()=>faithOpen(),'faith-home-card');"
if old_faith_card not in app: raise SystemExit("home Minha Fé button anchor missing")
app=app.replace(old_faith_card,new_faith_card,1)
# O botão de retorno sempre retorna explicitamente à aba Início.
old_back = "button('‹ Início',()=>{dlg.close();if(tab===5)go(0);else render()},'faith-back')"
new_back = "button('‹ Início',()=>{dlg.close();go(0)},'faith-back')"
if old_back not in app:
    old_back = "button('‹ Início',()=>{dlg.close();render()},'faith-back')"
    if old_back not in app: raise SystemExit("Minha Fé back button anchor missing")
    app=app.replace(old_back,new_back,1)
else:
    app=app.replace(old_back,new_back,1)
# A área de seleção de atalhos fica aberta por padrão.
old_quick = "quick.open=showQuick;"
if old_quick not in app: raise SystemExit("home quick details anchor missing")
app=app.replace(old_quick,"quick.open=true;",1)
app_path.write_text(app)
css+=r'''
/* Minha Fé RC8 — leitura em página, fluxo contínuo e seleção nativa. */
dialog.faith-reader{padding:20px 14px 34px}
dialog.faith-reader .faith-reader-meta{margin:2px 2px 4px}
dialog.faith-reader .faith-reader-bookmark{min-height:34px;padding:5px 10px;border:1px solid var(--border);border-radius:9px;background:var(--control);color:var(--accent);font-size:.78rem}
dialog.faith-reader .faith-translation-note{margin:5px 2px 12px;color:var(--muted);font-size:.76rem;line-height:1.4}
dialog.faith-reader .faith-reader-page{position:relative;max-width:760px;margin:0 auto;padding:clamp(16px,4vw,28px);border:1px solid #414a56;border-radius:8px;background:linear-gradient(155deg,#20252d,#1d222a);box-shadow:0 8px 26px #0002}
dialog.faith-reader .faith-page-heading{margin:0 0 22px;padding-bottom:12px;border-bottom:1px solid #414a56;color:var(--accent);font-size:.9rem;font-weight:600;letter-spacing:.04em;text-align:center}
dialog.faith-reader .faith-reader-content{font-size:var(--faith-font-size,18px);line-height:2.05;overflow-wrap:anywhere}
dialog.faith-reader .faith-verses{display:block;margin:0;color:var(--text);font-size:1em;line-height:2.05;text-align:left;user-select:text;-webkit-user-select:text}
dialog.faith-reader .faith-verse{display:inline;padding:0;margin:0;border:0;border-radius:0;background:transparent;color:inherit;line-height:inherit}
dialog.faith-reader .faith-verse-number{display:inline;margin:0 .2em 0 0;color:var(--accent);font-size:.64em;font-weight:700;vertical-align:super;line-height:0}
dialog.faith-reader .faith-verse-text{display:inline;font-size:1em;line-height:inherit;white-space:normal;user-select:text;-webkit-user-select:text}
dialog.faith-reader .faith-inline-highlight{padding:0 .06em;border-radius:3px;background:#8f7a3d66;color:inherit;box-decoration-break:clone;-webkit-box-decoration-break:clone}
dialog.faith-reader .faith-highlight-gold{background:#b89a4b66}
dialog.faith-reader .faith-highlight-blue{background:#547fa866}
dialog.faith-reader .faith-highlight-green{background:#648b6866}
dialog.faith-reader .faith-highlight-rose{background:#a76c7966}
dialog.faith-reader .faith-selection-toolbar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:6px;overflow-x:auto;margin:-10px -10px 16px;padding:8px 10px;border:1px solid #5a5748;border-radius:12px;background:#303640f5;box-shadow:0 5px 18px #0005;scrollbar-width:none}
dialog.faith-reader .faith-selection-toolbar[hidden]{display:none}
dialog.faith-reader .faith-selection-status{flex:none;color:#e5d8ad;font-size:.72rem}
dialog.faith-reader .faith-reader-tool{flex:none;min-height:34px;padding:6px 10px;border:1px solid #5a6270;border-radius:9px;background:#252b34;color:#f1f0eb;font-size:.78rem}
dialog.faith-reader .faith-reader-tool:first-of-type{background:#d9c78a;color:#26251f;border-color:#d9c78a}
dialog.faith-reader .faith-chapter-nav{max-width:760px;margin:16px auto 0}
dialog.faith-reader .faith-chapter-nav .faith-action{min-height:44px}
dialog.faith-reader[data-faith-theme="sepia"] .faith-reader-page{background:#f8f0e2;border-color:#ddcdb2;color:#352b20}
dialog.faith-reader[data-faith-theme="sepia"] .faith-page-heading,
dialog.faith-reader[data-faith-theme="sepia"] .faith-verse-number{color:#806b42}
dialog.faith-reader[data-faith-theme="sepia"] .faith-verses{color:#352b20}
dialog.faith-reader[data-faith-theme="sepia"] .faith-selection-toolbar{background:#e6d8bf;border-color:#c9b894}
dialog.faith-reader[data-faith-theme="sepia"] .faith-selection-status{color:#51432e}
dialog.faith-reader[data-faith-theme="sepia"] .faith-reader-tool{background:#f8f0e2;color:#352b20;border-color:#c9b894}
@media(max-width:420px){dialog.faith-reader{padding:16px 10px 28px}dialog.faith-reader .faith-reader-page{padding:17px 15px;border-radius:6px}dialog.faith-reader .faith-reader-content{line-height:2}}
'''
css_path.write_text(css)
prep,n1=re.subn(r"versionCode 69","versionCode 71",prep,count=1)
prep,n2=re.subn(r'versionName "2\.0\.0-rc\.7"','versionName "2.0.0-rc.9"',prep,count=1)
if n1!=1 or n2!=1: raise SystemExit("Android version markers missing")
prep_path.write_text(prep)
sw_path=root/"sw.js"; sw=sw_path.read_text(); sw,n=re.subn(r"hikki-1\.0\.78","hikki-1.0.80",sw,count=1)
if n!=1: raise SystemExit("PWA cache version missing")
sw_path.write_text(sw)
report = """# Hikki Notes 2.0.0-rc.9 — leitor bíblico e estabilidade do editor

- Leitor reorganizado como página de leitura contínua, sem cartões por versículo.
- Seleção nativa do Android/WebView, com barra contextual para grifar, copiar, anotar e favoritar.
- Grifos persistidos em 'faithMark' e restaurados ao reabrir o capítulo.
- Navegação entre capítulos por botões e gesto horizontal.
- Mantidos BPM offline, cânones 66/73, notas, favoritos, lembretes, dados existentes e identidade aprovada.
- Correção do salto de rolagem do editor de anotações no Android: crescimento progressivo do textarea e desativação do scroll anchoring na área do editor.\n- APP_VERSION 2.0.0-rc.9; Android versionCode 71; cache PWA hikki-1.0.80.
- Branch de homologação; sem alteração da versão principal ou publicação de release.
"""
css+=r'''
/* Correção Android RC9 — impedir scroll anchoring ao expandir o editor de anotações. */
dialog.notes-editor,dialog.notes-editor .notes-editor-page,dialog.notes-editor .notes-editor-content,dialog.notes-editor .notes-writing{overflow-anchor:none}
dialog.notes-editor .notes-writing{overflow-x:hidden;overflow-y:hidden;resize:none;scroll-margin-block:12px}
dialog.notes-editor .notes-editor-page{scroll-padding-block:12px}
'''
(root/"docs"/"RELATORIO-MINHA-FE-RC8.md").write_text(report)
test_path=root/"tests"/"faith.test.mjs"; test=test_path.read_text()
anchor="assert.ok(!source.includes('Texto bíblico em preparação'),'Placeholder de Bíblia não deve permanecer');"
extra = """
assert.ok(source.includes("className='faith-reader-page'"),'Leitor em página contínua');
assert.ok(source.includes("className='faith-selection-toolbar'"),'Barra contextual');
assert.ok(source.includes("kind:'highlight',color:'gold',selectedText:c.text"),'Grifos persistidos');
assert.ok(source.includes('faith-inline-highlight'),'Grifos restaurados');
assert.ok(source.includes("document.addEventListener('selectionchange',faithSelectionHandler)"),'Seleção nativa');
assert.ok(source.includes('faithEditNote(book,chapter,c.verseNumber,c.text)'),'Anotação com trecho selecionado');
assert.ok(source.includes('let lastBodyLength=body.value.length'),'Editor acompanha tamanho anterior do texto');
assert.ok(source.includes('if(needed>current+1)'),'Editor cresce sem reiniciar altura a cada tecla');
"""
if anchor not in test: raise SystemExit("faith test anchor missing")
test_path.write_text(test.replace(anchor,anchor+extra,1))
test += """
assert.ok(source.includes("const faithCard=button('',()=>faithOpen(),'faith-home-card')"),'Atalho Minha Fé usa callback válido');
assert.ok(source.includes("quick.open=true;"),'Atalhos de acesso rápido visíveis por padrão');
assert.ok(source.includes("button('‹ Início',()=>{dlg.close();go(0)},'faith-back')"),'Botão Início retorna à tela inicial');
"""
test_path.write_text(test)


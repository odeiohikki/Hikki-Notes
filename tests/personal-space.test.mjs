import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';

const assetTypes={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png'};
const {chromium}=await import(process.env.HIKKI_PLAYWRIGHT_MODULE||'playwright-core');

async function openApp(run, options={}){
  const server=createServer(async(req,res)=>{
    if(req.url==='/fixture'){res.end('<!doctype html><title>Fixture</title>');return}
    const name=req.url==='/'?'index.html':req.url.slice(1);
    if(!/^[a-z0-9.-]+$/.test(name)){res.writeHead(404).end();return}
    try{
      const data=await readFile(new URL('../'+name,import.meta.url));
      res.writeHead(200,{'Content-Type':assetTypes[name.split('.').at(-1)]||'application/octet-stream'}).end(data);
    }catch{res.writeHead(404).end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.HIKKI_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
    const page=await browser.newPage({viewport:{width:360,height:760}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
    await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
    await page.evaluate(async({seed,preferences})=>{
      for(const [key,value] of Object.entries(preferences))localStorage.setItem(key,value);
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('hikki-notes',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('items',{keyPath:'id'});
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
      });
      const tx=db.transaction('items','readwrite');
      const store=tx.objectStore('items');
      for(const record of seed)store.put(record.image?{...record,attachments:[{name:'foto.png',blob:new Blob(['fixture'],{type:'image/png'})}]}:record);
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=reject});
      db.close();
    },{seed:options.seed||[],preferences:options.preferences||{}});
    await page.goto(new URL('/',page.url()).href);
    await page.locator('#nav button').first().waitFor();
    await run(page);
    assert.deepEqual(errors,[]);
  }finally{
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}

test('R63 reopens existing diary, retains legacy duplicates, first image and tags, and hides protected previews',async()=>{
  const today=new Date().toISOString().slice(0,10);
  await openApp(async page=>{
    assert.equal(await page.locator('#main').getByText('Privada no início').count(),0);
    assert.equal(await page.locator('#main').getByText('Compromisso vencido').count(),0);
    await page.getByRole('button',{name:'⌕ Pesquisar no seu espaço...'}).click();
    await page.getByPlaceholder('Pesquisar todos os registros').fill('Privada no início');
    await page.getByText('Nenhum registro encontrado.').waitFor();
    await page.locator('#dialog').getByRole('button',{name:'Fechar',exact:true}).click();
    await page.getByRole('button',{name:'✎ Complementar'}).click();
    assert.equal(await page.locator('textarea[name=body]').inputValue(),'Texto original');
    await page.locator('textarea[name=body]').fill('Texto original e complemento');
    await page.locator('input[name=diaryMoodTag][value=Ótimo]').check();
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const records=await page.evaluate(()=>rows.filter(r=>r.type==='diary'));
    assert.equal(records.length,2);
    assert.equal(records.find(r=>r.id==='legacy-a').body,'Texto original e complemento');
    assert.equal(records.find(r=>r.id==='legacy-a').attachments[0].name,'foto.png');
    assert.deepEqual(records.find(r=>r.id==='legacy-a').moodTags,['Ótimo']);
    assert.equal(records.find(r=>r.id==='legacy-b').body,'Outro registro legado');
    await page.locator('#nav').getByRole('button',{name:'Notas'}).click();
    await page.getByRole('heading',{name:'Área protegida'}).waitFor();
    await page.locator('#nav').getByRole('button',{name:'Diário'}).click();
    await page.locator('.memory-day.has-photo').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  },{
    preferences:{pin:'fixture-hash',pinAreas:'["1"]',hikkiTheme:'forest'},
    seed:[
      {id:'legacy-a',type:'diary',date:today,created:1,title:'Primeiro',body:'Texto original',mood:'Bem',image:true},
      {id:'legacy-b',type:'diary',date:today,created:2,title:'Segundo',body:'Outro registro legado'},
      {id:'secret',type:'note',title:'Privada no início'},
      {id:'expired',type:'reminder',title:'Compromisso vencido',date:'2020-01-01',time:'12:00'}
    ]
  });
});

test('ICS identity, backup with attachment, developer gesture and both themes',async()=>{
  await openApp(async page=>{
    const calendar=(entries)=>['BEGIN:VCALENDAR',...entries.flatMap(([uid,context,summary])=>[
      'BEGIN:VEVENT','UID:'+uid,'CATEGORIES:'+context,'DTSTART;TZID=America/Sao_Paulo:20990103T120000','SUMMARY:'+summary,'END:VEVENT'
    ]),'END:VCALENDAR'].join('\r\n');
    const raw=calendar([['a','Matemática','Prova'],['b','História','Prova'],['a','Ciências','Prova']]);
    await page.evaluate(raw=>importAva(raw),raw);
    await page.evaluate(raw=>importAva(raw),raw);
    const events=await page.evaluate(()=>rows.filter(r=>r.source==='ava'));
    assert.equal(events.length,3);
    assert.deepEqual(new Set(events.map(r=>r.avaContext)),new Set(['Matemática','História','Ciências']));
    assert.equal(await page.evaluate(()=>avaDate('20260230')),null);
    const packed=await page.evaluate(async()=>{
      const r=rows.find(row=>row.id==='attachment');
      const bytes=new Uint8Array(await r.attachments[0].blob.arrayBuffer());
      return [...packBackup(JSON.stringify({format:'hikki-notes',version:1,items:[{...r,body:'Restaurado',attachments:[
        {name:r.attachments[0].name,type:r.attachments[0].blob.type,data:btoa(String.fromCharCode(...bytes))}
      ]}]}))];
    });
    await page.evaluate(packed=>{restore(new File([new Uint8Array(packed)],'r63.zip')).catch(error=>window.restoreFailure=error.message)},packed);
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.getByText(/Backup restaurado com sucesso/).waitFor();
    assert.equal(await page.evaluate(()=>get('attachment').attachments[0].blob.text()),'fixture');
    assert.equal(await page.evaluate(()=>get('attachment').body),'Restaurado');
    await page.getByRole('button',{name:'Entendido'}).click();
    await page.getByRole('button',{name:'Ajustes'}).click();
    assert.equal(await page.getByText('Testes de notificações',{exact:true}).count(),0);
    const about=page.getByText('Sobre o Hikki Notes',{exact:true});
    for(let i=0;i<3;i++)await about.click();
    await page.getByRole('heading',{name:'Modo desenvolvedor'}).waitFor();
    await page.getByRole('button',{name:'Voltar aos ajustes'}).click();
    await page.getByText('Desativar modo desenvolvedor',{exact:true}).click();
    assert.equal(await page.evaluate(()=>localStorage.getItem('hikkiDev')),null);
    await page.getByRole('button',{name:/^Aparência/}).click();
    await page.getByText('Midnight Edition',{exact:true}).click();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'midnight');
    await page.getByText('Forest Edition',{exact:true}).click();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'forest');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  },{seed:[{id:'attachment',type:'note',title:'Preservada',image:true}]});
});

test('Android alarm reconciliation preserves an unchanged alarm and removes revoked alarms',async()=>{
  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  await openApp(async page=>{
    const result=await page.evaluate(async()=>{
      let pending=[];
      let permission='granted',exact='denied';
      const actions=[];
      window.Capacitor={isNativePlatform:()=>true,Plugins:{LocalNotifications:{
        checkPermissions:async()=>({display:permission}),
        checkExactNotificationSetting:async()=>({exact_alarm:exact}),
        getPending:async()=>({notifications:pending}),
        cancel:async({notifications})=>{
          actions.push(['cancel',...notifications.map(n=>n.id)]);
          pending=pending.filter(n=>!notifications.some(x=>x.id===n.id));
        },
        schedule:async({notifications})=>{
          actions.push(['schedule',...notifications]);
          pending.push(...notifications);
        }
      }}};
      await syncNativeAlerts();
      await syncNativeAlerts();
      const unchanged=actions.length;
      exact='granted';
      await syncNativeAlerts();
      permission='denied';
      await syncNativeAlerts();
      return {actions,unchanged,pending};
    });
    assert.equal(result.unchanged,1);
    assert.deepEqual(result.actions.map(a=>a[0]),['schedule','cancel','schedule','cancel']);
    assert.equal(result.actions[0][1].smallIcon,'ic_stat_study');
    assert.equal(result.actions[0][1].title,'Hikki Notes');
    assert.equal(result.actions[2][1].extra.exact,'granted');
    assert.deepEqual(result.pending,[]);
  },{
    preferences:{pin:'fixture-hash',pinAreas:'["4"]',reminderAlerts:'1'},
    seed:[
      {id:'topic',type:'topic',title:'Matéria protegida'},
      {id:'alarm',type:'reminder',title:'Título privado pelo vínculo',date:tomorrow,time:'12:00',link:'topic',notificationPrivacy:'public'}
    ]
  });
});

test('offline shell and sports cache show stale data and recover from blocked ESPN',async()=>{
  await openApp(async page=>{
    await page.evaluate(async()=>{
      await navigator.serviceWorker.ready;
      localStorage.setItem('hikkiTeamCache',JSON.stringify({
        at:Date.now()-3600000,
        games:[{id:'espn-7',status:'LIVE',date:new Date().toISOString(),home:'Palmeiras',away:'Visitante',
          league:'Teste',goals:{home:1,away:0}}]
      }));
      localStorage.setItem('hikkiEspnTeamId','1');
    });
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Lembretes'}).click();
    await page.getByRole('button',{name:/Meu Time · Palmeiras/}).click();
    await page.getByText('Dados ao vivo desatualizados').waitFor();
    await page.getByText(/Último placar conhecido/).waitFor();
    await page.getByRole('button',{name:'Sincronizar',exact:true}).click();
    await page.getByText(/Não foi possível consultar os próximos jogos/).waitFor();
    await page.getByRole('button',{name:'Entendido'}).click();
    await page.getByText('Dados ao vivo desatualizados').waitFor();
  });
});

test('monthly reminders complete once and maintain their anchor after a short month',async()=>{
  await openApp(async page=>{
    const output=await page.evaluate(async()=>{
      const reminder=get('monthly');
      await Promise.all([complete(reminder),complete(reminder)]);
      const first=get(reminder.nextOccurrence||get('monthly').nextOccurrence);
      await complete(first);
      const next=get(get(first.id).nextOccurrence);
      return {first:first.date,next:next.date,anchor:next.monthlyDay,count:rows.length};
    });
    assert.deepEqual(output,{first:'2099-02-28',next:'2099-03-31',anchor:31,count:3});
  },{seed:[{id:'monthly',type:'reminder',title:'Mensal',date:'2099-01-31',time:'08:00',repeat:'monthly'}]});
});

test('notification opens the matching game after unlocking protected Reminders',async()=>{
  await openApp(async page=>{
    await page.evaluate(async()=>{
      localStorage.setItem('pin',await hash('1234'));
      localStorage.setItem('pinAreas','["3"]');
      localStorage.setItem('pinMinutes','0');
      localStorage.setItem('hikkiTeamCache',JSON.stringify({
        at:Date.now(),games:[{id:'espn-7',status:'FT',date:new Date().toISOString(),home:'Palmeiras',away:'Visitante',
          league:'Teste',goals:{home:1,away:0}}]
      }));
      pendingMatch='7';
      await openNotificationMatch();
    });
    await page.locator('#main').getByRole('button',{name:'Desbloquear'}).click();
    await page.getByPlaceholder('Digite seu PIN').fill('1234');
    await page.locator('dialog[open]').getByRole('button',{name:'Desbloquear'}).click();
    await page.locator('[data-match="espn-7"] details[open]').waitFor();
    assert.equal(await page.evaluate(()=>pendingMatch),null);
  });
});

test('reload preserves existing protection and preferences and exports the original attachment',async()=>{
  const keys={hikkiTheme:'midnight',pinAreas:'["1"]',pinMinutes:'10',hikkiTeamAuto:'1',hikkiTeamLead:'15',reminderAlerts:'1'};
  await openApp(async page=>{
    const originalPin=await page.evaluate(async()=>{
      const value=await hash('1234');
      localStorage.setItem('pin',value);
      return value;
    });
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Notas',exact:true}).click();
    await page.getByRole('heading',{name:'Área protegida'}).waitFor();
    assert.deepEqual(await page.evaluate(keys=>Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),Object.keys(keys)),keys);
    assert.equal(await page.evaluate(()=>localStorage.getItem('pin')),originalPin);
    await page.evaluate(()=>{backup()});
    const popup=page.locator('dialog[open]');
    await popup.getByPlaceholder('Digite seu PIN').fill('1234');
    const downloaded=page.waitForEvent('download');
    await popup.getByRole('button',{name:'Desbloquear'}).click();
    const file=await downloaded;
    assert.match(file.suggestedFilename(),/^hikki-backup-.*\.zip$/);
    const bytes=[...await readFile(await file.path())];
    const result=await page.evaluate(async raw=>JSON.parse(await unpackBackup(new Blob([Uint8Array.from(raw)]))),bytes);
    assert.equal(result.version,1);
    assert.deepEqual(result.items[0].attachments,[{name:'foto.png',type:'image/png',data:'Zml4dHVyZQ=='}]);
  },{preferences:keys,seed:[{id:'attachment',type:'note',title:'Anotação preservada',image:true}]});
});

test('reference layout offers six persistent themes and a configurable home',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Ajustes'}).click();
    await page.getByRole('button',{name:/^Tela inicial/}).click();
    await page.getByRole('button',{name:'Subir Diário de hoje'}).click();
    await page.getByLabel('Acesso rápido',{exact:true}).uncheck();
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:/^Aparência/}).click();
    for(const theme of ['Forest','Midnight','Ocean','Ember','Sakura','Monochrome']){
      await page.getByRole('button',{name:new RegExp(theme+' Edition')}).click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme.toLowerCase());
    }
    await page.reload();
    await page.locator('#nav button').first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'monochrome');
    assert.equal(await page.locator('.quick-grid').count(),0);
    assert.equal(await page.locator('.home-section').first().getAttribute('class'),'home-section home-section-diary');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  });
});

test('Notes editor saves list tasks, reusable colors and text',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Notas',exact:true}).click();
    await page.getByRole('button',{name:'+ Nova nota',exact:true}).click();
    await page.locator('.notes-create-panel').getByRole('button',{name:'Lista',exact:true}).click();
    await page.getByRole('textbox',{name:'Título da anotação'}).fill('Planejamento');
    await page.getByRole('button',{name:'+ Adicionar item'}).click();
    await page.getByRole('textbox',{name:'Item 1',exact:true}).fill('Preparar materiais');
    await page.getByRole('button',{name:'+ Adicionar item'}).click();
    await page.getByRole('textbox',{name:'Item 2',exact:true}).fill('Revisar');
    await page.locator('.notes-task-row').nth(1).getByRole('checkbox').check();
    await page.getByRole('button',{name:'+ Etiquetas'}).click();
    await page.getByRole('textbox',{name:'Nova etiqueta',exact:true}).fill('Projetos');
    await page.getByLabel('Cor da nova etiqueta').fill('#749fff');
    await page.getByRole('button',{name:'Criar',exact:true}).click();
    await page.waitForFunction(()=>labelRecord('Projetos')?.color==='#749fff');
    await page.locator('.notes-subdialog').getByRole('button',{name:'Fechar',exact:true}).click();
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const snapshot=await page.evaluate(()=>({note:rows.find(row=>row.title==='Planejamento'),label:labelRecord('Projetos')}));
    assert.deepEqual(snapshot.note.tags,['Projetos']);
    assert.equal(snapshot.note.tasks,'[ ] Preparar materiais\n[x] Revisar');
    assert.equal(snapshot.note.noteKind,'list');
    assert.equal(snapshot.label.color,'#749fff');
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Notas',exact:true}).click();
    await page.locator('.notes-label-filters').getByRole('button',{name:'Projetos',exact:true}).click();
    assert.equal(await page.locator('.notes-entry-open strong').textContent(),'Planejamento');
    assert.equal(await page.locator('.notes-entry .notes-tag').evaluate(element=>element.style.getPropertyValue('--label-color')),'#749fff');
  });
});

test('reference calendars and study progress use stored records',async()=>{
  const now=new Date().toISOString().slice(0,10);
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.getByRole('button',{name:'Linha do tempo'}).click();
    await page.getByText('Minha memória',{exact:true}).waitFor();
    await page.locator('#nav').getByRole('button',{name:'Lembretes',exact:true}).click();
    await page.getByRole('button',{name:'Calendário',exact:true}).click();
    await page.getByText('Compromisso fictício',{exact:true}).waitFor();
    await page.locator('#nav').getByRole('button',{name:'Estudos',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Curso',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Unidade',exact:true}).click();
    await page.getByRole('button',{name:'Material',exact:true}).click();
    await page.getByLabel('Situação').selectOption('review');
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    await page.locator('#main').getByText(/Precisa de revisão/).waitFor();
    assert.equal(await page.evaluate(()=>get('topic').done),false);
    await page.getByRole('button',{name:'Estudar agora'}).click();
    await page.getByRole('button',{name:'Pausar'}).click();
    await page.getByRole('button',{name:'Retomar'}).click();
    await page.getByRole('button',{name:'Finalizar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>rows.filter(item=>item.type==='session').length),1);
  },{seed:[
    {id:'memory',type:'diary',title:'Minha memória',date:now},
    {id:'alarm',type:'reminder',title:'Compromisso fictício',date:now},
    {id:'course',type:'subject',title:'Curso'},
    {id:'unit',type:'unit',parent:'course',title:'Unidade'},
    {id:'topic',type:'topic',parent:'unit',title:'Material',done:true}
  ]});
});

test('Notes type changes retain the same ID, rich text, attachments and old checklist',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Notas',exact:true}).click();
    await page.getByRole('button',{name:'Opções da anotação Antiga'}).click();
    await page.getByRole('button',{name:'Alterar tipo de nota',exact:true}).click();
    await page.locator('select[name=kind]').selectOption('table');
    await page.locator('dialog[open]').getByRole('button',{name:'Salvar',exact:true}).click();
    await page.locator('.notes-entry-open').getByText('Antiga').click();
    await page.getByRole('button',{name:'+ Linha',exact:true}).click();
    await page.getByRole('textbox',{name:'Linha 1, coluna 1',exact:true}).fill('Célula');
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const data=await page.evaluate(async()=>{
      const note=get('old');
      return {body:note.body,tasks:note.tasks,kind:note.noteKind,table:note.noteTable.rows,blob:await note.attachments[0].blob.text()};
    });
    assert.deepEqual(data,{body:'**Preservado**',tasks:'[x] concluída\n\nA fazer',kind:'table',table:[['Célula','']],blob:'fixture'});
  },{seed:[{id:'old',type:'note',title:'Antiga',body:'**Preservado**',tasks:'[x] concluída\n\nA fazer',image:true}]});
});

test('Notes protected destination waits for PIN on a linked reminder action',async()=>{
  await openApp(async page=>{
    await page.evaluate(async()=>{
      localStorage.setItem('pin',await hash('1234'));
      localStorage.setItem('pinAreas','["1"]');
      localStorage.setItem('pinMinutes','0');
      queueLinkedNote('reminder-linked');
    });
    await page.getByRole('heading',{name:'Área protegida'}).waitFor();
    assert.equal(await page.locator('#dialog[open]').count(),0);
    await page.locator('#main').getByRole('button',{name:'Desbloquear'}).click();
    await page.getByPlaceholder('Digite seu PIN').fill('1234');
    await page.locator('dialog[open]').getByRole('button',{name:'Desbloquear'}).click();
    assert.equal(await page.getByRole('textbox',{name:'Título da anotação'}).inputValue(),'Nota protegida');
    await page.getByRole('button',{name:'Opções do lembrete'}).click();
    await page.getByRole('button',{name:'Cancelar lembrete'}).click();
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.waitForFunction(()=>get('reminder-linked').deleted===true);
    await page.locator('.notes-linked').getByText('Lembrete agendado',{exact:true}).waitFor({state:'hidden'});
  },{seed:[
    {id:'protected',type:'note',title:'Nota protegida',body:'Conteúdo protegido'},
    {id:'reminder-linked',type:'reminder',title:'Lembrar',date:'2099-01-02',time:'15:00',link:'protected',notificationPrivacy:'private'}
  ]});
});

test('Backup restores a color registry and image captions without changing the note ID',async()=>{
  await openApp(async page=>{
    await page.evaluate(()=>{
      const payload={format:'hikki-notes',version:1,noteLabels:[{title:'Arquivo',color:'#88aaff'}],items:[
        {id:'board-id',type:'note',title:'Mural antigo',noteKind:'board',tags:['Arquivo'],attachments:[
          {name:'imagem.png',type:'image/png',data:'Zml4dHVyZQ==',caption:'Imagem preservada',paragraph:2}
        ]}
      ]};
      restore(new File([packBackup(JSON.stringify(payload))],'notas.zip')).catch(error=>{window.failure=error.message});
    });
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.getByText(/Backup restaurado com sucesso/).waitFor();
    const data=await page.evaluate(async()=>{
      const note=get('board-id');
      const attachment=note.attachments[0];
      return {color:labelRecord('Arquivo').color,tag:note.tags[0],caption:attachment.caption,paragraph:attachment.paragraph,bytes:await attachment.blob.text()};
    });
    assert.deepEqual(data,{color:'#88aaff',tag:'Arquivo',caption:'Imagem preservada',paragraph:2,bytes:'fixture'});
  });
});

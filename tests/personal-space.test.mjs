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
    await page.getByRole('button',{name:/Pesquisar no seu espaço/}).click();
    await page.getByPlaceholder('Pesquisar todos os registros').fill('Privada no início');
    await page.getByText('Nenhum registro encontrado.').waitFor();
    await page.locator('#dialog').getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:'Continuar escrevendo',exact:true}).click();
    assert.equal(await page.locator('textarea[name=body]').inputValue(),'Texto original');
    await page.locator('textarea[name=body]').fill('Texto original e complemento');
    await page.getByRole('button',{name:'Saudade',exact:true}).click();
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const records=await page.evaluate(()=>rows.filter(r=>r.type==='diary'));
    assert.equal(records.length,2);
    assert.equal(records.find(r=>r.id==='legacy-a').body,'Texto original e complemento');
    assert.equal(records.find(r=>r.id==='legacy-a').attachments[0].name,'foto.png');
    assert.deepEqual(records.find(r=>r.id==='legacy-a').moodTags,['Saudade']);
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
    await page.getByRole('button',{name:'Meu Time',exact:true}).click();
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
    await page.locator('#dialog').getByRole('heading',{name:'Detalhes da partida'}).waitFor();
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
    await page.getByRole('button',{name:'Salvar organização',exact:true}).click();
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
    await page.getByRole('button',{name:'Salvar sessão',exact:true}).click();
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

test('Diary calendar, timeline and reader preserve the primary record and legacy history',async()=>{
  const now=new Date().toISOString().slice(0,10);
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.getByRole('button',{name:'Próximo mês'}).click();
    await page.getByRole('button',{name:'Mês anterior'}).click();
    await page.locator('.diary-calendar-title').click();
    await page.locator('input[name=month]').fill('2099-03');
    await page.getByRole('button',{name:'Abrir mês',exact:true}).click();
    assert.match(await page.locator('.diary-calendar-title').textContent(),/2099/);
    await page.getByRole('button',{name:'Opções do Diário'}).click();
    await page.getByRole('button',{name:'Ir para hoje'}).click();
    await page.locator('.diary-day-card').getByRole('button',{name:'Ler registro'}).click();
    await page.locator('.diary-reading').getByRole('heading',{name:'Memória principal'}).waitFor();
    assert.equal(await page.locator('.diary-reading strong').textContent(),'Texto preservado');
    await page.getByRole('button',{name:'‹ Anterior'}).click();
    await page.locator('.diary-reading').getByText('Registro histórico da mesma data.').waitFor();
    assert.equal(await page.locator('#dialog').getByRole('button',{name:'Editar',exact:true}).count(),0);
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:'Linha do tempo'}).click();
    assert.deepEqual(await page.locator('.diary-timeline-card h2').allTextContents(),['Memória principal','Versão antiga','Ontem']);
    await page.getByRole('button',{name:'Pesquisar no Diário'}).click();
    await page.getByRole('searchbox',{name:'Pesquisar no Diário'}).fill('antiga');
    assert.deepEqual(await page.locator('.diary-timeline-card h2').allTextContents(),['Versão antiga']);
  },{seed:[
    {id:'p',type:'diary',date:now,created:1,title:'Memória principal',body:'**Texto preservado**',mood:'Bem'},
    {id:'l',type:'diary',date:now,created:2,title:'Versão antiga',body:'Histórico preservado'},
    {id:'o',type:'diary',date:yesterday,created:1,title:'Ontem'}
  ]});
});

test('Diary feelings fit two measured rows and keep hidden selections independent of mood',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.getByRole('button',{name:'Escrever registro'}).click();
    await page.getByRole('textbox',{name:'Título do registro'}).fill('Um novo dia');
    await page.getByRole('button',{name:'Bem',exact:true}).click();
    const visibleRows=()=>page.locator('.diary-feeling-list').evaluate(list=>
      new Set([...list.children].filter(child=>!child.hidden).map(child=>child.offsetTop)).size);
    assert.ok(await visibleRows()<=2);
    await page.getByRole('button',{name:'Mostrar todos os sentimentos'}).click();
    await page.getByRole('button',{name:'Alívio',exact:true}).click();
    await page.getByRole('button',{name:'Recolher sentimentos'}).click();
    await page.getByText('1 sentimento selecionado',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Criar novo sentimento'}).click();
    await page.getByRole('button',{name:'Criar sentimento',exact:true}).click();
    await page.getByText('Informe um nome.',{exact:true}).waitFor();
    await page.getByLabel('Nome do sentimento').fill(' saUDAde ');
    await page.getByRole('button',{name:'Criar sentimento',exact:true}).click();
    await page.getByText('Esse sentimento já existe.',{exact:true}).waitFor();
    const custom='Serenidade depois de uma tarde silenciosa no parque';
    await page.getByLabel('Nome do sentimento').fill(custom);
    await page.getByRole('button',{name:'Criar sentimento',exact:true}).click();
    await page.getByRole('button',{name:custom,exact:true}).click();
    await page.setViewportSize({width:320,height:720});
    await page.getByRole('button',{name:'Recolher sentimentos'}).click();
    assert.ok(await visibleRows()<=2);
    assert.ok(await page.locator('.diary-feeling-list').evaluate(list=>list.scrollWidth<=list.clientWidth));
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.getByRole('button',{name:'Continuar escrevendo'}).click();
    await page.getByText('2 sentimentos selecionados',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Bem',exact:true}).getAttribute('aria-pressed'),'true');
    const state=await page.evaluate(()=>({count:active('diary').length,values:active('diary')[0].moodTags,registry:active('diaryFeeling').length}));
    assert.deepEqual(state,{count:1,values:['Alívio',custom],registry:1});
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const download=page.waitForEvent('download');
    await page.evaluate(()=>{backup()});
    const archive=await download;
    const bytes=[...await readFile(await archive.path())];
    const result=await page.evaluate(async raw=>JSON.parse(await unpackBackup(new Blob([Uint8Array.from(raw)]))),bytes);
    assert.deepEqual(result.diaryFeelings,[custom]);
    assert.deepEqual(result.items.find(item=>item.type==='diary').moodTags,['Alívio',custom]);
  });
});

test('Diary viewer confirms removal and promotes the next available photo after reopening',async()=>{
  const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP49OnTfwAJKAPrpGKY6QAAAABJRU5ErkJggg==','base64');
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.getByRole('button',{name:'Escrever registro'}).click();
    await page.getByRole('textbox',{name:'Título do registro'}).fill('Três fotos');
    const picker=page.locator('input[type=file][aria-label="Adicionar fotos"]');
    await picker.setInputFiles(['capa.png','meio.png','ultima.png'].map(name=>({name,mimeType:'image/png',buffer:pixel})));
    await page.getByRole('button',{name:'Abrir foto 3',exact:true}).waitFor();
    await picker.setInputFiles([]);
    assert.equal(await page.locator('.diary-photo-grid img').count(),3);
    assert.equal(await page.getByRole('button',{name:'Remover foto do registro'}).count(),0);
    await page.getByRole('button',{name:'Abrir foto 1, capa'}).click();
    await page.getByRole('button',{name:'Próxima ›'}).click();
    await page.locator('.diary-viewer h2').getByText('2 / 3',{exact:true}).waitFor();
    await page.getByRole('button',{name:'‹ Anterior'}).click();
    await page.getByRole('button',{name:'Remover foto do registro'}).click();
    await page.getByRole('button',{name:'Cancelar',exact:true}).click();
    await page.locator('.diary-viewer h2').getByText('1 / 3',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Remover foto do registro'}).click();
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.locator('.diary-viewer h2').getByText('1 / 2',{exact:true}).waitFor();
    await page.locator('.diary-viewer').getByRole('button',{name:'Fechar',exact:true}).click();
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Diário',exact:true}).click();
    await page.locator('.diary-day-card').getByText('2 memórias',{exact:false}).waitFor();
    const download=page.waitForEvent('download');
    await page.evaluate(()=>{backup()});
    const archive=await download;
    const bytes=[...await readFile(await archive.path())];
    await page.locator('.hikki-message button').click();
    await page.getByRole('button',{name:'Ler registro'}).click();
    await page.getByRole('button',{name:/Galeria de memórias/}).click();
    assert.equal(await page.locator('.diary-viewer>img').getAttribute('alt'),'meio.png');
    for(const remaining of [1,0]){
      await page.getByRole('button',{name:'Remover foto do registro'}).click();
      await page.getByRole('button',{name:'Confirmar',exact:true}).click();
      if(remaining)await page.locator('.diary-viewer h2').getByText('1 / 1',{exact:true}).waitFor();
    }
    await page.locator('.diary-viewer').waitFor({state:'hidden'});
    assert.equal(await page.locator('.diary-reading .diary-cover').count(),0);
    assert.deepEqual(await page.evaluate(()=>active('diary')[0].attachments),[]);
    await page.locator('#dialog').getByRole('button',{name:'Voltar'}).click();
    await page.evaluate(raw=>{
      window.restoreDiaryForTest=restore(new Blob([Uint8Array.from(raw)]));
    },bytes);
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.evaluate(()=>window.restoreDiaryForTest);
    await page.locator('.hikki-message button').click();
    await page.locator('.diary-day-card').getByText('2 memórias',{exact:false}).waitFor();
    assert.deepEqual(await page.evaluate(async()=>Promise.all(active('diary')[0].attachments.map(async attachment=>({
      name:attachment.name,bytes:[...new Uint8Array(await attachment.blob.arrayBuffer())]
    })))),['meio.png','ultima.png'].map(name=>({name,bytes:[...pixel]})));
  });
});

test('Harmony is opt-in and resolves distinct palette tokens for all five tabs',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Ajustes'}).click();
    await page.getByRole('button',{name:/^Aparência/}).click();
    await page.getByRole('button',{name:/Harmony Edition/}).click();
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    const palettes=[];
    for(const tab of ['Início','Notas','Diário','Lembretes','Estudos']){
      await page.locator('#nav').getByRole('button',{name:tab,exact:true}).click();
      palettes.push(await page.evaluate(()=>['--bg','--card','--accent'].map(token=>getComputedStyle(document.documentElement).getPropertyValue(token))));
    }
    assert.equal(new Set(palettes.map(x=>x[0])).size,5);
    assert.equal(new Set(palettes.map(x=>x[1])).size,5);
    assert.equal(palettes[2][2].trim(),'#f4bfdc');
  });
});

test('Reminders dashboard counts disjoint scopes, finds all statuses and separates sports from personal tasks',async()=>{
  const now=new Date().toISOString().slice(0,10);
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Lembretes',exact:true}).click();
    assert.deepEqual(await page.locator('.reminder-metrics strong').allTextContents(),['1','1','1']);
    await page.locator('.reminder-metrics').getByRole('button',{name:/Anteriores/}).click();
    await page.getByRole('heading',{name:'Anteriores',exact:true}).waitFor();
    await page.getByRole('button',{name:/Registro vencido/}).first().waitFor();
    await page.getByRole('searchbox',{name:'Pesquisar lembretes'}).fill('revisao');
    await page.getByRole('heading',{name:'Resultados em todos os lembretes'}).waitFor();
    assert.equal(await page.locator('.reminder-entry').count(),2);
    await page.getByRole('button',{name:'Concluídos',exact:true}).click();
    await page.getByRole('button',{name:'Opções de Registro concluído'}).click();
    await page.locator('.reminder-panel').getByRole('button',{name:'Favoritar',exact:true}).click();
    await page.getByRole('button',{name:'Favoritos',exact:true}).click();
    assert.equal(await page.locator('.reminder-entry').count(),1);
    await page.getByRole('button',{name:'Reabrir Registro concluído'}).click();
    await page.waitForFunction(()=>get('rem-done').done===false);
    await page.getByRole('button',{name:'Calendário',exact:true}).click();
    await page.locator('.reminder-month-title').click();
    await page.getByLabel('Mês e ano').fill('2096-12');
    await page.getByRole('button',{name:'Ir para o mês'}).click();
    await page.getByRole('button',{name:'Próximo mês'}).click();
    await page.getByRole('button',{name:'janeiro de 2097',exact:true}).waitFor();
    await page.getByRole('button',{name:'Mês anterior'}).click();
    await page.getByRole('button',{name:'dezembro de 2096',exact:true}).waitFor();
    await page.getByRole('button',{name:/2096-12-12 — 2 registro/}).click();
    await page.getByText('Palmeiras × Visitante fictício',{exact:true}).waitFor();
    await page.getByText('Prova acadêmica',{exact:true}).waitFor();
    assert.equal(await page.locator('.reminder-entry').count(),1);
  },{
    preferences:{hikkiTeamAuto:'1',hikkiTeamCache:JSON.stringify({at:Date.now(),games:[
      {id:'espn-test',home:'Palmeiras',away:'Visitante fictício',date:'2096-12-12T12:00:00',status:'NS'}
    ]})},
    seed:[
      {id:'rem-today',type:'reminder',title:'Registro de hoje',date:now},
      {id:'rem-old',type:'reminder',title:'Registro vencido',date:'2020-01-01',body:'Revisão do texto'},
      {id:'rem-done',type:'reminder',title:'Registro concluído',date:now,done:true,tags:['Revisão']},
      {id:'ava-test',type:'reminder',source:'ava',title:'Prova acadêmica',date:'2096-12-12'},
      {id:'football-espn-test',type:'reminder',title:'Lembrete de jogo',date:'2096-12-12'}
    ]
  });
});

test('Reminders editor validates links, persists timing and tags, protects drafts and round-trips the backup',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Lembretes',exact:true}).click();
    await page.getByRole('button',{name:'Novo lembrete',exact:true}).click();
    assert.equal(await page.locator('.reminder-kind-grid button').count(),6);
    await page.getByRole('button',{name:/Vinculado Uma nota/}).click();
    const editor=page.locator('#dialog');
    await editor.getByLabel('Título',{exact:true}).fill('Revisitar andamento');
    await editor.getByLabel('Data',{exact:true}).fill('2096-12-12');
    await editor.getByLabel('Antecedência').selectOption('4320');
    await editor.getByRole('button',{name:'Salvar',exact:true}).click();
    await editor.getByText('Escolha um registro para o lembrete vinculado.').waitFor();
    await editor.getByRole('button',{name:'Vincular registro'}).click();
    await page.getByRole('searchbox',{name:'Buscar notas e registros'}).fill('memoria');
    await page.getByRole('button',{name:/Memória para revisar/}).click();
    await editor.getByRole('button',{name:'Salvar',exact:true}).click();
    await editor.getByText('Informe um horário para usar antecedência.').waitFor();
    await editor.getByLabel('Horário',{exact:true}).fill('09:00');
    await editor.getByText(/Aviso · 09\/12\/2096.*09:00.*3 dias antes/).waitFor();
    await editor.getByText('Mais opções').click();
    await editor.getByLabel('Mensagem personalizada (opcional)').fill('Mensagem sensível');
    await editor.getByRole('button',{name:'Etiquetas',exact:true}).click();
    const labels=page.getByRole('dialog',{name:''}).filter({has:page.getByRole('heading',{name:'Etiquetas do lembrete'})});
    await labels.locator('input:not([type=color])').fill('Revisão');
    await labels.getByRole('button',{name:'Criar',exact:true}).click();
    await labels.getByRole('button',{name:'Fechar',exact:true}).click();
    await editor.getByRole('button',{name:'Personalizar cor e ícone'}).click();
    const customize=page.locator('.reminder-customize');
    await customize.getByRole('button',{name:'Verde',exact:true}).click();
    await customize.getByRole('button',{name:'Livro',exact:true}).click();
    await customize.getByRole('button',{name:'Fechar',exact:true}).click();
    assert.equal(await editor.evaluate(d=>d.scrollWidth),await editor.evaluate(d=>d.clientWidth));
    await editor.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:'Cancelar',exact:true}).click();
    assert.equal(await editor.getByLabel('Título',{exact:true}).inputValue(),'Revisitar andamento');
    await editor.getByRole('button',{name:'Salvar',exact:true}).click();
    await editor.waitFor({state:'hidden'});
    const result=await page.evaluate(()=>{
      const r=active('reminder')[0];
      return {id:r.id,date:r.date,link:r.link,tags:r.tags,icon:r.folderIcon,color:r.folderColor,lead:r.leadMinutes,
        privateBody:notificationPayload(r)[1].body,publicBody:notificationPayload({...r,notificationPrivacy:'public'})[1].body};
    });
    assert.deepEqual({date:result.date,link:result.link,tags:result.tags,icon:result.icon,color:result.color,lead:result.lead},
      {date:'2096-12-12',link:'rem-mem',tags:['Revisão'],icon:'book',color:'#91C9AA',lead:4320});
    assert.doesNotMatch(result.privateBody,/sensível/);
    assert.equal(result.publicBody,'Mensagem sensível');
    const download=page.waitForEvent('download');
    await page.evaluate(()=>{backup()});
    const archive=await download;
    const bytes=[...await readFile(await archive.path())];
    await page.locator('.hikki-message button').click();
    await page.getByRole('button',{name:'Opções de Revisitar andamento'}).click();
    await page.getByRole('button',{name:'Mover para lixeira',exact:true}).click();
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.waitForFunction(id=>get(id).deleted,result.id);
    await page.evaluate(raw=>{window.restoringReminder=restore(new Blob([Uint8Array.from(raw)]))},bytes);
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.evaluate(()=>window.restoringReminder);
    assert.deepEqual(await page.evaluate(id=>{
      const record=get(id);
      return [record.link,record.leadMinutes,record.tags,labelRecord('Revisão').type];
    },result.id),['rem-mem',4320,['Revisão'],'noteLabel']);
  },{seed:[{id:'rem-mem',type:'diary',title:'Memória para revisar',date:'2020-01-02'}]});
});

test('Reminder annual anchor survives February and invalid local times do not schedule',async()=>{
  await openApp(async page=>{
    const result=await page.evaluate(async()=>{
      const first=get('leap');
      await Promise.all([complete(first),complete(first)]);
      const second=get(get('leap').nextOccurrence);
      let final=second;
      for(let index=0;index<3;index++){
        await complete(final);
        final=get(get(final.id).nextOccurrence);
      }
      return {second:second.date,final:final.date,count:active('reminder').length,
        invalidDate:!!reminderTimes({date:'2100-02-29',time:'12:00'}).alert,
        invalidTime:!!reminderTimes({date:'2096-02-29',time:'25:00'}).alert};
    });
    assert.deepEqual(result,{second:'2097-02-28',final:'2100-02-28',count:5,invalidDate:false,invalidTime:false});
  },{seed:[{id:'leap',type:'reminder',title:'Rotina anual',date:'2096-02-29',time:'09:00',repeat:'annual'}]});
});

test('Android reminder reconciliation uses the computed advance and reschedules the same ID only when needed',async()=>{
  await openApp(async page=>{
    const result=await page.evaluate(async()=>{
      const pending=new Map(),changes=[];
      const plugin={
        checkPermissions:async()=>({display:'granted'}),
        checkExactNotificationSetting:async()=>({exact_alarm:'granted'}),
        getPending:async()=>({notifications:[...pending.values()]}),
        schedule:async({notifications})=>{for(const n of notifications){pending.set(n.id,n);changes.push(['schedule',n.id,n.extra.at])}},
        cancel:async({notifications})=>{for(const n of notifications){pending.delete(n.id);changes.push(['cancel',n.id])}}
      };
      window.Capacitor={isNativePlatform:()=>true,Plugins:{LocalNotifications:plugin}};
      await syncNativeAlerts();
      await syncNativeAlerts();
      await save({...get('advance'),leadMinutes:15});
      await syncNativeAlerts();
      await complete(get('advance'));
      await syncNativeAlerts();
      return {changes,empty:pending.size===0};
    });
    const id=result.changes[0][1];
    assert.deepEqual(result.changes.map(change=>change.slice(0,2)),[
      ['schedule',id],['cancel',id],['schedule',id],['cancel',id]
    ]);
    assert.equal(result.changes[2][2]-result.changes[0][2],45*60000);
    assert.ok(result.empty);
  },{
    seed:[{id:'advance',type:'reminder',title:'Aviso 1h antes',date:'2096-12-12',time:'09:00',leadMinutes:60}],
    preferences:{reminderAlerts:'1'}
  });
});

test('Study progress counts activities, resumes the saved unit and retains independent legacy content status',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:'Abrir Fundamentos'}).click();
    await page.getByRole('button',{name:'Abrir Conceitos'}).click();
    await page.getByText('0/0 · Atividades concluídas').waitFor();
    await page.getByText(/Aprendido.*0 flashcard/).waitFor();
    await page.getByRole('button',{name:'Editar plano'}).click();
    await page.getByLabel('Nova atividade').fill('Ler capítulos');
    await page.getByRole('button',{name:'Adicionar atividade'}).click();
    await page.getByLabel('Nova atividade').fill('Resolver exercícios');
    await page.getByRole('button',{name:'Adicionar atividade'}).click();
    await page.getByRole('button',{name:'Salvar plano'}).click();
    await page.getByRole('checkbox',{name:'Ler capítulos'}).check();
    await page.getByText('1/2 · Atividades concluídas').waitFor();
    await page.locator('#nav').getByRole('button',{name:'Início'}).click();
    await page.getByText(/Próxima atividade: Resolver exercícios/).first().waitFor();
    await page.getByRole('button',{name:/Continuar estudo/}).first().click();
    await page.getByRole('heading',{name:'Conceitos',exact:true}).waitFor();
    await page.getByRole('checkbox',{name:'Resolver exercícios'}).check();
    await page.getByText('2/2 · Atividades concluídas').waitFor();
    await page.getByRole('button',{name:'‹ Fundamentos'}).click();
    await page.getByText('1/1 · Unidades concluídas').waitFor();
    assert.equal(await page.evaluate(()=>get('content-legacy').done),true);
  },{seed:[
    {id:'fund',type:'subject',title:'Fundamentos'},
    {id:'concept',type:'unit',parent:'fund',title:'Conceitos'},
    {id:'content-legacy',type:'topic',parent:'concept',title:'Resumo legado',done:true}
  ]});
});

test('Study timer recovers one draft with precise active seconds and week totals exclude the preceding Monday',async()=>{
  await openApp(async page=>{
    await page.evaluate(()=>{
      storeStudyTimer({id:'rec-1',started:Date.now()-37000,paused:Date.now(),elapsed:12000,notes:'Síntese recuperada'});
    });
    await page.reload();
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:/Sessão pausada/}).click();
    await page.getByLabel('Anotações rápidas').fill('Síntese final');
    await page.getByRole('button',{name:'Finalizar',exact:true}).click();
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await page.getByRole('button',{name:'Sessão pronta para registrar'}).click();
    assert.equal(await page.getByLabel('Observações (opcional)').inputValue(),'Síntese final');
    await page.getByRole('button',{name:'Salvar sessão',exact:true}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    const result=await page.evaluate(async()=>{
      const week=studyWeekDays('2096-12-09');
      const graph=document.createElement('div');
      studyGraph(graph,[{date:week[0],minutes:20},{date:shift(week[0],-7),minutes:60}],week);
      return {count:active('session').length,seconds:get('rec-1').durationSeconds,key:readStudyTimer(),week,labels:[...graph.querySelectorAll('progress')].map(el=>el.getAttribute('aria-label'))};
    });
    assert.equal(result.count,1);
    assert.equal(result.seconds,49);
    assert.equal(result.key,null);
    assert.equal(result.labels[0],'Seg · 20 min');
    assert.equal(result.labels[1],'Ter · 0 min');
  });
});

test('Study flashcards reveal before grading and keep review history and due date',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:'Flashcards',exact:true}).click();
    await page.getByRole('button',{name:'Revisar pendentes (1)'}).click();
    assert.equal(await page.getByRole('button',{name:'Fácil',exact:true}).count(),0);
    await page.getByRole('button',{name:'Revelar resposta'}).click();
    await page.getByRole('button',{name:'Fácil',exact:true}).click();
    await page.getByRole('heading',{name:'Revisão concluída'}).waitFor();
    const result=await page.evaluate(()=>[get('card-legacy').nextReview,get('card-legacy').reviewHistory,shift(today(),7),today()]);
    assert.equal(result[0],result[2]);
    assert.deepEqual(result[1],[{grade:'Fácil',date:result[3]}]);
  },{seed:[{id:'card-legacy',type:'flash',title:'Conceito',body:'Resposta'}]});
});

test('Study academic records persist a validated grade and reimport date ranges without duplicating an ICS entry',async()=>{
  await openApp(async page=>{
    const facts=await page.evaluate(async()=>{
      const content=(end,summary)=>['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:multi','DTSTART;VALUE=DATE:20990201','DTEND;VALUE=DATE:'+end,'SUMMARY:'+summary,'END:VEVENT','END:VCALENDAR'].join('\n');
      await importAva(content('20990205','Avaliação'));
      await importAva(content('20990206','Avaliação revisada'));
      return rows.filter(r=>r.source==='ava').map(r=>[r.title,r.avaEnd,r.avaAllDay]);
    });
    assert.deepEqual(facts,[['Avaliação revisada','2099-02-05',true]]);
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:/Minha faculdade/}).click();
    await page.locator('#dialog').getByRole('button',{name:'+ Nova',exact:true}).click();
    await page.getByLabel('Título',{exact:true}).fill('Prova final');
    await page.getByLabel('Nota obtida').fill('8.5');
    await page.getByLabel('Nota máxima').fill('10');
    await page.getByRole('button',{name:'Salvar',exact:true}).click();
    await page.getByText('8.5 / 10',{exact:false}).waitFor();
    assert.deepEqual(await page.evaluate(()=>active('assessment').map(r=>[r.score,r.maxScore])),[[8.5,10]]);
  });
});

test('Study materials restore attachment bytes and unit relationships from backup',async()=>{
  await openApp(async page=>{
    const restored=await page.evaluate(async()=>{
      const payload={format:'hikki-notes',version:1,items:[
        {id:'mat-imported',type:'material',title:'Apostila',parent:'u',attachments:[{name:'guia.txt',type:'text/plain',data:btoa('Material real')}]}
      ]};
      window.studyRestore=restore(new Blob([packBackup(JSON.stringify(payload))]));
      return true;
    });
    assert.ok(restored);
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.evaluate(()=>window.studyRestore);
    await page.getByRole('button',{name:'Entendido'}).click();
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:'Abrir Matéria importada'}).click();
    await page.getByRole('button',{name:'Abrir Unidade importada'}).click();
    await page.getByRole('button',{name:'Materiais',exact:true}).click();
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Abrir arquivo'}).click();
    const archive=await download;
    assert.equal(archive.suggestedFilename(),'guia.txt');
    assert.equal(await readFile(await archive.path(),'utf8'),'Material real');
    assert.equal(await page.evaluate(()=>get('mat-imported').parent),'u');
  },{seed:[
    {id:'s',type:'subject',title:'Matéria importada'},
    {id:'u',type:'unit',parent:'s',title:'Unidade importada'}
  ]});
});

test('Home layout persists empty modules and shortcuts and restores normal defaults',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Personalizar início',exact:true}).click();
    const dialog=page.locator('#dialog');
    const visible=dialog.locator('[name^="home-"]');
    for(const control of await visible.all())await control.uncheck();
    await dialog.getByText('Nenhum módulo visível.').waitFor();
    await dialog.getByText('Atalhos do acesso rápido', {exact:true}).click();
    for(const key of ['note','diary','reminder','study'])await dialog.locator('[name="quick-'+key+'"]').uncheck();
    await dialog.getByRole('button',{name:'Salvar organização'}).click();
    await page.reload();
    await page.getByRole('button',{name:'Personalizar início',exact:true}).waitFor();
    assert.equal(await page.locator('.home-section').count(),0);
    assert.deepEqual(await page.evaluate(()=>homePreferences().quick),[]);
    await page.getByRole('button',{name:'Personalizar início',exact:true}).click();
    await dialog.getByRole('button',{name:'Restaurar padrão'}).click();
    await dialog.getByRole('button',{name:'Salvar organização'}).click();
    assert.equal(await page.locator('.home-shortcuts .quick-action').count(),4);
    await page.locator('.home-shortcuts').getByRole('button',{name:'Nova nota'}).click();
    assert.equal(await page.locator('dialog.notes-create-panel[open]').count(),1);
  });
});

test('Home greeting follows local time, agenda sorts sources and suppresses only matching sports identities',async()=>{
  await openApp(async page=>{
    const facts=await page.evaluate(async()=>{
      const at=shift(today(),3);
      const gameAt=new Date(at+'T12:00:00').toISOString();
      localStorage.setItem('hikkiTeamCache',JSON.stringify({games:[{id:'espn-67',date:gameAt,status:'NS',home:'Clube A',away:'Clube B'}]}));
      await write([
        {id:'manual',type:'reminder',date:at,time:'11:00',title:'Clube A × Clube B'},
        {id:'ava',type:'reminder',date:at,time:'08:00',title:'Avaliação',source:'ava'},
        {id:'football-espn-67',type:'reminder',date:at,time:'10:00',title:'Aviso antes do jogo'}
      ]);
      homeUpdateGreeting(new Date(2026,11,8,5));
      const rendered=document.querySelector('.home-greeting-new h1').textContent;
      return {rendered,ids:homeEvents().map(r=>r.id),lights:[4,5,12,18].map(h=>homeGreeting(new Date(2026,11,8,h))[1])};
    });
    assert.deepEqual(facts,{rendered:'Bom dia.',ids:['ava','manual','espn-67'],lights:['night','morning','day','night']});
  });
});

test('Global search matches accents, tags and body, preserves results on return and excludes protected or archived records',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Abrir pesquisa global'}).click();
    const input=page.getByRole('searchbox',{name:'Pesquisar todos os registros'});
    await input.fill('revisao');
    await page.locator('#dialog').getByRole('button',{name:/Nota pesquisável/}).waitFor();
    assert.equal(await page.getByText('Segredo do Diário',{exact:true}).count(),0);
    assert.equal(await page.getByText('Arquivo oculto',{exact:true}).count(),0);
    await page.locator('#dialog').getByRole('button',{name:'Notas',exact:true}).click();
    await page.locator('#dialog').getByRole('button',{name:/Nota pesquisável/}).click();
    await page.getByRole('button',{name:'Voltar',exact:true}).click();
    await input.waitFor();
    assert.equal(await input.inputValue(),'revisao');
    await page.getByRole('button',{name:'Limpar pesquisa'}).click();
    await page.getByText('Pesquise títulos, conteúdos ou etiquetas do seu espaço.').waitFor();
    await input.fill('sem-resultado');
    await page.getByText('Nenhum registro encontrado.').waitFor();
  },{
    preferences:{pin:'fixture-hash',pinAreas:'["2"]'},
    seed:[
      {id:'public-note',type:'note',title:'Nota pesquisável',tags:['Revisão']},
      {id:'hidden-note',type:'note',title:'Arquivo oculto',body:'revisão',archived:true},
      {id:'secret-diary',type:'diary',title:'Segredo do Diário',body:'revisão',date:'2026-12-05'}
    ]
  });
});

test('Home restores an exact study content checkpoint then falls back when it is removed',async()=>{
  await openApp(async page=>{
    await page.locator('#nav').getByRole('button',{name:'Estudos'}).click();
    await page.getByRole('button',{name:'Abrir Matéria do teste'}).click();
    await page.getByRole('button',{name:'Abrir Módulo do teste'}).click();
    await page.getByRole('button',{name:'Conteúdo do teste',exact:true}).click();
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.locator('#nav').getByRole('button',{name:'Início'}).click();
    await page.getByRole('button',{name:/Continuar estudo/}).click();
    assert.equal(await page.getByLabel('Título',{exact:true}).inputValue(),'Conteúdo do teste');
    await page.getByRole('button',{name:'Salvar e fechar'}).click();
    await page.evaluate(async()=>{await save({...get('st-topic'),deleted:true});go(0)});
    await page.getByRole('button',{name:/Continuar estudo/}).click();
    await page.getByRole('heading',{name:'Módulo do teste'}).waitFor();
    assert.equal(await page.locator('#dialog[open]').count(),0);
  },{seed:[
    {id:'st-course',type:'subject',title:'Matéria do teste'},
    {id:'st-unit',type:'unit',parent:'st-course',title:'Módulo do teste'},
    {id:'st-topic',type:'topic',parent:'st-unit',title:'Conteúdo do teste',body:'Texto'}
  ]});
});

test('Home preferences are included in a version 1 backup and restore without replacing existing records',async()=>{
  await openApp(async page=>{
    const download=page.waitForEvent('download');
    await page.evaluate(()=>{
      localStorage.setItem(homePreferenceKey,JSON.stringify({order:['diary','quick'],hidden:['team'],quick:['flash','note']}));
      backup();
    });
    const archive=await download;
    const bytes=[...await readFile(await archive.path())];
    await page.locator('.hikki-message button').click();
    await page.evaluate(raw=>{
      localStorage.removeItem(homePreferenceKey);
      window.restoringHome=restore(new Blob([Uint8Array.from(raw)]));
    },bytes);
    await page.getByRole('button',{name:'Confirmar',exact:true}).click();
    await page.evaluate(()=>window.restoringHome);
    const result=await page.evaluate(()=>({prefs:homePreferences(),title:get('stable').title}));
    assert.deepEqual(result.prefs.order.slice(0,2),['diary','quick']);
    assert.deepEqual(result.prefs.hidden,['team']);
    assert.deepEqual(result.prefs.quick,['flash','note']);
    assert.equal(result.title,'Registro preservado');
  },{seed:[{id:'stable',type:'note',title:'Registro preservado'}]});
});

test('Sports reminders retain one stable record through individual exceptions, reschedule and cancellation',async()=>{
  await openApp(async page=>{
    const result=await page.evaluate(async()=>{
      const game={id:'espn-52',status:'NS',date:'2097-03-04T19:00:00',home:'Palmeiras',away:'Clube visitante',league:'Teste'};
      localStorage.setItem('hikkiTeamAuto','0');
      localStorage.setItem('hikkiTeamLead','30');
      await refreshTeamReminders([game]);
      const initial=get('football-espn-52');
      await toggleTeamReminder(game);
      const active=get('football-espn-52');
      await refreshTeamReminders([{...game,date:'2097-03-04T20:00:00'}]);
      const moved=get('football-espn-52');
      await refreshTeamReminders([{...game,status:'OFF'}]);
      const cancelled=get('football-espn-52');
      localStorage.setItem('hikkiTeamAuto','1');
      await refreshTeamReminders([game]);
      await toggleTeamReminder(game);
      await refreshTeamReminders([game]);
      const off=get('football-espn-52');
      return {initial,override:active.teamOverride,time:active.time,notice:reminderTimes(active).alert.toTimeString().slice(0,5),
        moved:moved.time,suspended:cancelled.teamSuspended,off:off.teamOverride,offDone:off.done,
        count:rows.filter(row=>row.id==='football-espn-52').length};
    });
    assert.deepEqual(result,{initial:undefined,override:'on',time:'19:00',notice:'18:30',moved:'20:00',suspended:true,off:'off',offDone:true,count:1});
  });
});

test('Sports details show only ESPN metrics with both teams, including confirmed zeros',async()=>{
  await openApp(async page=>{
    await page.evaluate(()=>{
      const g={id:'espn-22',status:'FT',date:new Date().toISOString(),home:'Palmeiras',away:'Clube visitante',
        league:'Teste',homeId:'1',awayId:'2',goals:{home:1,away:0}};
      const data={keyEvents:[{clock:{displayValue:"46'"},period:{number:1},text:'Gol confirmado',scoringPlay:true,
        homeScore:1,awayScore:0}],boxscore:{teams:[
        {team:{id:'1'},statistics:[{name:'redCards',displayValue:'0'},{name:'totalShots',displayValue:'6'}]},
        {team:{id:'2'},statistics:[{name:'redCards',displayValue:'0'}]}
      ]}};
      teamDetailsCache.set(g.id,{at:Date.now(),data});
      teamDetails(g);
    });
    await page.getByText('Primeiro tempo',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Estatísticas',exact:true}).click();
    await page.getByText('Cartões vermelhos').waitFor();
    assert.equal(await page.getByText('Finalizações',{exact:true}).count(),0);
    assert.equal(await page.locator('.sport-stat strong').count(),2);
  });
});

test('Custom appearance validates contrast, applies across areas and persists through reload',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Ajustes'}).click();
    await page.getByRole('button',{name:/^Aparência/}).click();
    await page.getByRole('button',{name:/Custom Edition/}).click();
    const form=page.locator('.custom-theme-form');
    await form.getByLabel('Fundo').fill('#ffffff');
    assert.equal(await form.getByRole('button',{name:'Salvar e aplicar'}).isDisabled(),true);
    await form.getByLabel('Fundo').fill('#101820');
    await form.getByLabel('Destaque').fill('#e4da9a');
    await form.getByRole('button',{name:'Salvar e aplicar'}).click();
    await page.reload();
    for(const tab of ['Início','Notas','Diário','Lembretes','Estudos']){
      await page.locator('#nav').getByRole('button',{name:tab,exact:true}).click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'custom');
      assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()),'#101820');
    }
  });
});

test('Local notification category choices persist without altering the other categories',async()=>{
  await openApp(async page=>{
    await page.getByRole('button',{name:'Ajustes'}).click();
    await page.getByRole('button',{name:/^Notificações/}).click();
    await page.getByLabel('Compromissos acadêmicos',{exact:true}).uncheck();
    await page.reload();
    const state=await page.evaluate(()=>[
      allowsLocalNotification({source:'ava'}),allowsLocalNotification({id:'personal'}),
      allowsLocalNotification({id:'football-espn-1'}),allowsLocalNotification({privateReminder:true})
    ]);
    assert.deepEqual(state,[false,true,true,true]);
  });
});

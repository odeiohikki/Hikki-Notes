const BASE='https://site.api.espn.com/apis/site/v2/sports/soccer/';
const FCM='https://fcm.googleapis.com/v1/projects/hikki-notes/messages:send';
const FRESH_MS=5*60_000;
const OFF=/POSTPONED|CANCELED|CANCELLED|ABANDONED|SUSPENDED/i;

function period(game){
  if(/HALF_TIME|HALFTIME/i.test(game.status))return 'interval';
  if(Number(game.period)>=2||/SECOND_HALF/i.test(game.status))return 'second';
  return game.state;
}

function change(old,game){
  if(!old||old.completed)return null;
  if(old.state==='pre'&&!OFF.test(old.status)&&OFF.test(game.status)){
    return ['Partida adiada ou cancelada',game.home+' × '+game.away,'schedule'];
  }
  if(old.state==='pre'&&game.state==='pre'&&old.date&&game.date&&old.date!==game.date&&!OFF.test(game.status)){
    return ['Horário da partida alterado',game.home+' × '+game.away+' · '+new Date(game.date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),'schedule'];
  }
  if(OFF.test(game.status)||OFF.test(old.status))return null;
  if(old.date&&game.date&&old.date!==game.date&&old.state==='pre'&&game.state==='in')return null;
  const scores=[game.h,game.a].every(Number.isFinite);
  const score=scores?game.home+' '+game.h+' × '+game.a+' '+game.away:game.home+' × '+game.away;
  if(game.completed&&scores){
    const finalDifference=(game.h-game.a)||(game.winner==='home'?1:game.winner==='away'?-1:0);
    const difference=finalDifference*(game.teamHome?1:-1);
    return [difference>0?'Fim de jogo — vitória do Verdão!':difference===0?'Fim de jogo — empate':'Fim de jogo — derrota do Verdão',score,'end'];
  }
  if(game.state!=='in')return null;
  const from=period(old),to=period(game);
  if(old.state==='pre'&&to==='in')return ['Começou o jogo!',score,'start'];
  if(old.state!=='in')return null;
  if(to==='interval'&&from==='in')return ['Intervalo de jogo',score,'interval'];
  if(to==='second'&&from==='interval')return ['Começou o segundo tempo!',score,'second'];
  if(scores&&[old.h,old.a].every(Number.isFinite)&&(game.h!==old.h||game.a!==old.a)){
    if(game.h<old.h||game.a<old.a)return ['Placar corrigido',score,'correction'];
    if(game.h-old.h+game.a-old.a!==1)return null;
    const own=game.teamHome?game.h>old.h:game.a>old.a;
    return [own?'GOOOOL DO VERDÃO!':'Gol do adversário',score,own?'goals':'opponent'];
  }
  return null;
}

function transitionKey(old,game){
  return JSON.stringify([period(old),old.h,old.a,period(game),game.h,game.a,game.completed]);
}

function parse(events,id){
  return events.flatMap(e=>{
    const c=e.competitions?.[0];
    const h=c?.competitors?.find(x=>x.homeAway==='home');
    const a=c?.competitors?.find(x=>x.homeAway==='away');
    if(!h?.team||!a?.team||![h,a].some(x=>String(x.team.id)===String(id))||!e.id||!Number.isFinite(Date.parse(e.date)))return [];
    const status=c.status||e.status||{},t=status.type||{};
    const score=x=>{
      const v=x.score?.value??x.score?.displayValue??x.score;
      return v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
    };
    return [{
      id:String(e.id),date:e.date,home:h.team.displayName||h.team.name,away:a.team.displayName||a.team.name,
      h:score(h),a:score(a),winner:h.winner===true?'home':a.winner===true?'away':null,teamHome:String(h.team.id)===String(id),period:status.period??null,
      state:t.state,completed:t.completed===true,status:t.name||'',clock:gameMinutes(status)
    }];
  });
}

function gameMinutes(status){
  const match=/^(\d+)(?:\+(\d+))?/.exec(status.displayClock||'');
  return match?Number(match[1])+Number(match[2]||0):null;
}

function shouldObserve(old,game){
  if(!old||OFF.test(game.status)||OFF.test(old.status))return true;
  if(old.completed&&!game.completed||old.state==='in'&&game.state==='pre')return false;
  if(old.state==='in'&&game.state==='in'){
    if(period(old)==='second'&&period(game)==='interval')return false;
    if(period(old)===period(game)&&Number.isFinite(old.clock)&&Number.isFinite(game.clock)&&game.clock+2<old.clock)return false;
  }
  return true;
}

function payload(game,event,message,dataOnly=false){
  const [title,body,kind]=message;
  if(dataOnly)return {message:{
    topic:'hikki-palmeiras-'+kind,
    data:{matchId:game.id,kind,eventId:event,title,body},
    android:{priority:'high',ttl:'300s'}
  }};
  return {message:{
    topic:'hikki-palmeiras-'+kind,
    data:{matchId:game.id,kind,eventId:event},
    notification:{title,body},
    android:{priority:'high',ttl:'300s',notification:{channel_id:'hikki_sports',icon:'ic_stat_sports',tag:event}}
  }};
}

async function json(url,opts){const r=await fetch(url,{signal:AbortSignal.timeout(12_000),...opts});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function b64(v){return btoa(String.fromCharCode(...v)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_')}
async function token(env){const a=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);if(a.project_id!=='hikki-notes')throw Error('Wrong project');const enc=new TextEncoder(),now=Math.floor(Date.now()/1000);const input=b64(enc.encode(JSON.stringify({alg:'RS256',typ:'JWT'})))+'.'+b64(enc.encode(JSON.stringify({iss:a.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600})));const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(input));return (await json('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:input+'.'+b64(new Uint8Array(sig))})})).access_token}

async function run(env,now=Date.now()){
  const kv=env.SPORTS_STATE;
  let plan=await kv.get('plan','json');
  let access;
  let detected=null,sent=null;
  const publish=async(game,event,message)=>{
    access??=await token(env);
    await json(FCM,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      body:JSON.stringify(payload(game,event,message,env.SPORTS_DATA_ONLY==='1'))});
  };
  if(!plan||now-plan.at>3600000){
    let id=plan?.id;
    if(!id){
      const list=await json(BASE+'bra.1/teams?limit=100&lang=pt&region=br');
      id=list.sports?.flatMap(s=>s.leagues||[]).flatMap(l=>l.teams||[]).find(x=>/palmeiras/i.test(x.team?.displayName||''))?.team?.id;
      if(!id)throw Error('Team unavailable');
    }
    // The team fixture feed can omit a match that appears in the daily scoreboard.
    const dates=[...new Set([now-5*3600000,now,now+600000].map(time=>
      new Date(time).toISOString().slice(0,10).replaceAll('-','')))];
    const feeds=await Promise.allSettled([
      json(BASE+'all/teams/'+encodeURIComponent(id)+'/schedule?fixture=true&lang=pt&region=br'),
      ...dates.map(day=>json(BASE+'all/scoreboard?dates='+day+'&limit=200&lang=pt&region=br'))
    ]);
    const available=feeds.filter(feed=>feed.status==='fulfilled'&&Array.isArray(feed.value.events));
    if(!available.length&&!plan?.games?.length)throw Error('Schedule unavailable');
    if(available.length){
      const keep=(plan?.games||[]).filter(g=>now>=Date.parse(g.date)-600000&&now<Date.parse(g.date)+5*3600000);
      const combined=new Map(keep.map(game=>[game.id,game]));
      for(const feed of available)for(const game of parse(feed.value.events,id)){
        const previous=combined.get(game.id);
        if(!game.completed||!previous||previous.completed)combined.set(game.id,game);
      }
      // Detect schedule changes between confirmed fixtures during the hourly refresh as well.
      for(const old of plan?.games||[]){
        const game=combined.get(old.id);
        if(!game||old.state!=='pre'||game.completed||game.state==='in'||Date.parse(old.date)+5*3600000<=now)continue;
        const message=change(old,game);
        if(message?.[2]!=='schedule')continue;
        const event=old.id+'-schedule-'+Date.parse(old.date)+'-'+Date.parse(game.date)+(OFF.test(game.status)?'-off':'');
        const key='sent:'+event;
        if(await kv.get(key))continue;
        detected={matchId:old.id,kind:'schedule',at:now};
        try{
          await publish(game,event,message);
          sent={...detected,eventId:event};
          await kv.put(key,'1',{expirationTtl:604800});
        }catch(error){
          return {active:0,detected,sent,error:error.message};
        }
      }
      const next={id,at:now,games:[...combined.values()]};
      await kv.put('plan',JSON.stringify(next));
      plan=next;
    }
  }

  const active=new Map(plan.games.filter(g=>!g.completed&&now>=Date.parse(g.date)-600000&&now<Date.parse(g.date)+5*3600000).map(g=>[g.id,g]));
  if(!active.size)return {active:0,detected,sent};
  const ids=new Set(active.keys());
  const base=BASE+'all/teams/'+encodeURIComponent(plan.id)+'/schedule?lang=pt&region=br';
  let games=[];
  let resultsError;
  try{
    const results=await json(base);
    if(!Array.isArray(results.events))throw Error('Results unavailable');
    games=parse(results.events,plan.id);
  }catch(error){resultsError=error.message}
  const resolved=new Map(games.filter(g=>ids.has(g.id)).map(g=>[g.id,g]));
  // The team schedule may temporarily omit a live fixture. Its ESPN event summary uses the same event ID.
  await Promise.all([...active].map(async ([id,fixture])=>{
    if(resolved.has(id)&&resolved.get(id).state!=='pre')return;
    if(now<Date.parse(fixture.date))return;
    try{
      const data=await json(BASE+'all/summary?event='+encodeURIComponent(id)+'&lang=pt&region=br');
      const competition=data.header?.competitions?.[0];
      const [game]=parse(competition?[{...data.header,id,date:competition.date||fixture.date,competitions:[competition]}]:[],plan.id);
      if(game)resolved.set(id,game);
    }catch{ /* A failed fallback leaves the previous observation intact. */ }
  }));

  for(const [id,fixture] of active){
    const game=resolved.get(id);
    const key='match:'+id;
    const old=await kv.get(key,'json');
    if(!game){
      if(!old&&now<Date.parse(fixture.date))await kv.put(key,JSON.stringify({...fixture,observedAt:now}),{expirationTtl:604800});
      continue;
    }
    if(!shouldObserve(old,game))continue;
    const fresh=old&&now>=old.observedAt&&now-old.observedAt<=FRESH_MS;
    const message=fresh?change(old,game):null;
    const signature=message?transitionKey(old,game):null;
    // Carry a sequence across corrections so a subsequent valid goal at the same score can be alerted.
    const sequence=old?.sequence||0;
    game.sequence=sequence;
    if(message){
      const schedule=message[2]==='schedule';
      const identifier=schedule?
        id+'-schedule-'+Date.parse(old.date)+'-'+Date.parse(game.date)+(OFF.test(game.status)?'-off':''):
        id+'-'+(sequence+1)+'-'+message[2];
      const dedupKey='sent:'+identifier;
      detected={matchId:id,kind:message[2],at:now};
      try{
        if(!schedule||!await kv.get(dedupKey)){
          await publish(game,identifier,message);
          sent={...detected,eventId:identifier};
          if(schedule)await kv.put(dedupKey,'1',{expirationTtl:604800});
        }
      }catch(error){
        return {active:active.size,observed:resolved.size,detected,sent,error:error.message};
      }
      game.sequence++;
    }
    game.observedAt=now;
    if(signature)game.lastEvent=signature;
    else if(old?.lastEvent)game.lastEvent=old.lastEvent;
    await kv.put(key,JSON.stringify(game),{expirationTtl:604800});
  }
  return {active:active.size,observed:resolved.size,detected,sent,error:resolved.size?null:resultsError};
}

async function diagnostic(env){
  const access=await token(env);
  await json(FCM,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({validate_only:true,message:{topic:'hikki-palmeiras',notification:{title:'Hikki Notes',body:'Validação de configuração'}}})});
  return true;
}

export default {
  async fetch(request,env){
    const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':'*'};
    const info={service:'Hikki Notes Sports',version:4};
    if(new URL(request.url).pathname!=='/health')return Response.json(info,{headers});
    try{
      const [health,monitor]=await Promise.all([env.SPORTS_STATE.get('health','json'),env.SPORTS_STATE.get('monitor','json')]);
      return Response.json({...info,kv:true,firebase:health?.firebase??null,checkedAt:health?.at??null,monitor},{headers});
    }catch{
      return Response.json({...info,ready:false},{status:503,headers});
    }
  },
  async scheduled(event,env,ctx){
    ctx.waitUntil((async()=>{
      const now=Date.now(),kv=env.SPORTS_STATE;
      const health=await kv.get('health','json');
      if(!health||now-health.at>86400000){
        let firebase=false;
        try{firebase=await diagnostic(env)}catch{}
        await kv.put('health',JSON.stringify({firebase,at:now}));
      }
      const previous=await kv.get('monitor','json');
      let result;
      try{result=await run(env,now)}catch(error){result={error:error.message}}
      if(result.active||result.error||previous?.active||previous?.error||!previous||now-previous.at>900000){
        await kv.put('monitor',JSON.stringify({
          at:now,active:result.active??null,observed:result.observed??null,
          lastDetected:result.detected||previous?.lastDetected||null,lastAccepted:result.sent||previous?.lastAccepted||null,
          error:result.error&&/^HTTP \d+$/.test(result.error)?result.error:result.error?'Falha na consulta ou envio':null
        }));
      }
    })().catch(e=>console.error('Sports monitor failed:',e.message)));
  }
};

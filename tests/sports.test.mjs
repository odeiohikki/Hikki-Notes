import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const source=read('../cloudflare/sports-worker.js');
function worker(fetch=globalThis.fetch){
  return new Function('fetch',source.replace('export default','const worker=')+
    ';token=async()=>"fake-oauth";return {change,parse,shouldObserve,payload,transitionKey,run,worker}')(fetch);
}
const {change,parse,shouldObserve,payload,transitionKey}=worker();
const pre={id:'7',home:'Palmeiras',away:'Teste',teamHome:true,h:0,a:0,state:'pre',completed:false};
const live={...pre,state:'in',period:1,clock:20};
const goal={...live,h:1,clock:21};
const interval={...goal,status:'STATUS_HALFTIME',clock:45};
const second={...goal,period:2,clock:46};
const final={...second,state:'post',completed:true};
const fixture=(date,type={name:'STATUS_SCHEDULED',state:'pre'},h=0,a=0)=>({
  id:'7',date,competitions:[{competitors:[
    {homeAway:'home',team:{id:'1',name:'Palmeiras'},score:{value:h}},
    {homeAway:'away',team:{id:'2',name:'Teste'},score:a}
  ],status:{type}}]
});

test('ESPN fixture identity, scores and missing data',()=>{
  assert.deepEqual(parse([],1),[]);
  assert.deepEqual(parse([fixture('invalid')],1),[]);
  assert.deepEqual(parse([fixture('2026-12-06T18:00:00Z')],999),[]);
  const [game]=parse([fixture('2026-12-06T18:00:00Z',undefined,3,'')],1);
  assert.equal(game.teamHome,true);
  assert.equal(game.h,3);
  assert.equal(game.a,null);
});

test('fresh transitions, corrections, intervals and final result',()=>{
  const cases=[
    [null,live,null],[pre,live,'start'],[live,goal,'goals'],
    [live,{...live,a:1},'opponent'],[goal,live,'correction'],
    [goal,interval,'interval'],[interval,second,'second'],[second,final,'end'],
    [live,{...live,completed:true,status:'STATUS_CANCELED'},null],
    [live,live,null],[live,{...live,h:null},null],[live,{...live,h:3},null],
    [pre,{...live,h:null,a:null},'start'],
    [{...pre,date:'2026-12-06'},{...pre,date:'2026-12-07'},'schedule']
  ];
  for(const [a,b,expected] of cases)assert.equal(change(a,b)?.[2]??null,expected);
  assert.match(change(second,final)[0],/vitória/);
  assert.match(change(second,{...final,a:1})[0],/empate/);
  assert.match(change(second,{...final,teamHome:false})[0],/derrota/);
  assert.notEqual(transitionKey(live,goal),transitionKey(live,{...live,a:1}));
  assert.equal(shouldObserve(second,interval),false);
  assert.equal(shouldObserve(goal,pre),false);
  assert.equal(shouldObserve(goal,{...goal,clock:7}),false);
});

test('FCM display payload and existing Android resources',()=>{
  const {message}=payload(goal,'7-1-goals',change(live,goal));
  assert.equal(message.topic,'hikki-palmeiras-goals');
  assert.deepEqual(message.data,{matchId:'7',kind:'goals',eventId:'7-1-goals'});
  assert.equal(message.android.notification.channel_id,'hikki_sports');
  assert.equal(message.android.notification.tag,message.data.eventId);
  for(const icon of ['general','reminder','study','diary','sports']){
    assert.match(read('../native/notification-icons/ic_stat_'+icon+'.xml'),/android:fillColor="#FFFFFFFF"/);
  }
  assert.equal(message.android.notification.icon,'ic_stat_sports');
  const dataOnly=payload(goal,'7-1-goals',change(live,goal),true).message;
  assert.equal(dataOnly.notification,undefined);
  assert.equal(dataOnly.data.eventId,message.data.eventId);
  assert.equal(dataOnly.data.title,message.notification.title);
  assert.equal(dataOnly.android.priority,'high');
});

test('cron seeds from fixture, tolerates missing results, retries and suppresses stale replay',async()=>{
  const kickoff=Date.parse('2026-12-06T18:00:00Z');
  const date=new Date(kickoff).toISOString();
  const start=fixture(date,{name:'STATUS_IN_PROGRESS',state:'in'});
  let events=[],summary=null,accept=true;
  const sent=[];
  const state=new Map([['plan',{at:kickoff-60_000,id:'1',games:parse([fixture(date)],1)}]]);
  const kv={get:async(key)=>state.get(key),put:async(key,value)=>state.set(key,JSON.parse(value))};
  const mock=worker(async(url,opts)=>{
    if(url.includes('fcm.googleapis')){
      sent.push(JSON.parse(opts.body).message);
      return Response.json({}, {status:accept?200:503});
    }
    if(url.includes('/summary'))return Response.json(summary||{});
    return Response.json({events});
  });
  await mock.run({SPORTS_STATE:kv},kickoff-60_000);
  assert.equal(state.get('match:7').state,'pre');
  summary={header:{competitions:start.competitions}};
  accept=false;
  const failed=await mock.run({SPORTS_STATE:kv},kickoff);
  assert.equal(failed.detected.kind,'start');
  assert.equal(failed.sent,null);
  assert.equal(state.get('match:7').state,'pre');
  accept=true;
  const success=await mock.run({SPORTS_STATE:kv},kickoff+60_000);
  assert.equal(success.sent.kind,'start');
  assert.equal(sent[0].data.eventId,sent[1].data.eventId);
  await mock.run({SPORTS_STATE:kv},kickoff+120_000);
  assert.equal(sent.length,2);
  events=[fixture(date,{name:'STATUS_IN_PROGRESS',state:'in'},2,1)];
  await mock.run({SPORTS_STATE:kv},kickoff+600_000);
  assert.equal(sent.length,2);
  assert.equal(state.get('match:7').h,2);
});

test('scheduled Worker discovers an ESPN match omitted by the fixture feed',async()=>{
  const now=Date.now();
  const date=new Date(now+120000).toISOString();
  const data=new Map([['plan',{at:now-7200000,id:'1',games:[]}]]);
  const kv={get:async key=>data.get(key),put:async(key,value)=>data.set(key,JSON.parse(value))};
  const requests=[];
  const mock=worker(async(url,options)=>{
    if(url.includes('fcm.googleapis')){
      requests.push(JSON.parse(options.body));
      return Response.json({});
    }
    return Response.json({events:url.includes('/scoreboard')?[fixture(date)]:[]});
  });
  const pending=[];
  await mock.worker.scheduled({}, {SPORTS_STATE:kv},{waitUntil:promise=>pending.push(promise)});
  await Promise.all(pending);
  assert.equal(data.get('plan').games[0].id,'7');
  assert.equal(data.get('match:7').state,'pre');
  assert.equal(data.get('monitor').active,1);
  assert.equal(data.get('monitor').lastAccepted,null);
  assert.deepEqual(requests.map(request=>request.validate_only),[true]);
  const health=await mock.worker.fetch(new Request('https://example.test/health'),{SPORTS_STATE:kv});
  assert.equal((await health.json()).firebase,true);
});

test('hourly fixture refresh reports a confirmed reschedule once outside the live window',async()=>{
  const now=Date.parse('2026-12-06T12:00:00Z');
  const before=fixture('2026-12-10T18:00:00Z');
  const after=fixture('2026-12-11T19:00:00Z');
  const state=new Map([['plan',{id:'1',at:now-7200000,games:parse([before],1)}]]);
  const kv={get:async key=>state.get(key),put:async(key,value)=>state.set(key,JSON.parse(value))};
  const sends=[];
  const mock=worker(async(url,options)=>{
    if(url.includes('fcm.googleapis')){
      sends.push(JSON.parse(options.body).message);
      return Response.json({});
    }
    return Response.json({events:[after]});
  });
  const first=await mock.run({SPORTS_STATE:kv,SPORTS_DATA_ONLY:'1'},now);
  assert.equal(first.sent.kind,'schedule');
  assert.equal(first.active,0);
  await mock.run({SPORTS_STATE:kv,SPORTS_DATA_ONLY:'1'},now+7200000);
  assert.equal(sends.length,1);
  assert.equal(sends[0].topic,'hikki-palmeiras-schedule');
  assert.equal(sends[0].data.matchId,'7');
});

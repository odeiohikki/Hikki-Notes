import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../cloudflare/sports-worker.js',import.meta.url),'utf8');
const {change,parse,transitionKey}=new Function(source.replace('export default','const worker=')+';return {change,parse,transitionKey}')();
const pre={home:'Palmeiras',away:'Teste',h:0,a:0,state:'pre',completed:false};
const live={...pre,state:'in'};
const cases=[
[null,live,null],[pre,live,'Começou a partida'],[live,{...live,h:1},'Gol!'],[live,{...live,a:1},'Gol!'],[{...live,h:1},live,'Placar corrigido'],[live,{...live,state:'post',completed:true},'Fim de partida'],[live,{...live,completed:true,status:'STATUS_CANCELED'},null],[live,live,null],[live,{...live,h:null},null],[pre,{...live,h:null,a:null},'Começou a partida']];
for(const [a,b,expected] of cases)assert.equal(change(a,b)?.[0]??null,expected);
assert.deepEqual(parse([],1),[]);
assert.deepEqual(parse([{id:'bad',date:'invalid'}],1),[]);
assert.notEqual(transitionKey(live,{...live,h:1}),transitionKey(live,{...live,a:1}));
assert.equal(transitionKey(live,{...live,h:1}),transitionKey({...live,lastEvent:'x'},{...live,h:1}));
console.log('14 sports regression checks passed');

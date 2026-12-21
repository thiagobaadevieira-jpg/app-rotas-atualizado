import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {createHash as sha256} from 'node:crypto';
import {createTimingHandler,parseTiming} from '../supabase/functions/route-timing/handler.ts';
const require=createRequire(import.meta.url);
const {PGlite}=require(join(process.env.ROTA_TEST_MODULES??'.','@electric-sql','pglite'));
const db=new PGlite();
const run=(q)=>db.exec(q);
const as=async(role,profile='')=>{
  await run('reset role');
  await db.query("select set_config('request.jwt.claim.role',$1,false),set_config('test.profile_role',$2,false)",[role,profile]);
  await run('set role '+role);
};
try{
 await run(`create role anon;create role authenticated;create role service_role bypassrls;
  create schema auth;create schema app_private;
  create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
  create function app_private."current_role"() returns text language sql stable as $$ select current_setting('test.profile_role',true) $$;
  grant usage on schema auth to authenticated,service_role;
  create table public.routes(id text primary key, created_at timestamptz not null, status text not null,nome text not null);
  create table public.route_stops(stop_id text primary key,route_id text references public.routes(id) on delete cascade,status text not null,updated_at timestamptz,nome text not null,sort_order integer not null);
  grant select on public.routes,public.route_stops to authenticated,service_role;
  create publication supabase_realtime;
  insert into public.routes values ('route-a','2026-12-21T12:00:00Z','planejada','Rota 21/12'),('route-b','2026-12-21T13:00:00Z','em_andamento','Rota 21/12 parte 2'),('route-c','2026-12-22T14:00:00Z','planejada','Rota 22/12');
  insert into public.route_stops values ('stop-a','route-a','pendente',null,'Posto',0),('stop-b','route-b','pendente',null,'Outro',0),
    ('stop-c','route-a','pendente',null,'Only Stone',1),('stop-d','route-a','nao_entregue',null,'Cancelada',2);`);
 for(const name of ['20261221121800_route_timing.sql','20261221124500_automatic_route_timing.sql']){
   await run(readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
 }
 const token='a'.repeat(64), rotated='b'.repeat(64);
 const digest=(s)=>sha256('sha256').update(s).digest('hex');
 await as('authenticated','driver');
 await assert.rejects(()=>db.query('select public.set_route_timing_token($1)',[digest(token)]),/Apenas administradores/);
 await as('authenticated','admin');
 await assert.rejects(()=>db.query('select public.import_route_timing($1,$2,$3)',['route-a','11:16','[]']),/permission denied/);
 await db.query('select public.set_route_timing_token($1)',[digest(token)]);
 await assert.rejects(()=>db.query('select public.check_route_timing_token($1)',[digest(token)]),/permission denied/);
 const rpc=async(q,params)=>{
   await as('service_role');
   try{return {data:(await db.query(q,params)).rows[0].value};}
   catch(e){return {errorCode:e.code,data:null};}
   finally{await run('reset role');}
 };
 const now=Date.now();
 const handler=createTimingHandler({now:()=>now,
    authorize:async(hash)=>(await rpc('select public.check_route_timing_token($1) value',[hash])).data===true,
    lookup:(id,date)=>rpc('select public.lookup_route_timing($1,$2) value',[id,date]),
    apply:(p)=>rpc('select public.apply_route_timing($1,$2,$3,$4) value',[p.p_route_id,p.p_calculated_at,p.p_return===null?null:JSON.stringify(p.p_return),JSON.stringify(p.p_stops)])});
 const get=(path,secret=token)=>handler(new Request('http://localhost/functions/v1/route-timing'+path,{headers:{Authorization:'Bearer '+secret}}));
 const send=(payload,secret=token)=>handler(new Request('http://localhost/functions/v1/route-timing',{method:'POST',headers:{Authorization:'Bearer '+secret},body:JSON.stringify(payload)}));
 assert.equal((await get('?data=2026-12-21','f'.repeat(64))).status,401);
 assert.equal((await get('?data=2026-02-30')).status,400);
 assert.equal((await get('?route_id=unavailable')).status,404);
 assert.equal((await (await get('?data=2026-12-21')).json()).resultado.selecione_route_id,true);
 assert.equal((await (await get('?data=2026-12-22')).json()).resultado.rota.route_id,'route-c');
 const rpcMessage=(m,params={},id=1)=>send({jsonrpc:'2.0',method:m,params,id});
 const init=await (await rpcMessage('initialize',{protocolVersion:'2025-11-25'})).json();
 assert.equal(init.result.protocolVersion,'2025-11-25');
 const toolList=await (await rpcMessage('tools/list')).json();
 assert.deepEqual(toolList.result.tools.map(x=>x.name),['consultar_rota_para_horarios','enviar_horarios_da_rota']);
 const lookupResponse=await (await rpcMessage('tools/call',{name:'consultar_rota_para_horarios',arguments:{route_id:'route-a'}})).json();
 const found=lookupResponse.result.structuredContent.resultado;
 assert.deepEqual(found.paradas.map(s=>s.stop_id),['stop-a','stop-c']);
 const st=(h)=>'2026-12-21T'+h+':00-03:00';
 const event={route_id:found.rota.route_id,calculated_at:new Date(now).toISOString(),
  retorno:{planned_at:st('11:16'),predicted_at:st('11:16')},
  paradas:[{stop_id:found.paradas[0].stop_id,planned_at:st('08:42'),predicted_at:st('08:42')},
           {stop_id:found.paradas[1].stop_id,planned_at:st('09:23'),predicted_at:st('09:23')}]};
 const initial=await send(event);assert.equal(initial.status,200,await initial.clone().text());
 const calc={...event,calculated_at:new Date(now+500).toISOString(),retorno:{predicted_at:st('11:21')},
   paradas:[{stop_id:'stop-a',predicted_at:st('08:37')},{stop_id:'stop-c',predicted_at:st('09:28')}]};
 assert.equal((await send({...calc,paradas:[{stop_id:'stop-b',predicted_at:st('08:44')}]})).status,422);
 const sentByBot=await (await rpcMessage('tools/call',{name:'enviar_horarios_da_rota',arguments:calc})).json();
 assert.equal(sentByBot.result.structuredContent.ok,true);
 const allStops=(await db.query("select stop_id,extract(epoch from predicted_at-planned_at)/60 as delta from public.route_stop_timing order by stop_id")).rows;
 assert.deepEqual(allStops.map(x=>Number(x.delta)),[-5,5]);
 assert.equal(Number((await db.query('select extract(epoch from predicted_return_at-planned_return_at)/60 as delta from public.route_timing')).rows[0].delta),5);
 for(const e of [event,calc])assert.deepEqual((await (await send(e)).json()).resultado,{return_applied:false,stops_applied:0});
 await run("update public.route_stops set status='concluida',updated_at='2026-12-21T11:45:00Z' where stop_id='stop-a'");
 const actual=(await db.query("select extract(epoch from actual_at-planned_at)/60 as delta from public.route_stop_timing where stop_id='stop-a'")).rows[0];
 assert.equal(Number(actual.delta),3);
 assert.equal(parseTiming({...event,retorno:{planned_at:'11:16 (11:31)',predicted_at:st('11:16')}},now),undefined);
 await as('authenticated','admin');
 await db.query('select public.set_route_timing_token($1)',[digest(rotated)]);
 assert.equal((await get('?route_id=route-a')).status,401);
 assert.equal((await get('?route_id=route-a',rotated)).status,200);
 console.log('PASS: authenticated lookup, ambiguous date, route/stop IDs, first plan, recalc +5/-5, return +5, stale/duplicate, actual, token rotation, disabled manual path.');
}finally{await db.close();}

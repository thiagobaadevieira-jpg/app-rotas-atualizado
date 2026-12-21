import {handleMcp} from './mcp.ts';

export interface Forecast {
  planned_at?: string;
  predicted_at: string;
}
export interface TimingUpdate {
  p_route_id: string;
  p_calculated_at: string;
  p_return: Forecast | null;
  p_stops: Array<Forecast & {stop_id: string}>;
}
export interface ExecutionStop {
  stop_id: string;
  arrived_at: string | null;
  departed_at: string | null;
}
export interface ExecutionTimingUpdate {
  p_route_id: string;
  p_calculated_at: string;
  p_departed_company_at: string | null;
  p_arrived_company_at: string | null;
  p_finished_at: string | null;
  p_stops: ExecutionStop[];
}
type Result = {data: unknown; errorCode?: string};
const dateRegex=/^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const object=(v:unknown): v is Record<string,unknown>=>Boolean(v && typeof v==='object' && !Array.isArray(v));
function timestamp(v:unknown): v is string {
  if(typeof v !== 'string' || !Number.isFinite(Date.parse(v)))return false;
  const m= v.match(dateRegex);
  if(!m)return false;
  const day=new Date(m[1]+'-'+m[2]+'-'+m[3]+'T00:00:00Z');
  return day.getUTCFullYear()>=2000 && day.toISOString().slice(0,10)===v.slice(0,10);
}
function id(v:unknown): v is string {return typeof v==='string' && /^[A-Za-z0-9_-]{1,200}$/.test(v);}
function forecast(v:unknown): Forecast|undefined {
  if(!object(v) || !timestamp(v.predicted_at) || (v.planned_at!=null && !timestamp(v.planned_at)))return;
  return v.planned_at ? {predicted_at:v.predicted_at,planned_at:v.planned_at as string} : {predicted_at:v.predicted_at};
}
export function parseTiming(v:unknown,now:number): TimingUpdate|undefined {
  if(!object(v)||!id(v.route_id)||!timestamp(v.calculated_at)||Date.parse(v.calculated_at)>now+300000)return;
  const retorno=v.retorno==null ? null : forecast(v.retorno);
  if(retorno===undefined)return;
  const list=v.paradas??[];
  if(!Array.isArray(list)||list.length>300||(!retorno&&!list.length))return;
  const seen=new Set<string>();
  const stops:TimingUpdate['p_stops']=[];
  for(const item of list){
    if(!object(item)||!id(item.stop_id)||seen.has(item.stop_id))return;
    const f=forecast(item);
    if(!f)return;
    seen.add(item.stop_id);
    stops.push({...f,stop_id:item.stop_id});
  }
  return {p_route_id:v.route_id,p_calculated_at:v.calculated_at,p_return:retorno,p_stops:stops};
}
function optionalTimestamp(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return timestamp(value) ? value : undefined;
}
export function parseExecutionTiming(v: unknown, now: number): ExecutionTimingUpdate | undefined {
  if (!object(v) || !id(v.route_id) || !timestamp(v.calculated_at) || Date.parse(v.calculated_at) > now + 300000) return;
  const departed = optionalTimestamp(v.saida_empresa_at);
  const arrived = optionalTimestamp(v.chegada_empresa_at);
  const finished = optionalTimestamp(v.finalizada_at);
  if ((v.saida_empresa_at !== undefined && departed === undefined) ||
      (v.chegada_empresa_at !== undefined && arrived === undefined) ||
      (v.finalizada_at !== undefined && finished === undefined)) return;
  const list = v.paradas ?? [];
  if (!Array.isArray(list) || list.length > 300) return;
  const seen = new Set<string>();
  const stops: ExecutionStop[] = [];
  for (const item of list) {
    if (!object(item) || !id(item.stop_id) || seen.has(item.stop_id)) return;
    const stopArrived = optionalTimestamp(item.chegada_at);
    const stopDeparted = optionalTimestamp(item.saida_at);
    if ((item.chegada_at !== undefined && stopArrived === undefined) ||
        (item.saida_at !== undefined && stopDeparted === undefined) ||
        (stopArrived === undefined && stopDeparted === undefined) ||
        (stopArrived === null && stopDeparted === null)) return;
    seen.add(item.stop_id);
    stops.push({stop_id: item.stop_id, arrived_at: stopArrived ?? null, departed_at: stopDeparted ?? null});
  }
  const hasRouteTime = departed != null || arrived != null || finished != null;
  if (!hasRouteTime && stops.length === 0) return;
  return {
    p_route_id: v.route_id,
    p_calculated_at: v.calculated_at,
    p_departed_company_at: departed ?? null,
    p_arrived_company_at: arrived ?? null,
    p_finished_at: finished ?? null,
    p_stops: stops,
  };
}
function reply(body:Record<string,unknown>,status=200){
  return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
}
async function tokenHash(token:string) {
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
  return Array.from(bytes,(b)=>b.toString(16).padStart(2,'0')).join('');
}
async function readJson(req:Request){
  if(!req.body)throw new Error('empty');
  const reader=req.body.getReader();
  const decode=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  try{
    while(true){
      const item=await reader.read();
      if(item.done)break;
      size+=item.value.byteLength;
      if(size>200000){await reader.cancel();throw new Error('limit');}
      body+=decode.decode(item.value,{stream:true});
    }
    return JSON.parse(body+decode.decode());
  }finally{reader.releaseLock();}
}
export function createTimingHandler({authorize,apply,applyExecution,lookup,now=Date.now}:{
  authorize?:(hash:string)=>Promise<boolean>;
  apply?:(payload:TimingUpdate)=>Promise<Result>;
  applyExecution?:(payload:ExecutionTimingUpdate)=>Promise<Result>;
  lookup?:(routeId:string|null,date:string|null)=>Promise<Result>;
  now?:()=>number;
}){
  return async(req:Request)=>{
    if(req.method!=='POST' && req.method!=='GET')return reply({ok:false,error:'Use GET ou POST.'},405);
    if(!authorize || (!apply && !applyExecution))return reply({ok:false,error:'Retorno de horários não configurado.'},503);
    const auth=req.headers.get('authorization');
    if(!auth || !/^Bearer [a-f0-9]{64}$/.test(auth))return reply({ok:false,error:'Não autorizado.'},401);
    try{
      if(!await authorize(await tokenHash(auth.slice(7))))return reply({ok:false,error:'Não autorizado.'},401);
    }catch{return reply({ok:false,error:'Verificação do webhook indisponível.'},503);}

    async function lookupResult(routeId:string|null,date:string|null){
      if(!lookup)return reply({ok:false,error:'Consulta indisponível.'},503);
      if ((routeId && date) || (routeId && !id(routeId)) || (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !timestamp(date+'T00:00:00Z'))) || (!routeId&&!date)) {
        return reply({ok:false,error:'Informe route_id ou data (YYYY-MM-DD).'},400);
      }
      try{
        const result=await lookup(routeId,date);
        if(result.errorCode)return reply({ok:false,error:'Não foi possível consultar a rota.'},500);
        if(routeId && object(result.data) && result.data.rota===null)return reply({ok:false,error:'Rota aberta não encontrada.'},404);
        return reply({ok:true,resultado:result.data});
      }catch{return reply({ok:false,error:'Não foi possível consultar a rota.'},500);}
    }
    async function updateResult(body:unknown){
      const forecastUpdate = parseTiming(body,now());
      const executionUpdate = parseExecutionTiming(body,now());
      if(!forecastUpdate && !executionUpdate)return reply({ok:false,error:'Informe rota, horário do cálculo e previsões ou horários reais com fuso horário.'},400);
      try{
        const resultado: Record<string, unknown> = {};
        if (forecastUpdate) {
          if (!apply) return reply({ok:false,error:'Previsões não configuradas.'},503);
          const result = await apply(forecastUpdate);
          if(result.errorCode==='P0002')return reply({ok:false,error:'Rota aberta não encontrada.'},404);
          if(result.errorCode==='22023')return reply({ok:false,error:'Parada inválida ou horário de referência ausente.'},422);
          if(result.errorCode)return reply({ok:false,error:'Não foi possível registrar os horários.'},500);
          resultado.previsoes = result.data;
        }
        if (executionUpdate) {
          if (!applyExecution) return reply({ok:false,error:'Horários reais não configurados.'},503);
          const result = await applyExecution(executionUpdate);
          if(result.errorCode==='P0002')return reply({ok:false,error:'Rota aberta não encontrada.'},404);
          if(result.errorCode==='22023')return reply({ok:false,error:'Parada inválida ou horário de referência ausente.'},422);
          if(result.errorCode)return reply({ok:false,error:'Não foi possível registrar os horários.'},500);
          resultado.operacao = result.data;
        }
        return reply({ok:true,resultado:forecastUpdate && !executionUpdate ? resultado.previsoes : executionUpdate && !forecastUpdate ? resultado.operacao : resultado});
      }catch{return reply({ok:false,error:'Não foi possível registrar os horários.'},500);}
    }
    if(req.method==='GET'){
      const q=new URL(req.url).searchParams;
      if(!q.has('route_id')&&!q.has('data'))return reply({ok:false,error:'Streaming indisponível. Use POST ou GET com um filtro.'},405);
      return lookupResult(q.get('route_id'),q.get('data'));
    }
    let body:unknown;
    try{body=await readJson(req);}catch{return reply({ok:false,error:'JSON inválido ou acima do limite.'},400);}
    if (object(body) && body.jsonrpc==='2.0') {
      const origin=req.headers.get('origin');
      const permittedOrigins=['https://grok.com','https://www.grok.com','https://x.ai','https://www.x.ai'];
      if(origin && !permittedOrigins.includes(origin))return reply({ok:false,error:'Origem não autorizada.'},403);
      return handleMcp(body,(target,args)=>target==='lookup'
        ? lookupResult(typeof args.route_id==='string'?args.route_id:null,typeof args.data==='string'?args.data:null)
        : updateResult(args));
    }
    return updateResult(body);
  };
}

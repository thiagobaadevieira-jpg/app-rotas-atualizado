const schemaTime={type:'string',description:'ISO 8601 com fuso, sem o horário entre parênteses. Ex.: 2026-12-21T08:42:00-03:00'};
const forecast={planned_at:schemaTime,predicted_at:schemaTime};
const tools=[{
  name:'consultar_rota_para_horarios',
  description:'Consulta os IDs da rota e das paradas pendentes no app. Use route_id quando conhecido. Pela data, se houver mais de uma rota, selecione a certa antes de enviar horários.',
  inputSchema:{type:'object',additionalProperties:false,properties:{route_id:{type:'string'},data:{type:'string',description:'YYYY-MM-DD em São Paulo'}},oneOf:[{required:['route_id']},{required:['data']}]},
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}
},{
  name:'enviar_horarios_da_rota',
  description:'Envia previsões e/ou horários reais ao app. Para horários reais, use saida_empresa_at, chegada_at e saida_at em cada parada, chegada_empresa_at e finalizada_at. Todos devem estar em ISO 8601 com fuso; não use a margem entre parênteses.',
  inputSchema:{type:'object',additionalProperties:false,required:['route_id','calculated_at'],
    properties:{route_id:{type:'string'},calculated_at:schemaTime,
      saida_empresa_at:schemaTime,chegada_empresa_at:schemaTime,finalizada_at:schemaTime,
      retorno:{type:'object',additionalProperties:false,required:['predicted_at'],properties:forecast},
      paradas:{type:'array',maxItems:300,items:{type:'object',additionalProperties:false,required:['stop_id'],properties:{stop_id:{type:'string'},...forecast,chegada_at:schemaTime,saida_at:schemaTime}}}
    }},
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}
}];
type Obj=Record<string,unknown>;
function isObject(value:unknown):value is Obj{return value!==null&&typeof value==='object'&&!Array.isArray(value);}
const versions=['2025-11-25','2025-06-18','2025-03-26'];
function json(payload:Obj,status=200){
  return new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
}

export async function handleMcp(req:Obj,invoke:(target:'lookup'|'apply',args:Obj)=>Promise<Response>){
  const id=typeof req.id==='number'||typeof req.id==='string'?req.id:null;
  const error=(code:number,message:string)=>json({jsonrpc:'2.0',id,error:{code,message}});
  const result=(data:Obj)=>json({jsonrpc:'2.0',id,result:data});
  if(req.jsonrpc!=='2.0'||typeof req.method!=='string')return error(-32600,'Pedido JSON-RPC inválido.');
  if(req.method.startsWith('notifications/')&&!('id'in req))return new Response(null,{status:202});
  if(id===null)return error(-32600,'Pedido sem ID.');
  const params=isObject(req.params)?req.params:{};
  switch(req.method){
    case 'initialize':return result({protocolVersion:versions.includes(String(params.protocolVersion))?params.protocolVersion:versions[0],
      capabilities:{tools:{}},serverInfo:{name:'rota-italik-horarios',version:'1.0.0'}});
    case 'ping':return result({});
    case 'tools/list':return result({tools});
    case 'tools/call':{
      if(!isObject(params.arguments))return error(-32602,'Informe os argumentos.');
      const target=params.name==='consultar_rota_para_horarios'?'lookup':
        params.name==='enviar_horarios_da_rota'?'apply':null;
      if(!target)return error(-32602,'Ferramenta desconhecida.');
      const res=await invoke(target,params.arguments);
      const data=await res.json();
      return result({content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data,...(!res.ok?{isError:true}:{})});
    }
    default:return error(-32601,'Método indisponível.');
  }
}

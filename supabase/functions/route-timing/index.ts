import {createClient} from 'npm:@supabase/supabase-js@2.105.4';
import {createTimingHandler} from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')?.trim();
const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
let secretKey: string | undefined;
if (!legacyKey) {
  try {secretKey=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')??'{}').default;} catch { /* unavailable */ }
}
const key=legacyKey||secretKey;
const db = url && key ? createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}) : null;

Deno.serve(createTimingHandler({
  authorize: db ? async(hash) => {
    const {data,error}=await db.rpc('check_route_timing_token',{p_token_hash:hash});
    if(error)throw new Error('Credential check unavailable');
    return data===true;
  } : undefined,
  lookup: db ? async (routeId,date) => {
    const {data,error}=await db.rpc('lookup_route_timing',{p_route_id:routeId,p_route_date:date});
    return {data,errorCode:error?.code};
  } : undefined,
  apply: db ? async(payload) => {
    const {data,error}=await db.rpc('apply_route_timing',payload);
    return {data,errorCode:error?.code};
  } : undefined,
  applyExecution: db ? async(payload) => {
    const {data,error}=await db.rpc('apply_route_execution_timing',payload);
    return {data,errorCode:error?.code};
  } : undefined,
}));

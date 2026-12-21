import {useId,useRef,useState} from 'react';
import {supabase} from '../lib/supabase.ts';

const project = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/,'');
const endpoint = project ? project + '/functions/v1/route-timing' : null;
const hex = (bytes: Uint8Array) => Array.from(bytes, v => v.toString(16).padStart(2,'0')).join('');

export function RouteTimingSetup() {
  const id = useId();
  const busy = useRef(false);
  const [confirm,setConfirm] = useState(false);
  const [saving,setSaving] = useState(false);
  const [raw,setRaw] = useState('');
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');

  async function copy(value: string, label: string) {
    setNotice('');setError('');
    try {await navigator.clipboard.writeText(value);setNotice(label+' copiado.');}
    catch {setError('Não foi possível copiar. Selecione e copie o texto.');}
  }

  async function generate() {
    if (!confirm || busy.current || !supabase) return;
    busy.current=true;setSaving(true);setError('');setNotice('');
    try {
      const token=hex(crypto.getRandomValues(new Uint8Array(32)));
      const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
      const {error}=await supabase.rpc('set_route_timing_token',{p_token_hash:digest});
      if (error) throw error;
      setRaw(token);setConfirm(false);
      setNotice('Chave salva. Copie antes de fechar.');
    } catch {
      setError('Não foi possível salvar a chave. Confira a conexão e tente novamente.');
    } finally {busy.current=false;setSaving(false);}
  }

  return <section aria-labelledby={id} className="mt-6 space-y-3 border-t border-[#283129] pt-5">
    <div>
      <h3 id={id} className="text-sm font-bold text-[#f3f5f2]">Horários do bot</h3>
      <p className="mt-1 text-xs text-[#9aa59c]">Configure o bot para enviar os horários por webhook. As previsões aparecem em Hoje, Rotas e nas paradas.</p>
    </div>
    {endpoint && <div className="space-y-1.5">
      <label htmlFor={id+'-url'} className="block text-xs font-semibold">URL do webhook</label>
      <div className="flex items-center gap-2">
        <input id={id+'-url'} readOnly value={endpoint} className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-[#29332a] bg-[#0d100e] px-2 text-base" />
        <button type="button" onClick={()=>void copy(endpoint,'Endereço')} className="min-h-[42px] shrink-0 rounded-lg border border-[#456045] px-3 text-xs font-bold">Copiar URL</button>
      </div>
    </div>}
    {confirm ? <div className="space-y-2">
      <p className="text-xs text-amber-200">Gerar uma nova chave invalida a antiga. Você precisará atualizar o bot.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={saving} onClick={()=>void generate()} className="min-h-[42px] rounded-lg bg-[#baff27] px-3 text-xs font-bold text-[#0d100e] disabled:opacity-50">{saving?'Salvando...':'Gerar e salvar chave'}</button>
        <button type="button" disabled={saving} onClick={()=>setConfirm(false)} className="min-h-[42px] rounded-lg border border-[#456045] px-3 text-xs">Cancelar</button>
      </div>
    </div> : endpoint && <button type="button" disabled={saving} onClick={()=>{setConfirm(true);setNotice('');setError('');}} className="min-h-[42px] rounded-lg border border-[#456045] px-3 text-xs font-bold">Gerar chave do webhook</button>}
    {raw && <div className="space-y-1.5">
      <label htmlFor={id+'-token'} className="block text-xs font-semibold">Chave do webhook</label>
      <div className="flex items-center gap-2">
        <input id={id+'-token'} readOnly value={raw} autoComplete="off" spellCheck={false} className="min-h-[42px] min-w-0 flex-1 rounded-lg border border-[#29332a] bg-[#0d100e] px-2 text-base" />
        <button type="button" onClick={()=>void copy(raw,'Chave')} className="min-h-[42px] shrink-0 rounded-lg border border-[#456045] px-3 text-xs font-bold">Copiar chave</button>
      </div>
      <p className="text-xs text-[#9aa59c]">Use esta chave no bot. Ela não será exibida novamente ao fechar.</p>
    </div>}
    {notice && <p role="status" className="text-xs text-green-300">{notice}</p>}
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
  </section>;
}

import {useEffect, useId, useRef, useState} from 'react';
import {supabase} from '../lib/supabase.ts';
import {parseRouteTiming} from '../lib/parseRouteTiming.ts';
import type {RoutePlan} from '../types.ts';

export function TimingImport({route, onSaved}: {route: RoutePlan; onSaved: () => Promise<void>}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open,setOpen] = useState(false);
  const [text,setText] = useState('');
  const [previewed,setPreviewed] = useState(false);
  const [accepted,setAccepted] = useState(false);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');
  const result = previewed ? parseRouteTiming(text,route) : null;
  const count = result ? result.stops.length + Number(result.returnTime !== null) : 0;
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  },[open]);
  async function save() {
    if (!result || !count || (result.issues.length && !accepted) || saving || !supabase) return;
    if (!navigator.onLine) {setError('Conecte-se à internet para salvar os horários.'); return;}
    setSaving(true);setError('');
    try {
      const {error} = await supabase.rpc('import_route_timing',{
        p_route_id:route.id,p_return_time:result.returnTime,
        p_stops:result.stops.map(({stop_id,time}) => ({stop_id,time})),
      });
      if (error) throw error;
    } catch (cause) {
      setError(cause && typeof cause === 'object' && 'message' in cause ? String(cause.message) : 'Não foi possível salvar os horários.');
      setSaving(false);
      return;
    }
    setSuccess('Horários importados.');
    setOpen(false);
    try {await onSaved();} catch {setSuccess('Horários importados. Reabra a tela para atualizar os indicadores.');}
    finally {setSaving(false);}
  }
  if(route.status==='finalizada') return null;
  return (
    <div className="min-w-0 space-y-1">
      <button type="button" disabled={saving} className="min-h-10 rounded-lg border border-[#456045] px-3 text-xs font-semibold text-[#c8e7c8] hover:bg-[#233623]"
        onClick={() => {setText('');setPreviewed(false);setAccepted(false);setError('');setSuccess('');setOpen(true);}}>
        Importar horários do bot
      </button>
      {success && <p role="status" className="text-xs text-green-300">{success}</p>}
      <dialog ref={ref} aria-labelledby={id} onCancel={(event) => {event.preventDefault();if (!saving) setOpen(false);}}
        className="m-auto max-h-[88dvh] w-[min(92vw,34rem)] overflow-auto rounded-2xl border border-[#394539] bg-[#151a16] p-4 text-[#f3f5f2] backdrop:bg-black/70">
        <h2 id={id} className="text-base font-bold">Importar horários do bot</h2>
        <p className="mt-1 text-xs text-[#bdc7bd]">{route.nome}. Cole a lista do Grok. Só o primeiro horário de cada linha será usado.</p>
        <label className="mt-3 block text-xs font-semibold" htmlFor={id+'-text'}>Horários do bot</label>
        <textarea id={id+'-text'} maxLength={15000} rows={6} value={text} disabled={saving}
          onChange={(e)=>{setText(e.target.value);setPreviewed(false);setAccepted(false);setError('');}}
          className="mt-1 w-full rounded-lg border border-[#394539] bg-[#0d100e] p-2 text-base"
          placeholder={'Cliente: 08:42 (08:57)\nChegada na empresa: 11:16 (11:31)'} />
        <button type="button" disabled={!text.trim()||saving} onClick={()=>{setPreviewed(true);setAccepted(false);}} className="mt-2 min-h-10 rounded-lg border border-[#456045] px-3 text-sm font-bold disabled:opacity-50">Conferir horários</button>
        {result && <div className="mt-3 space-y-2">
          <h3 className="text-sm font-semibold">Prévia dos horários</h3>
          {count>0 ? <ul className="space-y-1 text-xs">
            {result.stops.map(row=><li key={row.stop_id} className="flex justify-between gap-2"><span>{row.name}</span><time>{row.time}</time></li>)}
            {result.returnTime && <li className="flex justify-between gap-2"><span>Chegada na empresa</span><time>{result.returnTime}</time></li>}
          </ul> : <p className="text-xs text-[#bdc7bd]">Nenhum horário compatível nesta rota.</p>}
          {!!result.issues.length && <div className="rounded-lg border border-amber-300/40 p-2 text-xs text-amber-200">
            <h4 className="font-bold">Linhas que não serão importadas</h4>
            <ul className="mt-1 list-disc space-y-1 break-words pl-4">{result.issues.map((issue,index)=><li key={index}>{issue}</li>)}</ul>
            {count>0 && <label className="mt-2 flex gap-2"><input type="checkbox" checked={accepted} disabled={saving} onChange={e=>setAccepted(e.target.checked)} /> Entendi. Importar somente os horários da prévia.</label>}
          </div>}
        </div>}
        {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={()=>setOpen(false)} className="min-h-10 rounded-lg border border-[#394539] px-3 text-sm">Cancelar</button>
          <button type="button" disabled={!count||!!(result?.issues.length&&!accepted)||saving} onClick={()=>void save()}
            className="min-h-10 rounded-lg bg-[#baff27] px-3 text-sm font-bold text-[#0d100e] disabled:opacity-50">{saving?'Salvando...':'Salvar horários'}</button>
        </div>
      </dialog>
    </div>
  );
}

import type {RoutePlan} from '../types.ts';

type Preview = {
  stops: {stop_id: string; time: string; name: string}[];
  returnTime: string | null;
  issues: string[];
};
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();

export function parseRouteTiming(input: string, route: RoutePlan): Preview {
  const entries = new Map<string, Array<{name: string; time: string | null; returning: boolean}>>();
  const result: Preview = {stops: [], returnTime: null, issues: []};
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:(?:[-*•]|\d+[.)])\s+)+/, '').replace(/\*\*/g, '');
    if (!line || /^saindo da empresa as(?:\s|$)/.test(fold(line))) continue;
    const match = /^(.+?)\s*:\s*(.*)$/.exec(line);
    if (!match) {result.issues.push('Linha não reconhecida: ' + line); continue;}
    const name = match[1].trim(), key = fold(name);
    const time = /^(?:([01]\d|2[0-3]):[0-5]\d)(?:\s*\([^()]*\))?$/.exec(match[2].trim())?.[0].slice(0,5) ?? null;
    const returning = key === 'chegada na empresa' || key === 'retorno a empresa';
    const id = returning ? '__return__' : key;
    const group = entries.get(id) ?? [];
    group.push({name,time,returning});
    entries.set(id,group);
  }
  for (const [key, rows] of entries) {
    const [{name,time,returning}] = rows;
    if (rows.length > 1) {result.issues.push(name + ': repetido no texto.'); continue;}
    if (!time) {result.issues.push(name + ': horário inválido. Use HH:MM.'); continue;}
    if (returning) {result.returnTime = time; continue;}
    const matches = route.stops.filter((stop) => fold(stop.nome) === key);
    if (matches.length === 0) {result.issues.push(name + ': não está nesta rota.'); continue;}
    if (matches.length > 1) {result.issues.push(name + ': nome ambíguo nesta rota.'); continue;}
    if (matches[0].status !== 'pendente') {result.issues.push(name + ': parada concluída ou cancelada.'); continue;}
    result.stops.push({stop_id: matches[0].stopId,time,name:matches[0].nome});
  }
  return result;
}

import type {Timing} from '../types.ts';

export function timingMinutes(timing?: Timing, finished = false): number | null {
  const target = timing?.actual ?? (finished ? null : timing?.predicted);
  if (!timing?.planned || !target) return null;
  const milliseconds = Date.parse(target) - Date.parse(timing.planned);
  if (!Number.isFinite(milliseconds)) return null;
  return Math.sign(milliseconds) * Math.round(Math.abs(milliseconds) / 60_000);
}

export function TimingBadge({timing, finished, label}: {timing?: Timing; finished?: boolean; label: string}) {
  const minutes = timingMinutes(timing, finished);
  if (minutes === null) return null;
  const sign = minutes > 0 ? '+' : minutes < 0 ? '\u2212' : '';
  const color = minutes > 0 ? 'text-red-300' : minutes < 0 ? 'text-green-300' : 'text-[#bdc7bd]';
  const text = minutes === 0 ? 'No hor\u00e1rio' : sign + Math.abs(minutes) + ' min';
  const description = minutes === 0 ? text : Math.abs(minutes) + ' min de ' + (minutes > 0 ? 'atraso' : 'adiantamento');
  return <span aria-label={label + ': ' + description} className={'shrink-0 whitespace-nowrap text-[11px] font-bold tabular-nums sm:text-xs ' + color}>{text}</span>;
}

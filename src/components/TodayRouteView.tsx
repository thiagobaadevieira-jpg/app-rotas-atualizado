import {CalendarDays, Check, MapPin, MessageCircle, Navigation, Plus, Route as RouteIcon} from 'lucide-react';
import {useMemo} from 'react';
import type {CompanyLocation, Coordinates, RoutePlan, RouteStop} from '../types.ts';
import {COMPANY_DESTINATION_ID, HOME_DESTINATION_ID} from '../types.ts';
import {buildSingleStopGoogleMapsUrl} from '../utils/geo.ts';

interface TodayRouteViewProps {
  routes: RoutePlan[];
  company: CompanyLocation | null;
  home: CompanyLocation | null;
  userPosition: Coordinates | null;
  onOpenRoute: (routeId: string) => void;
  onCreateRoute: () => void;
  onUpdateStopStatus: (routeId: string, stopId: string, status: 'pendente' | 'concluida' | 'nao_entregue', returnDurationSec?: number) => void;
  onOpenWhatsApp: (stop: RouteStop) => void;
  onSelectDestination: (routeId: string, stopId: string, forceSelect?: boolean) => void;
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayRouteView({routes, company, home, userPosition, onOpenRoute, onCreateRoute, onUpdateStopStatus, onOpenWhatsApp, onSelectDestination}: TodayRouteViewProps) {
  const route = useMemo(() => {
    const today = localDay(new Date().toISOString());
    return routes.filter((item) => {
      if (item.status === 'finalizada') return false;
      const hasPending = item.stops.some((stop) => stop.status === 'pendente');
      const hasFinalDestination = item.currentDestinationStopId === COMPANY_DESTINATION_ID || item.currentDestinationStopId === HOME_DESTINATION_ID;
      return hasPending || hasFinalDestination;
    }).sort((a, b) => {
      const aActive = a.stops.some((stop) => stop.stopId === a.currentDestinationStopId && stop.status === 'pendente') ? 1 : 0;
      const bActive = b.stops.some((stop) => stop.stopId === b.currentDestinationStopId && stop.status === 'pendente') ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aToday = localDay(a.createdAt) === today ? 1 : 0;
      const bToday = localDay(b.createdAt) === today ? 1 : 0;
      if (aToday !== bToday) return bToday - aToday;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    })[0] || null;
  }, [routes]);

  const pendingStops = route?.stops.filter((stop) => stop.status === 'pendente') || [];
  const completedStops = route?.stops.filter((stop) => stop.status === 'concluida').length || 0;
  const finalDestination = route?.currentDestinationStopId === HOME_DESTINATION_ID ? home : route?.currentDestinationStopId === COMPANY_DESTINATION_ID ? company : null;
  const finalMapsUrl = finalDestination ? buildSingleStopGoogleMapsUrl(finalDestination, userPosition) : null;
  const todayLabel = new Intl.DateTimeFormat('pt-BR', {weekday: 'long', day: '2-digit', month: 'long'}).format(new Date());

  if (!route) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 pb-24">
        <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8f9a91]">Rota de hoje</p><h1 className="mt-1 text-xl font-bold capitalize text-[#f3f5f2]">{todayLabel}</h1></div>
        <div className="rounded-2xl border border-[#263128] bg-[#141a15] p-6 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-[#baff27]" />
          <h2 className="mt-3 text-base font-bold text-[#f3f5f2]">Nenhuma rota ativa</h2>
          <p className="mt-1 text-sm text-[#9aa59c]">Crie uma rota para começar as entregas de hoje.</p>
          <button type="button" onClick={onCreateRoute} className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#baff27] px-5 text-sm font-bold text-[#0d100e]"><Plus className="h-4 w-4" /> Criar rota</button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4 pb-24">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8f9a91]">Rota de hoje</p><h1 className="mt-1 text-xl font-bold capitalize text-[#f3f5f2]">{todayLabel}</h1></div>

      <div className="rounded-2xl border border-[#2c4231] bg-[#141a15] p-4 shadow-[0_12px_30px_rgba(0,0,0,0.16)]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#baff27]"><RouteIcon className="h-4 w-4" /> Em andamento</p>
            <h2 className="mt-1 truncate text-lg font-bold text-[#f3f5f2]">{route.nome}</h2>
            <p className="mt-1 text-xs text-[#9aa59c]">{completedStops} concluída(s) · {pendingStops.length} pendente(s)</p>
          </div>
          <button type="button" onClick={() => onOpenRoute(route.id)} className="shrink-0 rounded-lg border border-[#3a473c] px-3 py-2 text-xs font-semibold text-[#d5dcd4]">Ver rota</button>
        </div>
      </div>

      {pendingStops.length > 0 && (
        <div className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-[#d5dcd4]">Paradas da rota</h2>
          {pendingStops.map((stop) => {
            const position = route.stops.indexOf(stop) + 1;
            const isCurrent = route.currentDestinationStopId === stop.stopId;
            const mapsUrl = buildSingleStopGoogleMapsUrl(stop, userPosition);
            return (
              <article key={stop.stopId} className={`rounded-2xl border bg-[#141a15] p-3 ${isCurrent ? 'border-[#75a837]' : 'border-[#263128]'}`}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-[#0d100e] ${isCurrent ? 'bg-[#baff27]' : 'bg-[#ff873f]'}`}>{position}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <h3 className="truncate text-sm font-bold text-[#f3f5f2]">{stop.nome}</h3>
                      <span className="truncate text-xs text-[#9aa59c]">· {stop.cidade}</span>
                    </div>
                    {isCurrent && <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#baff27]">Destino atual</p>}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => onOpenWhatsApp(stop)} aria-label={`Abrir WhatsApp de ${stop.nome}`} title="WhatsApp" className={`flex min-h-[48px] items-center justify-center rounded-xl border transition-colors ${stop.telefone.trim() ? 'border-[#36a853] bg-[#16321e] text-[#5ddd78]' : 'border-[#354039] bg-[#1b211c] text-[#657168]'}`}><MessageCircle className="h-5 w-5" /></button>
                  <button type="button" onClick={() => onUpdateStopStatus(route.id, stop.stopId, 'concluida')} aria-label={`Concluir ${stop.nome}`} title="Concluir parada" className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#587329] bg-[#25351b] text-[#baff27]"><Check className="h-5 w-5" /></button>
                  <a href={mapsUrl} onClick={() => onSelectDestination(route.id, stop.stopId, true)} aria-label={`Navegar para ${stop.nome}`} title="Navegar" className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#3d6f4b] bg-[#183020] text-[#76d890]"><Navigation className="h-5 w-5" /></a>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pendingStops.length === 0 && finalDestination && (
        <div className="rounded-2xl border border-[#75a837] bg-[#141a15] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8f9a91]">Destino final</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#baff27] text-[#0d100e]"><MapPin className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1"><h3 className="truncate text-base font-bold text-[#f3f5f2]">{finalDestination.name}</h3><p className="truncate text-xs text-[#9aa59c]">{finalDestination.address || 'Destino cadastrado'}</p></div>
            {finalMapsUrl && <a href={finalMapsUrl} aria-label="Navegar para destino final" title="Navegar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3d6f4b] bg-[#183020] text-[#76d890]"><Navigation className="h-5 w-5" /></a>}
          </div>
        </div>
      )}
    </section>
  );
}

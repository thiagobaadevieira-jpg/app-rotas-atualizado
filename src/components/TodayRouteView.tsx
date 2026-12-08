import {CalendarDays, Check, ChevronDown, ChevronUp, MapPin, MessageCircle, Navigation, Plus} from 'lucide-react';
import {useMemo} from 'react';
import type {CompanyLocation, Coordinates, RoutePlan, RouteStop} from '../types.ts';
import {COMPANY_DESTINATION_ID, HOME_DESTINATION_ID} from '../types.ts';
import {buildSingleStopGoogleMapsUrl} from '../utils/geo.ts';

interface TodayRouteViewProps {
  routes: RoutePlan[];
  company: CompanyLocation | null;
  home: CompanyLocation | null;
  userPosition: Coordinates | null;
  onCreateRoute: () => void;
  onUpdateStopStatus: (routeId: string, stopId: string, status: 'pendente' | 'concluida' | 'nao_entregue', returnDurationSec?: number) => void;
  onOpenWhatsApp: (stop: RouteStop) => void;
  onSelectDestination: (routeId: string, stopId: string, forceSelect?: boolean) => void;
  onReorderPendingStops: (routeId: string, orderedStopIds: string[]) => void;
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayRouteView({routes, company, home, userPosition, onCreateRoute, onUpdateStopStatus, onOpenWhatsApp, onSelectDestination, onReorderPendingStops}: TodayRouteViewProps) {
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
  const finalDestination = route?.currentDestinationStopId === HOME_DESTINATION_ID ? home : route?.currentDestinationStopId === COMPANY_DESTINATION_ID ? company : null;
  const finalMapsUrl = finalDestination ? buildSingleStopGoogleMapsUrl(finalDestination, userPosition) : null;

  const movePendingStop = (fromIndex: number, direction: -1 | 1) => {
    if (!route) return;
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= pendingStops.length) return;
    const orderedStopIds = pendingStops.map((stop) => stop.stopId);
    [orderedStopIds[fromIndex], orderedStopIds[toIndex]] = [orderedStopIds[toIndex], orderedStopIds[fromIndex]];
    onReorderPendingStops(route.id, orderedStopIds);
  };

  if (!route) {
    return (
      <section className="mx-auto max-w-2xl pb-24">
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

      {pendingStops.length > 0 && (
        <div className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-[#d5dcd4]">Paradas da rota</h2>
          {pendingStops.map((stop, stopIndex) => {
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
                  <div className="flex shrink-0 gap-1">
                    <button type="button" disabled={stopIndex === 0} onClick={() => movePendingStop(stopIndex, -1)}
                      aria-label={`Mover ${stop.nome} para cima`} title="Mover para cima"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#39453b] text-[#baff27] disabled:cursor-not-allowed disabled:text-[#536057] disabled:opacity-40">
                      <ChevronUp className="h-5 w-5" />
                    </button>
                    <button type="button" disabled={stopIndex === pendingStops.length - 1} onClick={() => movePendingStop(stopIndex, 1)}
                      aria-label={`Mover ${stop.nome} para baixo`} title="Mover para baixo"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#39453b] text-[#baff27] disabled:cursor-not-allowed disabled:text-[#536057] disabled:opacity-40">
                      <ChevronDown className="h-5 w-5" />
                    </button>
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

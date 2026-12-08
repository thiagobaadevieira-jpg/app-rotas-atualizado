import {CalendarDays, Check, GripVertical, MapPin, MessageCircle, Navigation, Plus} from 'lucide-react';
import {Reorder, useDragControls} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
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

interface TodayDraggableStopProps {
  stop: RouteStop;
  position: number;
  pendingCount: number;
  routeId: string;
  userPosition: Coordinates | null;
  isCurrent: boolean;
  isDragging: boolean;
  onOpenWhatsApp: (stop: RouteStop) => void;
  onUpdateStopStatus: TodayRouteViewProps['onUpdateStopStatus'];
  onSelectDestination: TodayRouteViewProps['onSelectDestination'];
  onDragStart: (stopId: string) => void;
  onDragEnd: () => void;
}

function TodayDraggableStop({
  stop,
  position,
  pendingCount,
  routeId,
  userPosition,
  isCurrent,
  isDragging,
  onOpenWhatsApp,
  onUpdateStopStatus,
  onSelectDestination,
  onDragStart,
  onDragEnd,
}: TodayDraggableStopProps) {
  const dragControls = useDragControls();
  const mapsUrl = buildSingleStopGoogleMapsUrl(stop, userPosition);

  return (
    <Reorder.Item
      value={stop}
      dragListener={false}
      dragControls={dragControls}
      dragElastic={0}
      dragMomentum={false}
      onDragStart={() => onDragStart(stop.stopId)}
      onDragEnd={onDragEnd}
      className={`rounded-2xl border bg-[#141a15] p-3 transition-colors ${
        isDragging
          ? 'z-20 border-[#baff27] bg-[#1c261d] shadow-2xl shadow-black/70'
          : isCurrent
            ? 'border-[#75a837]'
            : 'border-[#263128]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-[#0d100e] ${isCurrent ? 'bg-[#baff27]' : 'bg-[#ff873f]'}`}>{position}</span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <h3 className="truncate text-sm font-bold text-[#f3f5f2]">{stop.nome}</h3>
            <span className="truncate text-xs text-[#9aa59c]">· {stop.cidade}</span>
          </div>
          {isCurrent && <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#baff27]">Destino atual</p>}
        </div>
        {pendingCount > 1 && (
          <button
            type="button"
            onPointerDown={(event) => dragControls.start(event)}
            aria-label={`Segurar e arrastar ${stop.nome} para reordenar`}
            title="Segurar e arrastar para reordenar"
            className={`flex h-10 w-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-lg border transition-colors active:cursor-grabbing ${
              isDragging
                ? 'border-[#baff27] bg-[#baff27] text-[#0d100e]'
                : 'border-[#34463a] bg-[#0b100d] text-[#c8d0c9]'
            }`}
          >
            <GripVertical className="h-5 w-5" />
          </button>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" onClick={() => onOpenWhatsApp(stop)} aria-label={`Abrir WhatsApp de ${stop.nome}`} title="WhatsApp" className={`flex min-h-[48px] items-center justify-center rounded-xl border transition-colors ${stop.telefone.trim() ? 'border-[#36a853] bg-[#16321e] text-[#5ddd78]' : 'border-[#354039] bg-[#1b211c] text-[#657168]'}`}><MessageCircle className="h-5 w-5" /></button>
        <button type="button" onClick={() => onUpdateStopStatus(routeId, stop.stopId, 'concluida')} aria-label={`Concluir ${stop.nome}`} title="Concluir parada" className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#587329] bg-[#25351b] text-[#baff27]"><Check className="h-5 w-5" /></button>
        <a href={mapsUrl} onClick={() => onSelectDestination(routeId, stop.stopId, true)} aria-label={`Navegar para ${stop.nome}`} title="Navegar" className="flex min-h-[48px] items-center justify-center rounded-xl border border-[#3d6f4b] bg-[#183020] text-[#76d890]"><Navigation className="h-5 w-5" /></a>
      </div>
    </Reorder.Item>
  );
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

  const pendingStops = useMemo(
    () => route?.stops.filter((stop) => stop.status === 'pendente') || [],
    [route]
  );
  const [orderedPending, setOrderedPending] = useState<RouteStop[]>(pendingStops);
  const latestOrderRef = useRef<RouteStop[]>(pendingStops);
  const isDraggingRef = useRef(false);
  const [draggingStopId, setDraggingStopId] = useState<string | null>(null);

  useEffect(() => {
    if (isDraggingRef.current) return;
    latestOrderRef.current = pendingStops;
    setOrderedPending(pendingStops);
  }, [pendingStops]);

  const finalDestination = route?.currentDestinationStopId === HOME_DESTINATION_ID ? home : route?.currentDestinationStopId === COMPANY_DESTINATION_ID ? company : null;
  const finalMapsUrl = finalDestination ? buildSingleStopGoogleMapsUrl(finalDestination, userPosition) : null;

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
      {orderedPending.length > 0 && (
        <div className="space-y-2">
          <h2 className="px-1 text-sm font-semibold text-[#d5dcd4]">Paradas da rota</h2>
          <Reorder.Group
            axis="y"
            values={orderedPending}
            onReorder={(nextOrder) => {
              latestOrderRef.current = nextOrder;
              setOrderedPending(nextOrder);
            }}
            className="space-y-2"
          >
            {orderedPending.map((stop, stopIndex) => (
              <TodayDraggableStop
                key={stop.stopId}
                stop={stop}
                position={stopIndex + 1}
                pendingCount={orderedPending.length}
                routeId={route.id}
                userPosition={userPosition}
                isCurrent={route.currentDestinationStopId === stop.stopId}
                isDragging={draggingStopId === stop.stopId}
                onOpenWhatsApp={onOpenWhatsApp}
                onUpdateStopStatus={onUpdateStopStatus}
                onSelectDestination={onSelectDestination}
                onDragStart={(stopId) => {
                  isDraggingRef.current = true;
                  setDraggingStopId(stopId);
                }}
                onDragEnd={() => {
                  isDraggingRef.current = false;
                  setDraggingStopId(null);
                  onReorderPendingStops(route.id, latestOrderRef.current.map((item) => item.stopId));
                }}
              />
            ))}
          </Reorder.Group>
        </div>
      )}

      {orderedPending.length === 0 && finalDestination && (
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

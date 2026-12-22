import {TimingBadge} from './TimingBadge.tsx';
import {CalendarDays, Check, GripVertical, MapPin, Navigation, Phone, Plus, Trash2, X} from 'lucide-react';
import {Reorder, useDragControls} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {CompanyLocation, Coordinates, Marmoraria, RoutePlan, RouteStop} from '../types.ts';
import {COMPANY_DESTINATION_ID, HOME_DESTINATION_ID} from '../types.ts';
import {
  buildSingleStopGoogleMapsUrl,
  buildSingleStopGoogleMapsWebUrl,
  scheduleIOSMapsHttpsFallback,
} from '../utils/geo.ts';

interface TodayRouteViewProps {
  routes: RoutePlan[];
  marmorarias: Marmoraria[];
  company: CompanyLocation | null;
  home: CompanyLocation | null;
  userPosition: Coordinates | null;
  onCreateRoute: () => void;
  onUpdateStopStatus: (routeId: string, stopId: string, status: 'pendente' | 'concluida' | 'nao_entregue', returnDurationSec?: number) => void;
  onCancelStop: (routeId: string, stopId: string, sendNotice: boolean) => void;
  onRemoveStop: (routeId: string, stopId: string) => Promise<void>;
  canDelete: boolean;
  canSendCancellationNotice: boolean;
  onOpenWhatsApp: (stop: RouteStop) => void;
  onSelectDestination: (routeId: string, stopId: string, forceSelect?: boolean) => void;
  onReorderPendingStops: (routeId: string, orderedStopIds: string[]) => void;
}

interface TodayDraggableStopProps {
  stop: RouteStop;
  idx: number;
  pendingCount: number;
  routeId: string;
  userPosition: Coordinates | null;
  isCurrent: boolean;
  isDragging: boolean;
  hasPhone: boolean;
  canDelete: boolean;
  onOpenWhatsApp: (stop: RouteStop) => void;
  onUpdateStopStatus: TodayRouteViewProps['onUpdateStopStatus'];
  onSelectDestination: TodayRouteViewProps['onSelectDestination'];
  onRequestCancelStop: (stop: RouteStop) => void;
  onRequestRemove: (stop: RouteStop) => void;
  onDragStart: (stopId: string) => void;
  onDragEnd: () => void;
}

function TodayDraggableStop({
  stop,
  idx,
  pendingCount,
  routeId,
  userPosition,
  isCurrent,
  isDragging,
  hasPhone,
  canDelete,
  onOpenWhatsApp,
  onUpdateStopStatus,
  onSelectDestination,
  onRequestCancelStop,
  onRequestRemove,
  onDragStart,
  onDragEnd,
}: TodayDraggableStopProps) {
  const dragControls = useDragControls();
  const mapsHref = buildSingleStopGoogleMapsUrl(stop, userPosition);
  const mapsFallbackHref = buildSingleStopGoogleMapsWebUrl(stop, userPosition);
  const plannedAt = displayRouteTime(stop.timing?.planned);
  const predictedAt = displayRouteTime(stop.timing?.predicted);
  const arrivedAt = displayRouteTime(stop.executionTiming?.arrivedAt);
  const departedAt = displayRouteTime(stop.executionTiming?.departedAt);

  return (
    <Reorder.Item
      value={stop}
      dragListener={false}
      dragControls={dragControls}
      dragElastic={0}
      dragMomentum={false}
      onDragStart={() => onDragStart(stop.stopId)}
      onDragEnd={onDragEnd}
      className={`relative rounded-xl border p-1.5 transition-colors ${
        isDragging
          ? 'z-20 border-[#baff27] bg-[#1c261d] shadow-2xl shadow-black/70'
          : isCurrent
            ? 'border-[#39ff14]/55 bg-[#101a13]'
            : 'border-[#254032] bg-[#101612]'
      }`}
    >
      <div className="flex items-center gap-2">
        <div className="flex min-h-[42px] min-w-0 flex-1 items-center gap-2">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold tabular-nums ${
            isCurrent ? 'bg-[#baff27] text-[#0d100e]' : 'bg-[#ff7417] text-[#0d100e]'
          }`}>
            {idx + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold leading-tight text-[#f3f5f2]">
              {stop.nome}
              <span className="ml-1 font-normal text-[#9aa59c]">· {stop.cidade}</span>
            </p>
            {(plannedAt || arrivedAt || departedAt) && (
              <p className="mt-0.5 text-[10px] font-semibold tabular-nums text-[#baff27]">
                {arrivedAt || departedAt ? (
                  <>
                    {arrivedAt && <>Chegada {arrivedAt}</>}
                    {arrivedAt && departedAt && <span className="text-[#69756d]"> · </span>}
                    {departedAt && <>Saída {departedAt}</>}
                  </>
                ) : (
                  <>
                    Previsto {plannedAt}
                    {predictedAt && predictedAt !== plannedAt && <span> ({predictedAt})</span>}
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <TimingBadge timing={stop.status === 'nao_entregue' ? undefined : stop.timing} finished={stop.status === 'concluida'} label="Parada" />
          <button
            type="button"
            onClick={() => onOpenWhatsApp(stop)}
            aria-label={`WhatsApp para ${stop.nome}`}
            title="WhatsApp"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
              hasPhone
                ? 'border-[#668c35] bg-[#15200f] text-[#9bcf55] hover:bg-[#1d2d14]'
                : 'border-[#39423b] bg-[#111512] text-[#6f7871] hover:bg-[#181d19]'
            }`}
          >
            <Phone className="h-4 w-4" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onRequestRemove(stop)}
              aria-label={`Excluir ${stop.nome} desta rota`}
              title="Excluir parada da rota"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#ff7417]/80 bg-[#160d08] text-[#ff7417] hover:bg-[#ff7417]/15"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {pendingCount > 1 && (
            <button
              type="button"
              onPointerDown={(event) => dragControls.start(event)}
              aria-label={`Segurar e arrastar ${stop.nome} para reordenar`}
              title="Segurar e arrastar para reordenar"
              className={`inline-flex h-10 w-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-lg border transition-colors active:cursor-grabbing ${
                isDragging
                  ? 'border-[#baff27] bg-[#baff27] text-[#0d100e]'
                  : 'border-[#34463a] bg-[#0b100d] text-[#c8d0c9] hover:border-[#baff27]/60'
              }`}
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1.5 border-t border-[#26352b] pt-1.5">
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onRequestCancelStop(stop);
          }}
          aria-label={`Cancelar parada ${stop.nome}`}
          title="Cancelar parada"
          className="inline-flex min-h-[44px] min-w-0 items-center justify-center rounded-lg border border-[#7d3737] bg-[#2b1718] text-[#d47a78] hover:bg-[#382021]"
        >
          <X className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => onUpdateStopStatus(routeId, stop.stopId, 'concluida')}
          aria-label={`Marcar ${stop.nome} como concluída`}
          title="Concluir parada"
          className="inline-flex min-h-[44px] min-w-0 items-center justify-center rounded-lg border border-[#587536] bg-[#1b2815] text-[#9fc75d] hover:bg-[#25351d]"
        >
          <Check className="h-5 w-5" />
        </button>

        <a
          href={mapsHref}
          aria-label={`Navegar até ${stop.nome}`}
          title="Navegar"
          onClick={() => {
            onSelectDestination(routeId, stop.stopId, true);
            if (mapsHref.startsWith('comgooglemaps:')) {
              scheduleIOSMapsHttpsFallback(mapsFallbackHref);
            }
          }}
          className="inline-flex min-h-[44px] min-w-0 items-center justify-center rounded-lg border border-[#3f704b] bg-[#14251a] text-[#77bd86] hover:bg-[#1b3022]"
        >
          <Navigation className="h-5 w-5" />
        </a>
      </div>
    </Reorder.Item>
  );
}

function displayRouteTime(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayRouteView({
  routes,
  marmorarias,
  company,
  home,
  userPosition,
  onCreateRoute,
  onUpdateStopStatus,
  onCancelStop,
  onRemoveStop,
  canDelete,
  canSendCancellationNotice,
  onOpenWhatsApp,
  onSelectDestination,
  onReorderPendingStops,
}: TodayRouteViewProps) {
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
  const [stopToCancel, setStopToCancel] = useState<RouteStop | null>(null);
  const [stopCancelStep, setStopCancelStep] = useState<'confirm' | 'webhook'>('confirm');
  const stopCancelLock = useRef(false);
  const [stopToRemove, setStopToRemove] = useState<RouteStop | null>(null);
  const [removingStop, setRemovingStop] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (isDraggingRef.current) return;
    latestOrderRef.current = pendingStops;
    setOrderedPending(pendingStops);
  }, [pendingStops]);

  const finalDestination = route?.currentDestinationStopId === HOME_DESTINATION_ID
    ? home
    : route?.currentDestinationStopId === COMPANY_DESTINATION_ID ? company : null;
  const finalMapsUrl = finalDestination ? buildSingleStopGoogleMapsUrl(finalDestination, userPosition) : null;
  const departedCompanyAt = displayRouteTime(route?.executionTiming?.departedCompanyAt || route?.departureAt);
  const arrivedCompanyAt = displayRouteTime(route?.executionTiming?.arrivedCompanyAt);
  const plannedCompanyArrivalAt = displayRouteTime(route?.returnTiming?.planned);
  const predictedCompanyArrivalAt = displayRouteTime(route?.returnTiming?.predicted);
  const companyArrivalAt = arrivedCompanyAt || plannedCompanyArrivalAt;
  const companyArrivalForecastAt = arrivedCompanyAt ? null : predictedCompanyArrivalAt;

  const hasPhoneFor = (stop: RouteStop) => {
    const customer = marmorarias.find((item) => item.id === stop.marmorariaId)
      || marmorarias.find((item) => item.lat === stop.lat && item.lng === stop.lng);
    return Boolean((customer?.telefone ?? stop.telefone).trim());
  };

  const requestCancelStop = (stop: RouteStop) => {
    stopCancelLock.current = false;
    setStopCancelStep('confirm');
    setStopToCancel(stop);
  };

  const requestRemoveStop = (stop: RouteStop) => {
    setRemoveError(null);
    setStopToRemove(stop);
  };

  const confirmRemoveStop = async () => {
    if (!route || !stopToRemove) return;
    setRemovingStop(true);
    setRemoveError(null);
    try {
      await onRemoveStop(route.id, stopToRemove.stopId);
      setStopToRemove(null);
    } catch (error) {
      setRemoveError(error instanceof Error ? error.message : 'Não foi possível excluir esta parada.');
    } finally {
      setRemovingStop(false);
    }
  };

  if (!route) {
    return (
      <section className="mx-auto max-w-2xl pb-24">
        <div className="rounded-2xl border border-[#263128] bg-[#141a15] p-6 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-[#baff27]" />
          <h2 className="mt-3 text-base font-bold text-[#f3f5f2]">Nenhuma rota ativa</h2>
          <p className="mt-1 text-sm text-[#9aa59c]">Crie uma rota para começar as entregas de hoje.</p>
          <button type="button" onClick={onCreateRoute} className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#baff27] px-5 text-sm font-bold text-[#0d100e]">
            <Plus className="h-4 w-4" /> Criar rota
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4 pb-24">
      <div className="space-y-1 px-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-semibold text-[#f3f5f2]">{route.nome} <span className="text-[#9aa59c]">· {route.stops.length} {route.stops.length === 1 ? 'parada' : 'paradas'}</span></h2>
          {route.returnTiming && <TimingBadge timing={route.returnTiming} finished={route.status === 'finalizada'} label="Retorno à empresa" />}
        </div>
        {departedCompanyAt && (
          <div className="flex items-center justify-between rounded-lg border border-[#baff27]/35 bg-[#101b10] px-2.5 py-2">
            <span className="text-[11px] font-semibold text-[#baff27]">Saída da empresa</span>
            <time className="text-sm font-extrabold tabular-nums text-[#f3f5f2]">{departedCompanyAt}</time>
          </div>
        )}
      </div>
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
                idx={stopIndex}
                pendingCount={orderedPending.length}
                routeId={route.id}
                userPosition={userPosition}
                isCurrent={route.currentDestinationStopId === stop.stopId}
                isDragging={draggingStopId === stop.stopId}
                hasPhone={hasPhoneFor(stop)}
                canDelete={canDelete}
                onOpenWhatsApp={onOpenWhatsApp}
                onUpdateStopStatus={onUpdateStopStatus}
                onSelectDestination={onSelectDestination}
                onRequestCancelStop={requestCancelStop}
                onRequestRemove={requestRemoveStop}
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

      {companyArrivalAt && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#baff27]/45 bg-[#182118] px-3.5 py-3">
          <span className="text-sm font-bold text-[#f3f5f2]">Chegada na empresa</span>
          <time className="text-base font-extrabold tabular-nums text-[#baff27]">
            {companyArrivalAt}{companyArrivalForecastAt && companyArrivalForecastAt !== companyArrivalAt && <span> ({companyArrivalForecastAt})</span>}
          </time>
        </div>
      )}

      {orderedPending.length === 0 && finalDestination && (
        <div className="rounded-2xl border border-[#75a837] bg-[#141a15] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8f9a91]">Destino final</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#baff27] text-[#0d100e]">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-base font-bold text-[#f3f5f2]">{finalDestination.name}</h3>
              <p className="truncate text-xs text-[#9aa59c]">{finalDestination.address || 'Destino cadastrado'}</p>
            </div>
            {finalMapsUrl && (
              <a href={finalMapsUrl} aria-label="Navegar para destino final" title="Navegar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#3d6f4b] bg-[#183020] text-[#76d890]">
                <Navigation className="h-5 w-5" />
              </a>
            )}
          </div>
        </div>
      )}

      {stopToCancel && stopCancelStep === 'confirm' && (
        <div className="app-modal-backdrop app-modal-centered fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 px-4" role="presentation" onMouseDown={(event) => {if (event.target === event.currentTarget) setStopToCancel(null);}}>
          <div role="dialog" aria-modal="true" aria-labelledby="today-confirm-cancel-stop-title" className="w-full max-w-sm rounded-2xl border border-[#394539] bg-[#151a16] p-5 shadow-2xl">
            <h2 id="today-confirm-cancel-stop-title" className="text-lg font-bold text-[#f3f5f2]">Cancelar parada {stopToCancel.nome}?</h2>
            <p className="mt-2 text-sm text-[#bdc7bd]">A parada sai da lista de pendentes e fica registrada como não entregue.</p>
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" onClick={() => {
                if (canSendCancellationNotice) {
                  stopCancelLock.current = false;
                  setStopCancelStep('webhook');
                  return;
                }
                if (stopCancelLock.current) return;
                stopCancelLock.current = true;
                onCancelStop(route.id, stopToCancel.stopId, false);
                setStopToCancel(null);
              }} className="min-h-[46px] rounded-xl bg-[#ff873f] px-4 text-sm font-bold text-[#0d100e]">
                Confirmar cancelamento
              </button>
              <button type="button" onClick={() => setStopToCancel(null)} className="min-h-[46px] rounded-xl border border-[#394539] px-4 text-sm font-semibold text-[#f3f5f2]">
                Não cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {stopToCancel && stopCancelStep === 'webhook' && (
        <div className="app-modal-backdrop app-modal-centered fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 px-4" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="today-confirm-cancel-stop-webhook-title" className="w-full max-w-sm rounded-2xl border border-[#394539] bg-[#151a16] p-5 shadow-2xl">
            <h2 id="today-confirm-cancel-stop-webhook-title" className="text-lg font-bold text-[#f3f5f2]">Enviar aviso de cancelamento?</h2>
            <p className="mt-2 text-sm text-[#bdc7bd]">A parada {stopToCancel.nome} será cancelada de qualquer forma. Deseja enviar o aviso pelo WhatsApp?</p>
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" onClick={() => {
                if (stopCancelLock.current) return;
                stopCancelLock.current = true;
                onCancelStop(route.id, stopToCancel.stopId, true);
                setStopToCancel(null);
              }} className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#baff27] px-4 text-sm font-bold text-[#0d100e]">
                <Check className="h-4 w-4" />Enviar aviso
              </button>
              <button type="button" onClick={() => {
                if (stopCancelLock.current) return;
                stopCancelLock.current = true;
                onCancelStop(route.id, stopToCancel.stopId, false);
                setStopToCancel(null);
              }} className="min-h-[46px] rounded-xl border border-[#394539] px-4 text-sm font-semibold text-[#f3f5f2]">
                Não enviar
              </button>
              <button type="button" onClick={() => {setStopCancelStep('confirm'); stopCancelLock.current = false;}} className="min-h-[42px] text-sm text-[#9aa59c]">
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {stopToRemove && (
        <div className="app-modal-backdrop app-modal-centered fixed inset-0 z-[2000] flex items-center justify-center bg-black/75 px-4" role="presentation" onMouseDown={(event) => {if (!removingStop && event.target === event.currentTarget) setStopToRemove(null);}}>
          <div role="dialog" aria-modal="true" aria-labelledby="today-confirm-remove-stop-title" className="w-full max-w-sm rounded-2xl border border-[#394539] bg-[#151a16] p-5 shadow-2xl">
            <h2 id="today-confirm-remove-stop-title" className="text-lg font-bold text-[#f3f5f2]">Excluir parada da rota?</h2>
            <p className="mt-2 text-sm text-[#bdc7bd]">{stopToRemove.nome} será removida desta rota. A marmoraria continuará cadastrada em Endereços.</p>
            {removeError && <p role="alert" className="mt-3 text-sm text-red-400">{removeError}</p>}
            <div className="mt-5 flex flex-col gap-2">
              <button type="button" disabled={removingStop} onClick={() => void confirmRemoveStop()} className="min-h-[46px] rounded-xl bg-[#ff873f] px-4 text-sm font-bold text-[#0d100e] disabled:opacity-60">
                {removingStop ? 'Excluindo...' : 'Excluir parada'}
              </button>
              <button type="button" disabled={removingStop} onClick={() => setStopToRemove(null)} className="min-h-[46px] rounded-xl border border-[#394539] px-4 text-sm font-semibold text-[#f3f5f2] disabled:opacity-60">
                Não excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

import {ListOrdered} from 'lucide-react';
import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import type {CompanyLocation, Coordinates, RoutePlan} from '../types.ts';

const AppMap = lazy(() => import('./AppMap.tsx')
  .then((module) => ({default: module.AppMap})));

interface TodayMapViewProps {
  routes: RoutePlan[];
  company: CompanyLocation | null;
  userPosition: Coordinates | null;
  onReorderPendingStops: (routeId: string, orderedStopIds: string[]) => void;
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayMapView({routes, company, userPosition, onReorderPendingStops}: TodayMapViewProps) {
  const [manualOrdering, setManualOrdering] = useState(false);
  const [manualOrderIds, setManualOrderIds] = useState<string[]>([]);

  const visibleRoutes = useMemo(() => {
    const today = localDay(new Date().toISOString());
    const routesFromToday = routes.filter((route) => localDay(route.createdAt) === today);
    const activeFallback = routes
      .filter((route) => route.status !== 'finalizada' && route.stops.some((stop) => stop.status === 'pendente'))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 1);
    return routesFromToday.length > 0 ? routesFromToday : activeFallback;
  }, [routes]);

  const stops = useMemo(
    () => visibleRoutes.flatMap((route) => route.stops),
    [visibleRoutes]
  );

  const currentDestinationStopId = useMemo(() => {
    const currentRoute = visibleRoutes.find((route) =>
      route.stops.some((stop) => stop.stopId === route.currentDestinationStopId && stop.status === 'pendente')
    );
    return currentRoute?.currentDestinationStopId || null;
  }, [visibleRoutes]);

  const reorderRoute = useMemo(
    () => visibleRoutes
      .filter((route) => route.stops.filter((stop) => stop.status === 'pendente').length > 1)
      .sort((a, b) => {
        const aActive = a.stops.some((stop) => stop.stopId === a.currentDestinationStopId && stop.status === 'pendente') ? 1 : 0;
        const bActive = b.stops.some((stop) => stop.stopId === b.currentDestinationStopId && stop.status === 'pendente') ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      })[0] || null,
    [visibleRoutes]
  );

  const pendingStops = useMemo(
    () => reorderRoute?.stops.filter((stop) => stop.status === 'pendente') || [],
    [reorderRoute]
  );

  useEffect(() => {
    setManualOrdering(false);
    setManualOrderIds([]);
  }, [reorderRoute?.id]);

  useEffect(() => {
    if (pendingStops.length < 2) {
      setManualOrdering(false);
      setManualOrderIds([]);
    }
  }, [pendingStops.length]);

  const selectStopForManualOrder = (stopId: string) => {
    if (!manualOrdering || manualOrderIds.includes(stopId)) return;
    if (!pendingStops.some((stop) => stop.stopId === stopId)) return;
    setManualOrderIds((current) => [...current, stopId]);
  };

  const cancelManualOrder = () => {
    setManualOrdering(false);
    setManualOrderIds([]);
  };

  const saveManualOrder = () => {
    if (!reorderRoute || manualOrderIds.length === 0) return;
    const remainingIds = pendingStops
      .map((stop) => stop.stopId)
      .filter((stopId) => !manualOrderIds.includes(stopId));
    onReorderPendingStops(reorderRoute.id, [...manualOrderIds, ...remainingIds]);
    setManualOrdering(false);
    setManualOrderIds([]);
  };

  return (
    <section className="fixed inset-x-0 top-[53px] bottom-[57px] z-20 bg-[#0d100e]">
      <Suspense fallback={<div className="h-full w-full animate-pulse bg-[#141a15]" />}>
        <AppMap
          mode="route"
          stops={stops}
          company={company}
          currentDestinationStopId={currentDestinationStopId}
          userPosition={userPosition}
          onSelectStop={manualOrdering ? selectStopForManualOrder : undefined}
          manualOrderIds={manualOrderIds}
          manualOrderingActive={manualOrdering}
          className="h-full w-full"
        />
      </Suspense>

      {reorderRoute && !manualOrdering && (
        <button
          type="button"
          onClick={() => {
            setManualOrderIds([]);
            setManualOrdering(true);
          }}
          aria-label="Reorganizar rota tocando nos pontos"
          className="absolute top-3 left-3 z-[500] inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#ff873f] bg-[#0d100e]/95 px-4 text-xs font-bold text-[#ff873f] shadow-lg"
        >
          <ListOrdered className="h-4 w-4" />
          Reorganizar rota
        </button>
      )}

      {reorderRoute && manualOrdering && (
        <div
          role="dialog"
          aria-label="Selecionar a nova ordem das paradas"
          className="route-map-order-panel absolute right-3 left-3 z-[500] rounded-2xl border border-[#baff27]/60 bg-[#0d100e]/95 p-3 shadow-2xl backdrop-blur-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#f3f5f2]">Toque nas marmorarias na ordem desejada</p>
              <p className="mt-0.5 text-[11px] text-[#baff27] tabular-nums" aria-live="polite">
                {manualOrderIds.length} de {pendingStops.length} selecionadas
              </p>
            </div>
            <button
              type="button"
              disabled={manualOrderIds.length === 0}
              onClick={() => setManualOrderIds((current) => current.slice(0, -1))}
              className="min-h-[40px] shrink-0 rounded-lg border border-[#394539] px-3 text-[11px] font-semibold text-[#d5dcd4] disabled:opacity-40"
            >
              Desfazer último
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setManualOrderIds([])}
              className="min-h-[42px] rounded-lg border border-[#394539] text-xs text-[#d5dcd4]"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={cancelManualOrder}
              className="min-h-[42px] rounded-lg border border-[#394539] text-xs text-[#d5dcd4]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={manualOrderIds.length === 0}
              onClick={saveManualOrder}
              className="min-h-[42px] rounded-lg bg-[#baff27] px-2 text-xs font-bold text-[#0d100e] disabled:opacity-40"
            >
              Salvar ordem
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

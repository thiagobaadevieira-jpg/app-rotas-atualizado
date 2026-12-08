import {GripVertical, ListOrdered, X} from 'lucide-react';
import {Reorder, useDragControls} from 'motion/react';
import {lazy, Suspense, useEffect, useMemo, useRef, useState} from 'react';
import type {CompanyLocation, Coordinates, RoutePlan, RouteStop} from '../types.ts';

const AppMap = lazy(() => import('./AppMap.tsx')
  .then((module) => ({default: module.AppMap})));

interface TodayMapViewProps {
  routes: RoutePlan[];
  company: CompanyLocation | null;
  userPosition: Coordinates | null;
  onReorderPendingStops: (routeId: string, orderedStopIds: string[]) => void;
}

interface MapRouteReorderListProps {
  route: RoutePlan;
  onReorderPendingStops: TodayMapViewProps['onReorderPendingStops'];
}

interface MapDraggableStopProps {
  stop: RouteStop;
  position: number;
  isCurrent: boolean;
  isDragging: boolean;
  onDragStart: (stopId: string) => void;
  onDragEnd: () => void;
}

function MapDraggableStop({
  stop,
  position,
  isCurrent,
  isDragging,
  onDragStart,
  onDragEnd,
}: MapDraggableStopProps) {
  const dragControls = useDragControls();

  return (
    <Reorder.Item
      value={stop}
      dragListener={false}
      dragControls={dragControls}
      dragElastic={0}
      dragMomentum={false}
      onDragStart={() => onDragStart(stop.stopId)}
      onDragEnd={onDragEnd}
      className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
        isDragging
          ? 'z-20 border-[#baff27] bg-[#1c261d] shadow-2xl shadow-black/70'
          : isCurrent
            ? 'border-[#75a837] bg-[#172019]'
            : 'border-[#2d3830] bg-[#101411]'
      }`}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-[#0d100e] ${
        isCurrent ? 'bg-[#baff27]' : 'bg-[#ff873f]'
      }`}>{position}</span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <h4 className="truncate text-sm font-bold text-[#f3f5f2]">{stop.nome}</h4>
          <span className="truncate text-xs text-[#9aa59c]">· {stop.cidade}</span>
        </div>
        {isCurrent && (
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#baff27]">Destino atual</p>
        )}
      </div>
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
    </Reorder.Item>
  );
}

function MapRouteReorderList({route, onReorderPendingStops}: MapRouteReorderListProps) {
  const pendingStops = useMemo(
    () => route.stops.filter((stop) => stop.status === 'pendente'),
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

  return (
    <section aria-label={`Reorganizar ${route.nome}`}>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <h3 className="truncate text-sm font-bold text-[#f3f5f2]">{route.nome}</h3>
        <span className="shrink-0 text-[11px] text-[#9aa59c]">{orderedPending.length} paradas</span>
      </div>
      <Reorder.Group
        axis="y"
        values={orderedPending}
        onReorder={(nextOrder) => {
          latestOrderRef.current = nextOrder;
          setOrderedPending(nextOrder);
        }}
        className="space-y-2"
      >
        {orderedPending.map((stop, index) => (
          <MapDraggableStop
            key={stop.stopId}
            stop={stop}
            position={index + 1}
            isCurrent={route.currentDestinationStopId === stop.stopId}
            isDragging={draggingStopId === stop.stopId}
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
    </section>
  );
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayMapView({routes, company, userPosition, onReorderPendingStops}: TodayMapViewProps) {
  const [reorderOpen, setReorderOpen] = useState(false);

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

  const reorderableRoutes = useMemo(
    () => visibleRoutes.filter((route) => route.stops.filter((stop) => stop.status === 'pendente').length > 1),
    [visibleRoutes]
  );

  useEffect(() => {
    if (reorderableRoutes.length === 0) setReorderOpen(false);
  }, [reorderableRoutes.length]);

  return (
    <section className="fixed inset-x-0 top-[53px] bottom-[57px] z-20 bg-[#0d100e]">
      <Suspense fallback={<div className="h-full w-full animate-pulse bg-[#141a15]" />}>
        <AppMap
          mode="route"
          stops={stops}
          company={company}
          currentDestinationStopId={currentDestinationStopId}
          userPosition={userPosition}
          className="h-full w-full"
        />
      </Suspense>

      {reorderableRoutes.length > 0 && (
        <button
          type="button"
          onClick={() => setReorderOpen(true)}
          aria-label="Reorganizar rota"
          className="absolute top-3 left-3 z-[1000] inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#ff873f] bg-[#111612]/95 px-3.5 text-xs font-bold text-[#ff9b5f] shadow-lg shadow-black/30 backdrop-blur-sm"
        >
          <ListOrdered className="h-4 w-4" />
          Reorganizar rota
        </button>
      )}

      {reorderOpen && (
        <div
          role="presentation"
          className="absolute inset-0 z-[1100] flex items-end bg-black/55"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setReorderOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-reorder-title"
            className="max-h-[76vh] w-full overflow-hidden rounded-t-2xl border-t border-[#394539] bg-[#151a16] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#283129] px-4 py-3">
              <div>
                <h2 id="map-reorder-title" className="text-base font-bold text-[#f3f5f2]">Reorganizar rota</h2>
                <p className="mt-0.5 text-xs text-[#9aa59c]">Segure a alça e arraste a parada.</p>
              </div>
              <button
                type="button"
                onClick={() => setReorderOpen(false)}
                aria-label="Fechar reorganização"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9aa59c] hover:bg-[#202721] hover:text-[#f3f5f2]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[calc(76vh-70px)] space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
              {reorderableRoutes.map((route) => (
                <MapRouteReorderList
                  key={route.id}
                  route={route}
                  onReorderPendingStops={onReorderPendingStops}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

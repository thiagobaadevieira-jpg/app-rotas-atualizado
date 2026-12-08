import {lazy, Suspense, useMemo} from 'react';
import type {CompanyLocation, Coordinates, RoutePlan, RouteStop} from '../types.ts';

const AppMap = lazy(() => import('./AppMap.tsx')
  .then((module) => ({default: module.AppMap})));

interface TodayMapViewProps {
  routes: RoutePlan[];
  company: CompanyLocation | null;
  userPosition: Coordinates | null;
}

function localDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function TodayMapView({routes, company, userPosition}: TodayMapViewProps) {
  const {stops, currentDestinationStopId} = useMemo(() => {
    const today = localDay(new Date().toISOString());
    const routesFromToday = routes.filter((route) => localDay(route.createdAt) === today);
    const activeFallback = routes
      .filter((route) => route.status !== 'finalizada' && route.stops.some((stop) => stop.status === 'pendente'))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 1);
    const visibleRoutes = routesFromToday.length > 0 ? routesFromToday : activeFallback;
    const routeStops: RouteStop[] = visibleRoutes.flatMap((route) => route.stops);
    const currentRoute = visibleRoutes.find((route) =>
      route.stops.some((stop) => stop.stopId === route.currentDestinationStopId && stop.status === 'pendente')
    );
    return {
      stops: routeStops,
      currentDestinationStopId: currentRoute?.currentDestinationStopId || null,
    };
  }, [routes]);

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
    </section>
  );
}

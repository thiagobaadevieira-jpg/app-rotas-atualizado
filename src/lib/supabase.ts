import {createClient} from '@supabase/supabase-js';
import type {CompanyLocation, Marmoraria, RoutePlan, RouteStop, WhatsAppTemplate} from '../types.ts';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
export const supabase = url && key ? createClient(url, key) : null;

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'motorista';
  active: boolean;
}

export interface AppData {
  marmorarias: Marmoraria[];
  routes: RoutePlan[];
  templates: WhatsAppTemplate[];
  company: CompanyLocation | null;
  home: CompanyLocation | null;
}

interface BootstrapPayload {
  profile: Profile | null;
  marmorarias: Record<string, any>[];
  routes: Record<string, any>[];
  stops: Record<string, any>[];
  templates: Record<string, any>[];
  settings: Record<string, any> | null;
}

function client() {
  if (!supabase) throw new Error('Configure as variáveis do Supabase para entrar.');
  return supabase;
}

function checked<T>(result: {data: T; error: {message: string} | null}): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function loadProfile(userId: string): Promise<Profile> {
  const data = checked(await client().from('profiles').select('id,username,display_name,role,active').eq('id', userId).single());
  if (!data || !data.active) throw new Error('Usuário sem acesso ativo ao aplicativo.');
  return data as Profile;
}

function appDataFromRows(
  marmRows: Record<string, any>[],
  routeRows: Record<string, any>[],
  stopRows: Record<string, any>[],
  templateRows: Record<string, any>[],
  setting: Record<string, any> | null,
): AppData {
  const stopsByRoute = new Map<string, RouteStop[]>();
  for (const s of stopRows) {
    const list = stopsByRoute.get(s.route_id) || [];
    list.push({stopId: s.stop_id, marmorariaId: s.marmoraria_id || '', nome: s.nome,
      cidade: s.cidade, telefone: s.telefone, lat: s.lat, lng: s.lng,
      status: s.status, updatedAt: s.updated_at || undefined});
    stopsByRoute.set(s.route_id, list);
  }
  return {
    marmorarias: marmRows.map((m) => ({id: m.id, nome: m.nome,
      cidade: m.cidade, telefone: m.telefone, lat: m.lat, lng: m.lng,
      createdAt: m.created_at, updatedAt: m.updated_at})),
    routes: routeRows.map((r) => ({id: r.id, nome: r.nome,
      status: r.status, stops: stopsByRoute.get(r.id) || [],
      currentDestinationStopId: r.current_destination_stop_id,
      activeDriverName: r.active_driver_name, createdByUserId: r.created_by_user_id || '',
      createdByName: r.created_by_name || '', createdAt: r.created_at, updatedAt: r.updated_at})),
    templates: templateRows.map((t) => ({id: t.id, titulo: t.titulo, mensagem: t.mensagem})),
    company: setting?.company_name && Number.isFinite(setting.company_lat) && Number.isFinite(setting.company_lng)
      ? {name: setting.company_name, address: setting.company_address || '',
        lat: setting.company_lat, lng: setting.company_lng} : null,
    home: setting?.home_name && Number.isFinite(setting.home_lat) && Number.isFinite(setting.home_lng)
      ? {name: setting.home_name, address: '', lat: setting.home_lat, lng: setting.home_lng} : null,
  };
}

export async function loadAppBootstrap(userId: string): Promise<{profile: Profile; data: AppData}> {
  const payload = checked(await client().rpc('get_app_bootstrap')) as BootstrapPayload;
  if (!payload?.profile || payload.profile.id !== userId || !payload.profile.active) {
    throw new Error('Usuário sem acesso ativo ao aplicativo.');
  }
  const data = appDataFromRows(
      payload.marmorarias || [],
      payload.routes || [],
      payload.stops || [],
      payload.templates || [],
      payload.settings || null,
  );
  // Route and stop badges share the same snapshot in all views. This is optional
  // during rollout; unavailable timing data must not block route access.
  try {
    const ids = data.routes.map((route) => route.id);
    for (let start = 0; start < ids.length; start += 40) {
      const batch = ids.slice(start, start + 40);
      const [routeResult, stopResult, executionRouteResult, executionStopResult] = await Promise.all([
        client().from('route_timing').select('route_id,planned_return_at,predicted_return_at,actual_return_at,calculated_at').in('route_id', batch),
        client().from('route_stop_timing').select('route_id,stop_id,planned_at,predicted_at,actual_at').in('route_id', batch),
        client().from('route_execution_timing').select('route_id,departed_company_at,arrived_company_at,finished_at').in('route_id', batch),
        client().from('route_stop_execution_timing').select('route_id,stop_id,arrived_at,departed_at').in('route_id', batch),
      ]);
      if (routeResult.error || stopResult.error) break;
      const returns = new Map(routeResult.data.map((row) => [row.route_id, row]));
      const arrivals = new Map(stopResult.data.map((row) => [JSON.stringify([row.route_id,row.stop_id]), row]));
      const routeExecutions = executionRouteResult.error
        ? new Map() : new Map(executionRouteResult.data.map((row) => [row.route_id, row]));
      const stopExecutions = executionStopResult.error
        ? new Map() : new Map(executionStopResult.data.map((row) => [JSON.stringify([row.route_id,row.stop_id]), row]));
      for (const route of data.routes.slice(start, start + 40)) {
        const row = returns.get(route.id);
        if (row) {
          route.returnTiming = {planned: row.planned_return_at, predicted: row.predicted_return_at, actual: row.actual_return_at};
          route.departureAt = row.calculated_at;
        }
        const execution = routeExecutions.get(route.id);
        if (execution) route.executionTiming = {
          departedCompanyAt: execution.departed_company_at,
          arrivedCompanyAt: execution.arrived_company_at,
          finishedAt: execution.finished_at,
        };
        for (const stop of route.stops) {
          const timing = arrivals.get(JSON.stringify([route.id,stop.stopId]));
          if (timing) stop.timing = {planned: timing.planned_at, predicted: timing.predicted_at, actual: timing.actual_at};
          const executionTiming = stopExecutions.get(JSON.stringify([route.id,stop.stopId]));
          if (executionTiming) stop.executionTiming = {
            arrivedAt: executionTiming.arrived_at,
            departedAt: executionTiming.departed_at,
          };
        }
      }
    }
  } catch {
    // The existing bootstrap result remains usable.
  }
  return {profile: payload.profile, data};
}

export async function saveMarmoraria(m: Marmoraria) {
  checked(await client().from('marmorarias').upsert({id: m.id, nome: m.nome, cidade: m.cidade,
    telefone: m.telefone, lat: m.lat, lng: m.lng, created_at: m.createdAt, updated_at: m.updatedAt}));
}

export async function deleteMarmoraria(id: string) {
  checked(await client().from('marmorarias').delete().eq('id', id));
}

export async function saveRoute(route: RoutePlan, previousStopIds: string[] = []) {
  const db = client();
  checked(await db.from('routes').upsert({id: route.id, nome: route.nome, status: route.status,
    current_destination_stop_id: route.currentDestinationStopId, active_driver_name: route.activeDriverName,
    created_by_user_id: route.createdByUserId || null, created_by_name: route.createdByName || null,
    created_at: route.createdAt, updated_at: route.updatedAt}));
  if (route.stops.length) {
    checked(await db.from('route_stops').upsert(route.stops.map((s, sort_order) => ({
      stop_id: s.stopId, route_id: route.id, marmoraria_id: s.marmorariaId || null,
      sort_order, nome: s.nome, cidade: s.cidade, telefone: s.telefone,
      lat: s.lat, lng: s.lng, status: s.status, updated_at: s.updatedAt || null,
    }))));
  }
  const removed = previousStopIds.filter((id) => !route.stops.some((s) => s.stopId === id));
  if (removed.length) {
    const deleted = checked(await db.from('route_stops').delete().eq('route_id', route.id)
      .in('stop_id', removed).select('stop_id')) as {stop_id: string}[];
    if (deleted.length !== removed.length) {
      const remaining = checked(await db.from('route_stops').select('stop_id')
        .eq('route_id', route.id).in('stop_id', removed)) as {stop_id: string}[];
      if (remaining.length > 0) {
        throw new Error('Algumas paradas não foram removidas. Verifique se sua conta tem permissão e tente novamente.');
      }
    }
  }
}

export async function deleteRoute(id: string) {
  checked(await client().from('routes').delete().eq('id', id));
}

export async function saveTemplates(templates: WhatsAppTemplate[]) {
  const db = client();
  if (templates.length) checked(await db.from('whatsapp_templates').upsert(templates.map((t, sort_order) => ({
    id: t.id, titulo: t.titulo, mensagem: t.mensagem, sort_order,
  }))));
  const existing = checked(await db.from('whatsapp_templates').select('id')) as {id: string}[];
  const removed = existing.filter((t) => !templates.some((next) => next.id === t.id)).map((t) => t.id);
  if (removed.length) checked(await db.from('whatsapp_templates').delete().in('id', removed));
}

export async function saveCompany(company: CompanyLocation | null) {
  const db = client();
  if (company) checked(await db.from('app_settings').upsert({id: true, company_name: company.name,
    company_address: company.address, company_lat: company.lat, company_lng: company.lng,
    updated_at: new Date().toISOString()}));
  else checked(await db.from('app_settings').update({company_name: null, company_address: null,
    company_lat: null, company_lng: null, updated_at: new Date().toISOString()}).eq('id', true));
}

export async function saveHome(home: CompanyLocation | null) {
  const db = client();
  if (home) checked(await db.from('app_settings').upsert({id: true, home_name: home.name,
    home_lat: home.lat, home_lng: home.lng, updated_at: new Date().toISOString()}));
  else checked(await db.from('app_settings').update({home_name: null, home_lat: null,
    home_lng: null, updated_at: new Date().toISOString()}).eq('id', true));
}

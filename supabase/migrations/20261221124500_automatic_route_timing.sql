-- Close the canceled manual import path without removing any timing data.
revoke execute on function public.import_route_timing(text,text,jsonb) from public, anon, authenticated;

create table app_private.route_timing_credential (
  id boolean primary key default true check (id),
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  rotated_at timestamptz not null default clock_timestamp()
);
alter table app_private.route_timing_credential enable row level security;
revoke all on app_private.route_timing_credential from public, anon, authenticated, service_role;

-- Only active administrators can replace the hashed bot credential. Never log
-- or persist the raw token; it is generated on the admin's device.
create function public.set_route_timing_token(p_token_hash text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if coalesce(auth.role(),'')<>'authenticated' or coalesce(app_private."current_role"(),'')<>'admin' then
    raise exception using errcode='42501', message='Apenas administradores ativos podem configurar o webhook.';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode='22023', message='Credencial inválida.';
  end if;
  insert into app_private.route_timing_credential(id,token_hash) values(true,p_token_hash)
    on conflict(id) do update set token_hash=excluded.token_hash,rotated_at=clock_timestamp();
end;
$$;
revoke all on function public.set_route_timing_token(text) from public, anon, authenticated;
grant execute on function public.set_route_timing_token(text) to authenticated;

create function public.check_route_timing_token(p_token_hash text) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(auth.role(),'')='service_role'
    and coalesce(p_token_hash ~ '^[a-f0-9]{64}$',false)
    and exists(select 1 from app_private.route_timing_credential where id and token_hash=p_token_hash);
$$;
revoke all on function public.check_route_timing_token(text) from public, anon, authenticated;
grant execute on function public.check_route_timing_token(text) to service_role;

-- Only the authenticated edge callback can call this function. One transaction
-- validates membership before any changes and writes forecasts in freshness order.
create function public.apply_route_timing(p_route_id text, p_calculated_at timestamptz, p_return jsonb, p_stops jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_return_count integer := 0;
  v_stop_count integer := 0;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode='42501', message='not authorized';
  end if;
  if length(p_route_id) not between 1 and 200 or p_route_id is null or p_calculated_at is null
    or p_calculated_at > clock_timestamp()+interval '5 minutes'
    or p_stops is null or jsonb_typeof(p_stops) <> 'array'
    or jsonb_array_length(p_stops) > 300 then
    raise exception using errcode='22023', message='invalid timing update';
  end if;
  if not exists (select 1 from public.routes where id=p_route_id and status<>'finalizada') then
    raise exception using errcode='P0002', message='route not found';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_stops) as x(stop_id text, planned_at timestamptz, predicted_at timestamptz)
    left join public.route_stops s on s.stop_id=x.stop_id and s.route_id=p_route_id
    where s.stop_id is null or x.predicted_at is null
      or (x.planned_at is null and not exists (
        select 1 from public.route_stop_timing t where t.stop_id=x.stop_id and t.route_id=p_route_id
      ))
  ) then
    raise exception using errcode='22023', message='invalid stop or missing baseline';
  end if;
  if p_return is not null then
    if jsonb_typeof(p_return)<>'object' or p_return->>'predicted_at' is null or
      (p_return->>'planned_at' is null and not exists (select 1 from public.route_timing where route_id=p_route_id)) then
      raise exception using errcode='22023', message='missing return forecast or baseline';
    end if;
    insert into public.route_timing as t(route_id, planned_return_at, predicted_return_at, calculated_at)
    values(p_route_id, coalesce((select planned_return_at from public.route_timing where route_id=p_route_id),
      (p_return->>'planned_at')::timestamptz), (p_return->>'predicted_at')::timestamptz, p_calculated_at)
    on conflict (route_id) do update set predicted_return_at=excluded.predicted_return_at, calculated_at=excluded.calculated_at
    where t.actual_return_at is null and (t.calculated_at is null or t.calculated_at < excluded.calculated_at);
    get diagnostics v_return_count = row_count;
  end if;
  insert into public.route_stop_timing as t(route_id, stop_id, planned_at, predicted_at, calculated_at)
  select p_route_id,x.stop_id,coalesce(t0.planned_at,x.planned_at),x.predicted_at,p_calculated_at
  from jsonb_to_recordset(p_stops) as x(stop_id text, planned_at timestamptz, predicted_at timestamptz)
  join public.route_stops s on s.stop_id=x.stop_id and s.route_id=p_route_id and s.status='pendente'
  left join public.route_stop_timing t0 on t0.stop_id=x.stop_id and t0.route_id=p_route_id
  order by x.stop_id
  on conflict (stop_id) do update set predicted_at=excluded.predicted_at, calculated_at=excluded.calculated_at
  where t.route_id=p_route_id and t.actual_at is null and (t.calculated_at is null or t.calculated_at < excluded.calculated_at);
  get diagnostics v_stop_count = row_count;
  return jsonb_build_object('return_applied', v_return_count=1, 'stops_applied',v_stop_count);
end;
$$;
revoke all on function public.apply_route_timing(text,timestamptz,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.apply_route_timing(text,timestamptz,jsonb,jsonb) to service_role;


-- Read only the IDs and labels the Bot needs after creating a route in the app.
-- Do not expose phones, locations, driver profiles, or canceled deliveries.
create function public.lookup_route_timing(p_route_id text,p_route_date date) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
  v_routes jsonb;
  v_route jsonb;
  v_stops jsonb;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode='42501', message='not authorized';
  end if;
  if p_route_id is null and p_route_date is null then
    raise exception using errcode='22023', message='route id or date required';
  end if;
  if p_route_id is not null then
    select jsonb_build_object('route_id',id,'nome',nome,'status',status,
          'data',(created_at at time zone 'America/Sao_Paulo')::date)
    into v_route from public.routes where id=p_route_id and status<>'finalizada';
    if v_route is null then return jsonb_build_object('rota',null); end if;
  else
    select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb)
    into v_routes from (
      select id as route_id,nome,status,created_at
      from public.routes
      where created_at >= p_route_date::timestamp at time zone 'America/Sao_Paulo'
        and created_at < (p_route_date+1)::timestamp at time zone 'America/Sao_Paulo'
        and status<>'finalizada'
      order by created_at desc,id limit 13
    ) r;
    if jsonb_array_length(v_routes)<>1 then
      return jsonb_build_object('rota',null,'selecione_route_id',jsonb_array_length(v_routes)>1,'rotas',v_routes);
    end if;
    v_route:=v_routes->0;
  end if;
  select coalesce(jsonb_agg(to_jsonb(s) order by s.ordem,s.stop_id),'[]'::jsonb)
  into v_stops from (
    select stop_id,nome,sort_order as ordem,status
    from public.route_stops
    where route_id=v_route->>'route_id' and status='pendente'
    order by sort_order,stop_id limit 300
  ) s;
  return jsonb_build_object('rota',v_route,'paradas',v_stops);
end;
$$;
revoke all on function public.lookup_route_timing(text,date) from public, anon, authenticated;
grant execute on function public.lookup_route_timing(text,date) to service_role;

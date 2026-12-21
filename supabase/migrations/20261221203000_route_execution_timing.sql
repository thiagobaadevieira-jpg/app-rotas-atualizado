-- Store the real operational times sent by the route webhook separately from ETA forecasts.
create table public.route_execution_timing (
  route_id text primary key references public.routes(id) on delete cascade,
  departed_company_at timestamptz,
  arrived_company_at timestamptz,
  finished_at timestamptz,
  calculated_at timestamptz not null,
  check (departed_company_at is not null or arrived_company_at is not null or finished_at is not null)
);

create table public.route_stop_execution_timing (
  route_id text not null references public.routes(id) on delete cascade,
  stop_id text primary key references public.route_stops(stop_id) on delete cascade,
  arrived_at timestamptz,
  departed_at timestamptz,
  calculated_at timestamptz not null,
  check (arrived_at is not null or departed_at is not null)
);

create index route_stop_execution_timing_route_id_idx
  on public.route_stop_execution_timing(route_id);

alter table public.route_execution_timing enable row level security;
alter table public.route_stop_execution_timing enable row level security;
revoke all on public.route_execution_timing, public.route_stop_execution_timing
  from public, anon, authenticated;
grant select on public.route_execution_timing, public.route_stop_execution_timing to authenticated;
grant select, insert, update on public.route_execution_timing, public.route_stop_execution_timing to service_role;

create policy route_execution_timing_read
  on public.route_execution_timing for select to authenticated
  using (exists (select 1 from public.routes r where r.id = route_execution_timing.route_id));

create policy route_stop_execution_timing_read
  on public.route_stop_execution_timing for select to authenticated
  using (exists (
    select 1 from public.route_stops s
    where s.stop_id = route_stop_execution_timing.stop_id
      and s.route_id = route_stop_execution_timing.route_id
  ));

create function public.apply_route_execution_timing(
  p_route_id text,
  p_calculated_at timestamptz,
  p_departed_company_at timestamptz,
  p_arrived_company_at timestamptz,
  p_finished_at timestamptz,
  p_stops jsonb
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_route_count integer := 0;
  v_stop_count integer := 0;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception using errcode='42501', message='not authorized';
  end if;

  if p_route_id is null or length(p_route_id) not between 1 and 200
    or p_calculated_at is null
    or p_calculated_at > clock_timestamp() + interval '5 minutes'
    or p_stops is null or jsonb_typeof(p_stops) <> 'array'
    or jsonb_array_length(p_stops) > 300
    or (p_departed_company_at is null and p_arrived_company_at is null
      and p_finished_at is null and jsonb_array_length(p_stops) = 0) then
    raise exception using errcode='22023', message='invalid execution timing update';
  end if;

  if not exists (select 1 from public.routes where id = p_route_id) then
    raise exception using errcode='P0002', message='route not found';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_stops) as x(stop_id text, arrived_at timestamptz, departed_at timestamptz)
    left join public.route_stops s on s.stop_id = x.stop_id and s.route_id = p_route_id
    where s.stop_id is null or (x.arrived_at is null and x.departed_at is null)
  ) then
    raise exception using errcode='22023', message='invalid execution stop';
  end if;

  if p_departed_company_at is not null or p_arrived_company_at is not null or p_finished_at is not null then
    insert into public.route_execution_timing as t(
      route_id, departed_company_at, arrived_company_at, finished_at, calculated_at
    )
    values (
      p_route_id, p_departed_company_at, p_arrived_company_at, p_finished_at, p_calculated_at
    )
    on conflict (route_id) do update set
      departed_company_at = coalesce(excluded.departed_company_at, t.departed_company_at),
      arrived_company_at = coalesce(excluded.arrived_company_at, t.arrived_company_at),
      finished_at = coalesce(excluded.finished_at, t.finished_at),
      calculated_at = excluded.calculated_at
    where t.calculated_at <= excluded.calculated_at;
    get diagnostics v_route_count = row_count;
  end if;

  insert into public.route_stop_execution_timing as t(
    route_id, stop_id, arrived_at, departed_at, calculated_at
  )
  select p_route_id, x.stop_id, x.arrived_at, x.departed_at, p_calculated_at
  from jsonb_to_recordset(p_stops) as x(stop_id text, arrived_at timestamptz, departed_at timestamptz)
  on conflict (stop_id) do update set
    arrived_at = coalesce(excluded.arrived_at, t.arrived_at),
    departed_at = coalesce(excluded.departed_at, t.departed_at),
    calculated_at = excluded.calculated_at
  where t.route_id = p_route_id and t.calculated_at <= excluded.calculated_at;
  get diagnostics v_stop_count = row_count;

  return jsonb_build_object('route_applied', v_route_count = 1, 'stops_applied', v_stop_count);
end;
$$;
revoke all on function public.apply_route_execution_timing(text,timestamptz,timestamptz,timestamptz,timestamptz,jsonb)
  from public, anon, authenticated;
grant execute on function public.apply_route_execution_timing(text,timestamptz,timestamptz,timestamptz,timestamptz,jsonb)
  to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    begin
      alter publication supabase_realtime add table public.route_execution_timing, public.route_stop_execution_timing;
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;
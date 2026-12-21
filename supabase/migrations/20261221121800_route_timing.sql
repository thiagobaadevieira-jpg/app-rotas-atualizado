-- Keep imported timing separate from the app's offline route writes.
create table public.route_timing (
  route_id text primary key references public.routes(id) on delete cascade,
  planned_return_at timestamptz not null,
  predicted_return_at timestamptz,
  actual_return_at timestamptz,
  calculated_at timestamptz
);
create table public.route_stop_timing (
  route_id text not null references public.routes(id) on delete cascade,
  stop_id text primary key references public.route_stops(stop_id) on delete cascade,
  planned_at timestamptz not null,
  predicted_at timestamptz,
  actual_at timestamptz,
  calculated_at timestamptz
);
create index route_stop_timing_route_id_idx on public.route_stop_timing(route_id);
alter table public.route_timing enable row level security;
alter table public.route_stop_timing enable row level security;
revoke all on public.route_timing, public.route_stop_timing from public, anon, authenticated;
grant select on public.route_timing, public.route_stop_timing to authenticated;
grant select, insert, update on public.route_timing, public.route_stop_timing to service_role;
create policy route_timing_read on public.route_timing for select to authenticated
  using (exists (select 1 from public.routes r where r.id = route_timing.route_id));
create policy route_stop_timing_read on public.route_stop_timing for select to authenticated
  using (exists (select 1 from public.route_stops s where s.stop_id = route_stop_timing.stop_id and s.route_id = route_stop_timing.route_id));

-- Actual at the app's explicit completion event, not at later edits to the row.
create function app_private.route_timing_complete_stop() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status is distinct from new.status and new.status = 'concluida' then
    update public.route_stop_timing set actual_at=coalesce(actual_at,new.updated_at,clock_timestamp())
    where stop_id=new.stop_id and route_id=new.route_id;
  elsif old.status is distinct from new.status and new.status = 'pendente' then
    update public.route_stop_timing set actual_at=null, predicted_at=null, calculated_at=null
    where stop_id=new.stop_id and route_id=new.route_id;
  end if;
  return new;
end;
$$;
revoke all on function app_private.route_timing_complete_stop() from public, anon, authenticated;
create trigger route_timing_complete_stop after update of status on public.route_stops
  for each row execute function app_private.route_timing_complete_stop();


-- Staff can read the two tables, but only an active admin can import, after review.
-- Require exact stop IDs of pending stops on the chosen route. The browser cannot write timing directly.
create function public.import_route_timing(p_route_id text,p_return_time text,p_stops jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_route_day date;
  v_route_status text;
  v_clock time;
  v_last time;
  v_day_offset integer := 0;
  v_new timestamptz;
  v_old timestamptz;
  v_stop_id text;
  v_item jsonb;
  v_stop_count integer := 0;
  v_return_count integer := 0;
  v_now timestamptz := clock_timestamp();
  v_format constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if coalesce(auth.role(),'') <> 'authenticated' or
     coalesce(app_private."current_role"(),'') <> 'admin' then
    raise exception using errcode='42501', message='Apenas administradores ativos podem importar horários.';
  end if;
  if p_route_id is null or length(p_route_id) not between 1 and 200 or
     p_stops is null or jsonb_typeof(p_stops) <> 'array' then
    raise exception using errcode='22023', message='Selecione uma rota e informe os horários.';
  end if;
  if jsonb_array_length(p_stops)>300 or
     (p_return_time is null and jsonb_array_length(p_stops)=0) or
     (p_return_time is not null and p_return_time !~ v_format) then
    raise exception using errcode='22023', message='Lista vazia, muito longa ou com horário de retorno inválido.';
  end if;
  select (r.created_at at time zone 'America/Sao_Paulo')::date,r.status
  into v_route_day,v_route_status
  from public.routes r where r.id=p_route_id for no key update;
  if not found or v_route_day is null or v_route_status='finalizada' then
    raise exception using errcode='P0002', message='Rota não encontrada ou já finalizada.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_stops) item
    where jsonb_typeof(item) <> 'object' or item->>'stop_id' is null
      or length(item->>'stop_id') not between 1 and 200
      or item->>'time' is null or item->>'time' !~ v_format
  ) or exists (
    select 1 from jsonb_array_elements(p_stops) item group by item->>'stop_id' having count(*)>1
  ) then
    raise exception using errcode='22023', message='A lista contém uma parada inválida, repetida ou com horário inválido.';
  end if;

  for v_item in select item from jsonb_array_elements(p_stops) with ordinality t(item,n) order by n
  loop
    v_stop_id:=v_item->>'stop_id';
    -- Lock the stop so a concurrent completion cannot be overwritten.
    perform 1 from public.route_stops s
      where s.stop_id=v_stop_id and s.route_id=p_route_id and s.status='pendente' for no key update;
    if not found then
      raise exception using errcode='22023', message='Uma parada não pertence à rota ou deixou de estar pendente. Revise antes de importar.';
    end if;
    v_clock:=(v_item->>'time')::time;
    if v_last is not null and v_last-v_clock>interval '12 hours' then
      v_day_offset:=v_day_offset+1;
    end if;
    if v_day_offset>1 then
      raise exception using errcode='22023', message='Revise a ordem dos horários da rota.';
    end if;
    v_last:=v_clock;
    v_new:=((v_route_day+v_day_offset)+v_clock) at time zone 'America/Sao_Paulo';
    select planned_at into v_old from public.route_stop_timing where stop_id=v_stop_id;
    if v_old is not null then
      -- With HH:MM only, use the closest date to the existing baseline near midnight.
      if v_new-v_old>interval '12 hours' then v_new:=v_new-interval '1 day';
      elsif v_old-v_new>interval '12 hours' then v_new:=v_new+interval '1 day';
      end if;
    end if;
    insert into public.route_stop_timing as t(route_id,stop_id,planned_at,predicted_at,calculated_at)
    values(p_route_id,v_stop_id,v_new,v_new,v_now)
    on conflict(stop_id) do update set predicted_at=excluded.predicted_at,calculated_at=excluded.calculated_at
    where t.route_id=p_route_id and t.actual_at is null and t.predicted_at is distinct from excluded.predicted_at;
    v_stop_count:=v_stop_count+1;
  end loop;

  if p_return_time is not null then
    v_clock:=p_return_time::time;
    if v_last is not null and v_last-v_clock>interval '12 hours' then
      v_day_offset:=v_day_offset+1;
    end if;
    if v_day_offset>1 then
      raise exception using errcode='22023', message='Revise a ordem dos horários da rota.';
    end if;
    v_new:=((v_route_day+v_day_offset)+v_clock) at time zone 'America/Sao_Paulo';
    select planned_return_at into v_old from public.route_timing where route_id=p_route_id;
    if v_old is not null then
      if v_new-v_old>interval '12 hours' then v_new:=v_new-interval '1 day';
      elsif v_old-v_new>interval '12 hours' then v_new:=v_new+interval '1 day';
      end if;
    end if;
    insert into public.route_timing as t(route_id,planned_return_at,predicted_return_at,calculated_at)
    values(p_route_id,v_new,v_new,v_now)
    on conflict(route_id) do update set predicted_return_at=excluded.predicted_return_at,calculated_at=excluded.calculated_at
    where t.actual_return_at is null and t.predicted_return_at is distinct from excluded.predicted_return_at;
    v_return_count:=1;
  end if;
  return jsonb_build_object('ok',true,'stops',v_stop_count,'return_imported',v_return_count=1);
end;
$$;
revoke all on function public.import_route_timing(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.import_route_timing(text,text,jsonb) to authenticated;

-- Reuse the app's existing debounced realtime refresh when available.
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    execute 'alter publication supabase_realtime add table public.route_timing, public.route_stop_timing';
  end if;
end;
$$;

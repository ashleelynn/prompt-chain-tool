-- Prompt Chain Tool: lets superadmins create, edit, delete and reorder prompt chains and their steps.
-- Run once in the Supabase SQL Editor (project xrcsimijvzpwurnowbtu). Safe to re-run.
-- Works with humor-admin/supabase/chain-editor-personas.sql (save_chain_steps and the deferrable
-- (chain_id, position) rule). Either can run first; neither breaks the other.
--
-- Before this, prompt_chains and prompt_chain_steps were read-only for everyone (the chains were seeded by SQL).
-- After it, only profiles.is_superadmin = true can write; the booth still only reads.

-- 1. Superadmin-only writes on chains and steps, and adding a new chain to the mix.
grant insert, update, delete on public.prompt_chains, public.prompt_chain_steps to authenticated;
grant insert on public.prompt_chain_mix to authenticated;

drop policy if exists "Superadmins add" on public.prompt_chains;
drop policy if exists "Superadmins edit" on public.prompt_chains;
drop policy if exists "Superadmins delete" on public.prompt_chains;
drop policy if exists "Superadmins add" on public.prompt_chain_steps;
drop policy if exists "Superadmins edit" on public.prompt_chain_steps;
drop policy if exists "Superadmins delete" on public.prompt_chain_steps;
drop policy if exists "Superadmins add to the mix" on public.prompt_chain_mix;

create policy "Superadmins add" on public.prompt_chains for insert to authenticated
  with check ((select public.is_superadmin()));
create policy "Superadmins edit" on public.prompt_chains for update to authenticated
  using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
create policy "Superadmins delete" on public.prompt_chains for delete to authenticated
  using ((select public.is_superadmin()));
create policy "Superadmins add" on public.prompt_chain_steps for insert to authenticated
  with check ((select public.is_superadmin()));
create policy "Superadmins edit" on public.prompt_chain_steps for update to authenticated
  using ((select public.is_superadmin())) with check ((select public.is_superadmin()));
create policy "Superadmins delete" on public.prompt_chain_steps for delete to authenticated
  using ((select public.is_superadmin()));
create policy "Superadmins add to the mix" on public.prompt_chain_mix for insert to authenticated
  with check ((select public.is_superadmin()));

-- 2. Step order. unique (chain_id, position) plus "position between 1 and 50" means two steps can't
--    simply swap numbers, so these functions do it in one transaction. They run as the caller
--    (security invoker), so the policies above still apply, and they check is_superadmin() too.

create or replace function public.move_prompt_chain_step(p_step_id bigint, p_to int)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_chain bigint;
  v_from int;
  v_max int;
  v_free int;
  r record;
begin
  if not public.is_superadmin() then
    raise exception 'Superadmins only' using errcode = '42501';
  end if;
  select chain_id, position into v_chain, v_from from public.prompt_chain_steps where id = p_step_id;
  if v_chain is null then raise exception 'Step not found'; end if;
  perform 1 from public.prompt_chain_steps where chain_id = v_chain for update;
  select max(position) into v_max from public.prompt_chain_steps where chain_id = v_chain;
  p_to := greatest(1, least(p_to, v_max));
  if p_to = v_from then return; end if;

  -- Park the moving step on a free number (0 and negatives break the position check).
  select s into v_free from generate_series(1, 50) s
  where s not in (select position from public.prompt_chain_steps where chain_id = v_chain)
  order by s desc limit 1;
  if v_free is null then raise exception 'A chain with 50 steps can''t be reordered'; end if;
  update public.prompt_chain_steps set position = v_free where id = p_step_id;

  if p_to < v_from then
    for r in select id from public.prompt_chain_steps
             where chain_id = v_chain and position >= p_to and position < v_from and id <> p_step_id
             order by position desc loop
      update public.prompt_chain_steps set position = position + 1 where id = r.id;
    end loop;
  else
    for r in select id from public.prompt_chain_steps
             where chain_id = v_chain and position > v_from and position <= p_to and id <> p_step_id
             order by position asc loop
      update public.prompt_chain_steps set position = position - 1 where id = r.id;
    end loop;
  end if;
  update public.prompt_chain_steps set position = p_to where id = p_step_id;
end;
$$;

create or replace function public.delete_prompt_chain_step(p_step_id bigint)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_chain bigint;
  v_pos int;
  r record;
begin
  if not public.is_superadmin() then
    raise exception 'Superadmins only' using errcode = '42501';
  end if;
  delete from public.prompt_chain_steps where id = p_step_id returning chain_id, position into v_chain, v_pos;
  if v_chain is null then raise exception 'Step not found'; end if;
  -- Close the gap so the steps stay numbered 1, 2, 3…
  for r in select id from public.prompt_chain_steps where chain_id = v_chain and position > v_pos order by position asc loop
    update public.prompt_chain_steps set position = position - 1 where id = r.id;
  end loop;
end;
$$;

create or replace function public.add_prompt_chain_step(p_chain_id bigint, p_title text, p_template text, p_position int default null)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_max int;
  v_id bigint;
begin
  if not public.is_superadmin() then
    raise exception 'Superadmins only' using errcode = '42501';
  end if;
  perform 1 from public.prompt_chains where id = p_chain_id for update;
  if not found then raise exception 'Chain not found'; end if;
  select coalesce(max(position), 0) into v_max from public.prompt_chain_steps where chain_id = p_chain_id;
  if v_max >= 50 then raise exception 'A chain holds at most 50 steps'; end if;
  insert into public.prompt_chain_steps (chain_id, position, title, template)
  values (p_chain_id, v_max + 1, p_title, p_template) returning id into v_id;
  if p_position is not null and p_position <= v_max then
    perform public.move_prompt_chain_step(v_id, p_position);
  end if;
  return v_id;
end;
$$;

revoke execute on function public.move_prompt_chain_step(bigint, int) from public, anon;
revoke execute on function public.delete_prompt_chain_step(bigint) from public, anon;
revoke execute on function public.add_prompt_chain_step(bigint, text, text, int) from public, anon;
grant execute on function public.move_prompt_chain_step(bigint, int) to authenticated;
grant execute on function public.delete_prompt_chain_step(bigint) to authenticated;
grant execute on function public.add_prompt_chain_step(bigint, text, text, int) to authenticated;

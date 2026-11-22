-- O primeiro usuário a entrar vira dono; depois disso a função não faz nada.
-- Só o service_role (servidor) pode chamar.
create function claim_first_dono(p_user uuid, p_name text) returns boolean
  language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('claim_first_dono'));
  if exists (select 1 from members) then return false; end if;
  insert into members(user_id, name, role) values (p_user, p_name, 'dono');
  return true;
end $$;

revoke all on function claim_first_dono(uuid, text) from public, anon, authenticated;
grant execute on function claim_first_dono(uuid, text) to service_role;

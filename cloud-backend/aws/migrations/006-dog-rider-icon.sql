-- Extend the existing profile allowlist without changing profile or ride state.
do $migration$
declare
  definition text := pg_get_functiondef('public.oos_rider_command(text,text,jsonb)'::regprocedure);
  previous text := $icons$'crown','car','truck','cheese','motorcycle')$icons$;
  expanded text := $icons$'crown','car','truck','cheese','motorcycle','dog')$icons$;
begin
  if strpos(definition, expanded) > 0 then return; end if;
  if (length(definition) - length(replace(definition, previous, ''))) <> length(previous) then
    raise exception 'The rider icon allowlist could not be located';
  end if;
  execute replace(definition, previous, expanded);
end;
$migration$;

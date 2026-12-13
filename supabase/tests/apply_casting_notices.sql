\set ON_ERROR_STOP on
-- apply_casting_notices: ensemble casting changes replace exactly one assignment row.
begin;
insert into auth.users (id) values ('00000000-0000-4000-8000-000000000011');
-- 201: casting board, 202 and 203: notice uploads
insert into uploads(id, show_id, user_id) overriding system value values
 (201,'cshow','00000000-0000-4000-8000-000000000011'),
 (202,'cshow','00000000-0000-4000-8000-000000000011'),
 (203,'cshow','00000000-0000-4000-8000-000000000011');
insert into upload_images(id,upload_id,storage_path,position) overriding system value values (201,201,'board',0);
insert into slots(id,show_id,date,time) overriding system value values
 (201,'cshow','2026-12-20','14:00'),
 (202,'cshow','2026-12-20','19:00');
insert into assignments(id,upload_id,slot_id,role_name_raw,actor_name_raw,upload_image_id) overriding system value values
 (2011,201,201,'chorus','A',201),(2012,201,201,'chorus','B',201),
 (2013,201,201,'chorus','C',201),(2014,201,201,'chorus','D',201),
 (2015,201,201,'lead','L1',201),
 (2021,201,202,'chorus','A',201),(2022,201,202,'chorus','B',201),
 (2023,201,202,'chorus','C',201),(2024,201,202,'chorus','D',201);

create function pg_temp.chorus(p_slot bigint) returns text language sql as $$
  select string_agg(actor_name_raw, ',' order by id) from assignments
  where upload_id = 201 and slot_id = p_slot and role_name_raw = 'chorus';
$$;

do $$
declare v_result jsonb;
begin
  -- One chorus member out of four changes; the other three rows stay.
  v_result := apply_casting_notices(202, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2011,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"A","actor":"E","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 1 or (v_result->>'skipped_casting_changes')::int <> 0 then
    raise exception 'single member change result: %', v_result;
  end if;
  if pg_temp.chorus(201) <> 'E,B,C,D' then raise exception 'single member change rows: %', pg_temp.chorus(201); end if;

  -- Two members of the same chorus change in one performance.
  v_result := apply_casting_notices(202, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2021,"upload_id":201,"slot_id":202,"role":"chorus","previous_actor":"A","actor":"E","actor_id":null},
      {"assignment_id":2022,"upload_id":201,"slot_id":202,"role":"chorus","previous_actor":"B","actor":"F","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 2 then raise exception 'two member change result: %', v_result; end if;
  if pg_temp.chorus(202) <> 'E,F,C,D' then raise exception 'two member change rows: %', pg_temp.chorus(202); end if;

  -- Applying the same change again is skipped without error.
  v_result := apply_casting_notices(202, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2011,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"A","actor":"E","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 0 or (v_result->>'skipped_casting_changes')::int <> 1 then
    raise exception 'reapply result: %', v_result;
  end if;
  if pg_temp.chorus(201) <> 'E,B,C,D' then raise exception 'reapply rows: %', pg_temp.chorus(201); end if;

  -- History keeps only the changed row and records its assignment_id.
  if exists(select 1 from casting_edits where action = 'change_actor' and jsonb_array_length(before) <> 1) then
    raise exception 'before must hold exactly one row';
  end if;
  if not exists(select 1 from casting_edits where action = 'change_actor'
      and (target->>'assignment_id')::bigint = 2011
      and before = '[{"actor_name_raw":"A","actor_id":null}]'::jsonb) then
    raise exception 'target assignment_id or before missing';
  end if;
  if (select count(*) from casting_edits where action = 'change_actor') <> 3 then
    raise exception 'unexpected history count';
  end if;

  -- Legacy payload without assignment_id still works for a single-actor role.
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"upload_id":201,"slot_id":201,"role":"lead","actor":"L2","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 1 then raise exception 'legacy single row result: %', v_result; end if;
  if not exists(select 1 from assignments where id = 2015 and actor_name_raw = 'L2') then
    raise exception 'legacy single row not changed';
  end if;

  -- Legacy payload for a multi-actor role is skipped instead of failing.
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"upload_id":201,"slot_id":201,"role":"chorus","actor":"Z","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 0 or (v_result->>'skipped_casting_changes')::int <> 1 then
    raise exception 'legacy multi row result: %', v_result;
  end if;
  if pg_temp.chorus(201) <> 'E,B,C,D' then raise exception 'legacy multi row changed rows'; end if;

  -- A unique violation skips only that change; the rest of the call is saved.
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2013,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"C","actor":"B","actor_id":null},
      {"assignment_id":2014,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"D","actor":"G","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 1 or (v_result->>'skipped_casting_changes')::int <> 1 then
    raise exception 'unique violation result: %', v_result;
  end if;
  if pg_temp.chorus(201) <> 'E,B,C,G' then raise exception 'unique violation rows: %', pg_temp.chorus(201); end if;

  -- A stale previous actor (another change landed first) is skipped.
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2023,"upload_id":201,"slot_id":202,"role":"chorus","previous_actor":"X","actor":"H","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 0 then raise exception 'stale previous actor applied: %', v_result; end if;

  -- An assignment_id that does not match the slot or role is skipped.
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2023,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"C","actor":"H","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 0 then raise exception 'mismatched assignment applied: %', v_result; end if;
end $$;

-- Deleting a notice upload restores only the rows it changed.
delete from uploads where id = 202;
do $$ begin
  if pg_temp.chorus(201) <> 'A,B,C,G' then raise exception 'restore slot 201: %', pg_temp.chorus(201); end if;
  if pg_temp.chorus(202) <> 'A,B,C,D' then raise exception 'restore slot 202: %', pg_temp.chorus(202); end if;
  if not exists(select 1 from assignments where id = 2015 and actor_name_raw = 'L2') then
    raise exception 'other upload change reverted';
  end if;
end $$;

-- Reverting a single change restores only that row.
select revert_casting_edit(id, null) from casting_edits
where cause_upload_id = 203 and action = 'change_actor' and (target->>'assignment_id')::bigint = 2014;
do $$ begin
  if pg_temp.chorus(201) <> 'A,B,C,D' then raise exception 'revert single row: %', pg_temp.chorus(201); end if;
  if not exists(select 1 from assignments where id = 2015 and actor_name_raw = 'L2') then
    raise exception 'revert touched another row';
  end if;
end $$;

-- A newer casting board for the slot makes the older upload stale; the change is skipped.
insert into uploads(id, show_id, user_id) overriding system value values (204,'cshow','00000000-0000-4000-8000-000000000011');
insert into upload_images(id,upload_id,storage_path,position) overriding system value values (204,204,'board2',0);
insert into assignments(upload_id,slot_id,role_name_raw,actor_name_raw,upload_image_id) values (204,201,'chorus','A',204);
do $$
declare v_result jsonb;
begin
  v_result := apply_casting_notices(203, '{}'::bigint[], '{}'::bigint[],
    '[{"assignment_id":2012,"upload_id":201,"slot_id":201,"role":"chorus","previous_actor":"B","actor":"K","actor_id":null}]'::jsonb);
  if (v_result->>'casting_changes')::int <> 0 or (v_result->>'skipped_casting_changes')::int <> 1 then
    raise exception 'stale upload result: %', v_result;
  end if;
  if not exists(select 1 from assignments where id = 2012 and actor_name_raw = 'B') then
    raise exception 'stale upload row changed';
  end if;
end $$;
rollback;

-- 캐스팅 변경 공지를 assignment 행 하나 단위로 적용한다.
-- 앙상블처럼 한 배역에 배우가 여럿이면 기존 함수가 같은 배역의 모든 행을 새 배우로 바꾸려다
-- (upload_id, slot_id, role_name_raw, actor_name_raw) unique 제약에 걸려 저장 전체가 실패했다.
--
-- 하위 호환:
-- - assignment_id가 있으면 그 행만 잠그고 공연, 업로드, 회차, 배역, 현재 업로드 여부를 다시 확인한다.
-- - assignment_id가 없는 이전 형식 payload는 해당 업로드, 회차, 배역의 행이 정확히 하나일 때만 적용한다.
-- - unique 위반은 그 변경 한 건만 건너뛰고 나머지 저장은 계속한다.
--
-- casting_edits.before에는 바뀐 행 하나만 남기고 target에 assignment_id를 기록한다.
-- 되돌리기 함수(revert_casting_edit)는 이번 마이그레이션에서 다시 정의하지 않는다.
create or replace function apply_casting_notices(
  p_upload_id bigint,
  p_slot_ids bigint[],
  p_event_ids bigint[],
  p_casting_changes jsonb
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_show_id text;
  v_user_id uuid;
  v_slot_count int;
  v_event_count int;
  v_change_count int := 0;
  v_skipped_count int := 0;
  v_change jsonb;
  v_assignment_id bigint;
  v_upload_id bigint;
  v_slot_id bigint;
  v_role text;
  v_actor text;
  v_actor_id bigint;
  v_previous_actor text;
  v_row assignments%rowtype;
  v_candidates bigint[];
begin
  select show_id, user_id into v_show_id, v_user_id from uploads where id = p_upload_id;

  if v_show_id is null then
    raise exception 'upload % not found', p_upload_id;
  end if;

  with cancelled as (
    update slots set cancelled_at = now()
    where id = any(p_slot_ids) and show_id = v_show_id and cancelled_at is null
    returning id
  )
  insert into casting_edits (show_id, user_id, source, cause_upload_id, action, target)
  select v_show_id, v_user_id, 'notice', p_upload_id, 'cancel_slot', jsonb_build_object('slot_id', id)
  from cancelled;

  get diagnostics v_slot_count = row_count;

  with cancelled as (
    update events set cancelled_at = now()
    where id = any(p_event_ids) and show_id = v_show_id and cancelled_at is null
    returning id
  )
  insert into casting_edits (show_id, user_id, source, cause_upload_id, action, target)
  select v_show_id, v_user_id, 'notice', p_upload_id, 'cancel_event', jsonb_build_object('event_id', id)
  from cancelled;

  get diagnostics v_event_count = row_count;

  for v_change in select value from jsonb_array_elements(coalesce(p_casting_changes, '[]')) loop
    v_assignment_id := (v_change->>'assignment_id')::bigint;
    v_upload_id := (v_change->>'upload_id')::bigint;
    v_slot_id := (v_change->>'slot_id')::bigint;
    v_role := v_change->>'role';
    v_actor := v_change->>'actor';
    v_actor_id := (v_change->>'actor_id')::bigint;
    v_previous_actor := nullif(v_change->>'previous_actor', '');

    if v_upload_id is null or v_slot_id is null or v_role is null
       or v_actor is null or v_actor = '' then
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    if v_assignment_id is null then
      -- 이전 형식 payload: 배역 행이 정확히 하나일 때만 그 행을 바꾼다
      select array_agg(a.id order by a.id) into v_candidates
      from assignments a
      join slots s on s.id = a.slot_id
      where a.upload_id = v_upload_id
        and a.slot_id = v_slot_id
        and a.role_name_raw = v_role
        and s.show_id = v_show_id;

      if coalesce(array_length(v_candidates, 1), 0) <> 1 then
        v_skipped_count := v_skipped_count + 1;
        continue;
      end if;

      v_assignment_id := v_candidates[1];
    end if;

    select a.* into v_row
    from assignments a
    join slots s on s.id = a.slot_id
    join uploads u on u.id = a.upload_id
    where a.id = v_assignment_id
      and a.upload_id = v_upload_id
      and a.slot_id = v_slot_id
      and a.role_name_raw = v_role
      and s.show_id = v_show_id
      and u.show_id = v_show_id
    for update of a;

    if v_row.id is null
       -- 확인 화면 이후 더 새로운 캐스팅이 올라왔으면 지난 업로드는 바꾸지 않는다
       or current_upload_of_slot(v_show_id, v_slot_id) is distinct from v_upload_id
       -- 이미 반영됨
       or v_row.actor_name_raw = v_actor
       -- 다른 변경이 먼저 반영됨
       or (v_previous_actor is not null and v_row.actor_name_raw <> v_previous_actor) then
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    begin
      update assignments
      set actor_name_raw = v_actor,
          actor_id = v_actor_id,
          verified = false
      where id = v_row.id;

      insert into casting_edits (show_id, user_id, source, cause_upload_id, action, target, before, after)
      values (
        v_show_id, v_user_id, 'notice', p_upload_id, 'change_actor',
        jsonb_build_object(
          'upload_id', v_upload_id,
          'slot_id', v_slot_id,
          'role', v_role,
          'assignment_id', v_row.id
        ),
        jsonb_build_array(
          jsonb_build_object('actor_name_raw', v_row.actor_name_raw, 'actor_id', v_row.actor_id)
        ),
        jsonb_build_object('actor_name_raw', v_actor, 'actor_id', v_actor_id)
      );

      v_change_count := v_change_count + 1;
    exception when unique_violation then
      -- 같은 배역에 새 배우가 이미 있다. 이 변경만 건너뛴다
      v_skipped_count := v_skipped_count + 1;
    end;
  end loop;

  return jsonb_build_object(
    'cancelled_slots', v_slot_count,
    'cancelled_events', v_event_count,
    'casting_changes', v_change_count,
    'skipped_casting_changes', v_skipped_count
  );
end;
$$;

revoke execute on function apply_casting_notices(bigint, bigint[], bigint[], jsonb)
  from public, anon, authenticated;
grant execute on function apply_casting_notices(bigint, bigint[], bigint[], jsonb)
  to service_role;

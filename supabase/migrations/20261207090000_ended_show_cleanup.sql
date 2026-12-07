-- 공연이 끝난 뒤에도 남아 있던 캐스팅보드 원본과 포스터 썸네일을 정리한다.
-- 캐스팅/이벤트가 upload_images를 참조하므로 행은 지우지 않고 purged_at만 남긴다.
alter table upload_images add column purged_at timestamptz;

create index upload_images_unpurged_show_id_idx on upload_images (show_id)
  where purged_at is null;

-- 공연 종료 판정에 쓰는 기간 캐시. 폐막일이 가까운 공연만 크론이 다시 확인한다.
create table show_periods (
  show_id text primary key,
  period_start date not null,
  period_end date not null,
  synced_at timestamptz not null default now()
);

alter table show_periods enable row level security;
grant select, insert, update, delete on show_periods to service_role;

-- 검색할 때 그때그때 만드는 종료 공연 썸네일의 수명. null이면 계속 보관하는 썸네일이다.
alter table poster_thumbnails add column expires_at timestamptz;

create index poster_thumbnails_expires_at_idx on poster_thumbnails (expires_at)
  where expires_at is not null;

-- 크론이 어떤 공연에서 무엇을 얼마나 지웠는지 남긴다.
create table show_asset_purges (
  id bigint generated always as identity primary key,
  show_id text not null,
  casting_images integer not null default 0,
  poster_thumbnails integer not null default 0,
  purged_at timestamptz not null default now()
);

create index show_asset_purges_show_id_idx on show_asset_purges (show_id, purged_at desc);

alter table show_asset_purges enable row level security;
grant select, insert, delete on show_asset_purges to service_role;

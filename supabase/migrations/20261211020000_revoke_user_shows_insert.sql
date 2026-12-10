-- user_shows 직접 INSERT 차단.
-- 등록은 서버 액션(admin 클라이언트)만 거치게 해서 업로드 밴과 입력 검증을 우회할 수 없게 한다.
-- 코드 배포 후 적용할 것. 먼저 적용하면 구버전 코드의 등록이 실패한다.
revoke insert on public.user_shows from authenticated;

drop policy if exists "add own user shows" on public.user_shows;

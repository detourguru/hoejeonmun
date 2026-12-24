-- 이벤트 직접 등록은 원본 이미지 없이 저장하므로 upload_image_id를 비울 수 있게 한다.
-- 회차 직접 등록 때 assignments.upload_image_id를 푼 것과 같은 방식이다.
-- upload_id는 직접 등록도 uploads 행을 만들어 채우므로 그대로 둔다.
alter table events alter column upload_image_id drop not null;

// 키를 비워두면 "예시 모드"로 동작합니다 (데이터는 내 브라우저에만 저장).
// 여기에는 공개되어도 되는 값만 넣습니다. 비밀키(Secret, service_role)는 절대 넣지 마세요.
window.CONFIG = {
  NAVER_MAP_KEY: "bajrc5blwp",        // 네이버 클라우드 Maps의 Client ID
  SUPABASE_URL: "https://ypvxzlqhljpqlptwistl.supabase.co",         // 예: https://abcd.supabase.co
  SUPABASE_ANON_KEY: "sb_publishable_XC21hWfwzMYvu6VYrrb7KQ_hAsJWHlp",    // anon 또는 publishable 키
  OFFICE_NAME: "EBS",
  OFFICE_ADDRESS: "경기도 고양시 일산동구 한류월드로 281",
  OFFICE: { lat: 37.66, lng: 126.74 }, // 대략값. 지도 키를 넣으면 위 주소로 자동 보정
  WALK_LIMIT_MIN: 10
};

# LESSON MANAGER

레슨 과제(악보) 관리와 연습시간 기록용 PWA. FRET LAB v2.16.0의 오디오 엔진(박 스케줄러·드럼 샘플·장르별 드럼 리듬)을 재사용함

- 홈: 전체 누적 연습시간 · 날짜별 과제 폴더 · 새 과제 등록
- 과제 등록: 날짜(자동, 수정 가능) · 곡 제목 · 악보(PDF·이미지·사진 촬영) · 음원 · 동영상(이름만 기록)
- 연습 화면: 악보 보기(확대·축소·페이지 이동), BPM 조절, 드럼(8개 장르·장르별 리듬), 메트로놈, 음원 속도 조절 재생, 연습 타이머
- 기록: 곡별 누적 연습시간·연습 횟수, 여러 날 누적
- 백업·복원(악보·음원 포함)
- FRET LAB으로 연습 기록 보내기(v1.1.0): 설정 → 기록 복사 / 기록 파일 저장. 곡별 날짜·연습시간·횟수만 담긴 JSON을 FRET LAB 데이터 관리 → 레슨 기록 가져오기에 넣으면 Free practice로 기록됨

배포: GitHub Pages에 이 폴더 그대로 올리면 됨(빌드 과정 없음). 테스트: `npm test`

출처: 드럼 녹음 Pearl Master Studio Pack 1 by enoe (CC BY 3.0, sounds/CREDITS.txt) · pdf.js (Apache-2.0, vendor/pdfjs/LICENSE)

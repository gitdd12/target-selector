# 성향 조각 검사 (단독 HTML 판)

에브리타임 등에서 서비스에 붙이기 전에 쓰던 단독 검사 페이지의 원본이다. 문항과 대상의 기준은 `docs/성격조각_연구/척도_문항_v1.md`(.json)와 `src/lib/targets.ts`다.

- `head.html` 스타일, `body.html` 화면과 동작, `data.js` 문항·대상·버전, `icons.js` 대상 아이콘(SVG)
- 만들기: `python3 tools/trait-quiz/build.py` → `tools/trait-quiz/dist/`에 두 파일, 그리고 서비스 판 `public/quiz.html`이 생긴다. **문항이나 화면을 고치면 꼭 다시 만들어서 `public/quiz.html`도 같이 커밋한다.**
- 서비스 판: 세션 화면(`/s/{id}`)이 검사 단계일 때 `/quiz.html?sid={id}`로 보낸다. 다 마치면 답을 `/api/sessions/{id}/quiz`로 보내고 `/s/{id}`로 돌아간다(결과·복사 화면 없음). 테스트용 이동 탭은 주소에 `&test`가 있을 때만 보인다. 점수는 서버가 `docs/성격조각_연구/척도_문항_v1.json`으로 다시 계산한다
- 시험(Playwright): `node tools/trait-quiz/tests/check6.js "$(pwd)/tools/trait-quiz/dist/성향조각검사_단독.html"` (끝까지 진행), `check7.js`(자동 넘김과 테스트 탭)
- 단독 판: 답은 응답자 기기의 localStorage에만 저장되고 어디로도 보내지지 않는다. 결과는 응답자가 복사해서 전달한다.

## 아이콘 출처와 라이선스
- Phosphor Icons (regular), MIT License, https://phosphoricons.com
- Material Symbols `neurology` (생물·생명의 뇌), Apache License 2.0, https://fonts.google.com/icons

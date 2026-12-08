# HANDOFF (2026-12-08)

다음 대화는 이 파일과 `CLAUDE.md`, `docs/PRINCIPLES.md`를 읽고 시작한다.

## 오늘 한 일
- 선생님이 보여 준 과학 탐구 발표 덱(천안쌍용고, 저장한 HTML로 받음)과 우리 엔진을 비교해, 없던 기능을 **엔진 v3.7**에 넣었다. main에 합침: bon17/HTMLzip#54
  - 사진 카드 덱 `data-interact="gallery"`(img `data-label="분류|제목"`, 숨길 사진은 `hidden`)
  - `zoom`: 잘린 그림이 원본 전체로 펼쳐짐 / flip 카드 `data-then="zoom"`
  - 굴러가는 낱말 `data-roll="A|~B|C"`, `data-roll-step`, `data-roll-align="right"`
  - 퇴장 `dim`, 강조 `pick`, 등장 `montage`, hotspot `data-tips="step"`, 덱 `data-tap-prev`
  - 주소 `#5.3`·`#5.max`(단계까지 기억), 발표자 노트 `▶` 클릭 대본(`**굵게**`, `(행동 지시)`)
  - `<video autoplay muted loop>`는 들어올 때마다 처음부터 재생
- 원칙(§3.1·§3.3·§4.2–4.4·§4.6·§5.3·§6.3·§7), CLAUDE.md, 기능 파일(`kits/slide-engine.html`) 작성 안내를 고쳤고 `sync-engine`으로 모든 덱에 반영했다.

## 정한 것 (선생님 결정)
- **리모컨 기본**(§4.4, 필수): 상호작용·영상이 ‘다음’으로 저절로 열린다(순서는 엔진이 정함, 직접 정할 땐 `data-interact-step`, 빼려면 `="off"`). 힌트 배지는 기본으로 꺼짐(`data-hints="on"`으로 켬).
- **새 덱부터 적용**: 그전 덱 6개(연수, 아시아 2개, 학교장 2개, 프롬프트 특강)는 `<main data-remote="off">`로 예전 동작 유지. 학생이 태블릿으로 직접 누르는 덱도 `data-remote="off"`.
- **만들기 전에 묻는 효과 [선택]**: 몽타주, 하나 고르기, 왼쪽 눌러 이전, 점 설명 하나씩. 새 덱 구성안에서 쓸지 먼저 묻는다.
- **엔진에 여러 기능을 넣을 때**: 꼭 필요하다고 보기 어려운 것은 계획 단계에서 넣을지와 등급을 선생님에게 먼저 묻는다.

## 남은 일
- 확인하지 못한 것: `autoplay` 영상 실제 재생(파일 없음), 새 기능의 태블릿 터치 조작, 밝은·어두운 배경 위 UI(이번엔 안 바꿈), 엣지·사파리.
- 노트의 `(괄호)`가 행동 지시로 흐리게 보여서 기능 파일 노트의 `(pulse)` 같은 설명 괄호도 흐려짐. 선생님 의견 받으면 고칠지 정한다.
- 새 기능을 보여 주는 회색 시연 슬라이드는 기능 파일에 아직 없다(안내 글만 있음). 필요하면 디자인 없이 추가.

## 주의할 점
- 시범 덱 2개(water-cycle, webapp-first-screen)는 `data-engine-lock`(v2.3) 고정. 풀지 않는다.
- 엔진은 `engine/`에서만 고치고 세 버전 표시(js 머리말, css 머리말, `const VERSION`)를 같이 올린 뒤 `node tools/sync-engine.mjs`.
- 아시아 학생용 덱 `check()` 32건, 기능 파일 1건은 의도한 그림 자리(main과 같음).
- 엔진 새 런타임 요소는 `data-hz-runtime`, 감싼 요소는 `data-hz-wrap`, 상태 클래스는 `hz-` 접두사여야 저장 때 지워진다.
- 검증: Playwright에 `proxy: { server: process.env.HTTPS_PROXY }`로 웹 폰트를 불러온 뒤 점검한다. 전체 화면에서 창 크기를 바꾸려면 먼저 `document.exitFullscreen()`.

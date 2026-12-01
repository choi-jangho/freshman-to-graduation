# 새내기에서 최종합격까지 (시제품)

대학 8학기를 선택과 주사위 판정으로 보내는 텍스트 웹 게임입니다. 1·4·8학기에는 로컬 LLM(Ollama)이 게임 마스터가 되어 직접 쓴 행동을 판정합니다. AI 없이도 선택지만으로 끝까지 플레이할 수 있습니다.

## 실행

브라우저 보안 때문에 `index.html`을 더블클릭하면 데이터를 읽지 못합니다. 게임 폴더에서 로컬 서버를 띄워 주세요.

```
npx serve -l 3000 .
# 또는
python -m http.server 3000
```

브라우저에서 http://localhost:3000 으로 접속합니다.

## AI GM 켜기 (선택)

Ollama 실행 파일(`ollama/ollama.exe`)과 모델(`ollama/models`)이 게임 폴더 안에 들어 있어, 폴더째 옮기면 다른 Windows PC에서도 설치 없이 동작합니다.

1. `start-gm.bat` 더블클릭 (창은 켜 둔 채로 두고, 닫으면 GM이 꺼집니다)
2. 게임 실행 후 타이틀 화면 하단에 "AI GM 연결됨"이 뜨면 준비 완료입니다.

다른 PC에 이미 설치된 Ollama가 트레이에서 돌고 있으면 포트(11434)가 겹치니, 트레이 아이콘에서 Quit 후 실행하세요.

모델을 바꾸려면 `start-gm.bat`로 서버를 켠 상태에서 다음을 실행하고 `js/config.js`의 `OLLAMA_MODEL`을 맞춥니다. 서버가 켜져 있어야 모델이 `ollama/models`에 저장됩니다.
```
.\ollama\ollama.exe pull <모델 이름>
```

## 밸런스 시뮬레이션

```
node tools/sim.js            # 전략별 2만 판
node tools/sim.js 50000 7    # 판 수, 난수 시드 지정
```

`data/events.json`의 작성 규칙(선택지 3개는 서로 다른 스탯, 쉬움·보통·어려움 하나씩, 스탯별 13~17개)도 함께 검사합니다.

## 파일 구조

| 경로 | 역할 |
|---|---|
| `js/config.js` | 모든 수치 (밸런스 조정은 여기와 events.json만) |
| `js/rules.js` | 주사위, 판정, 스탯 반영, 엔딩 판정 (순수 함수) |
| `js/state.js` | gameState 생성·저장·불러오기 (localStorage) |
| `js/events.js` | 이벤트 로드, 학기별 추첨 |
| `js/gm.js` | Ollama 호출, 응답 검증, 대체 처리 |
| `js/ui.js` | 화면 렌더링, 타자 효과, 주사위 연출 |
| `js/main.js` | 화면 전환, 게임 진행 흐름 |
| `data/events.json` | 이벤트 20개 |
| `data/endings.json` | 엔딩 7종 (위에서부터 검사, `conditions`는 이상·`max`는 이하) |
| `prompts/` | AI GM system 프롬프트 |
| `tools/sim.js` | 밸런스 시뮬레이터 |

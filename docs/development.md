# 개발 메모

게임 소개는 [README](../README.md)에 있다. 여기에는 고칠 때 알아야 할 것을 적는다.

## 명령

```
npm install
npm run dev            # 게임: http://localhost:5290  물리 확인 화면: /debug.html
npm start              # 배포용으로 빌드한 뒤 실행
npm test
npm run typecheck
npm run calibrate      # 쿠션 반사를 파이브 앤 하프 시스템과 비교
npm run check:online   # Chrome과 Edge를 두 사람으로 접속시켜 로그인, 방 목록, 온라인 대결을 조작해 봄
npm run check:ai       # 빌드한 화면에서 AI와 대결해 봄
npm run measure:ai -- three hard 55   # AI끼리 치게 해 에버리지를 잼(종목, 실력, 초)
npm run check:browser  # Chrome, Edge의 계산 결과를 Node와 비교하고 게임을 조작해 봄
npm run check:extras   # 맥주와 흐림, 초크와 삑사리, 구경꾼 난입, 세러머니를 조작해 봄
npm run check:records  # 공식 경기, 전적, 순위표를 조작해 봄
npm run check:cloud    # 빌드한 뒤 Cloudflare 실행 환경에서 결과와 저장을 확인(CI에서도 돈다)
npm run check:live     # 배포한 서버에서 샷의 결과, 응답 시간, 전적을 확인(뒤에 -- https://서버주소)
npm run dev:cloud      # Cloudflare 실행 환경으로 켜기
npm run share          # 이 PC의 게임을 임시 인터넷 주소로 열기(cloudflared 필요)
npm run check:touch    # 휴대폰 크기의 화면을 손가락 입력으로 조작하고, PC 화면과 대결해 봄
npm run check:view     # 혼자 치기, 위에서 내려다보기, 시점만 돌리기를 휴대폰과 PC 화면에서 조작해 봄
npm run check:venues -- 폴더   # 장소마다 여러 자리에서 찍어 저장함. 뒤에 장소 이름과 cost를 붙이면 그리는 데 드는 양을, life를 붙이면 장소가 움직이는지 봄
npm run check:party    # 채팅, 맥주, 세러머니, 삑사리, 난입이 온라인 두 화면에서 같은지 봄
npm run check:feat     # 상대가 3쿠션으로 득점할 때의 글자와 소리, 벽의 점수판을 봄
npm run check:four     # 네 브라우저로 4인 개인전, 도중에 빠지기, 2:2 팀전을 조작해 봄(-- --cloud면 Cloudflare 실행 환경)
```

## 알아 둘 것

- `shared/physics`는 서버와 브라우저가 함께 쓴다. 양쪽 결과가 끝자리까지 같아야 하므로 `Math.sqrt`, `min`, `max`, `abs` 외의 `Math` 함수는 쓰지 않는다.
- 조정할 계수는 `shared/physics/constants.ts`에 모여 있다. 바꾸면 `test/golden.ts`의 `EXPECTED`도 새 값으로 고치고 `shared/protocol.ts`의 `VERSION`을 올린다(예전 화면은 서버와 다른 공을 보게 된다). `npm run calibrate`로 길이 그대로인지, `measure:ai`로 AI의 실력이 그대로인지 본다. 구름 저항을 키우면 공이 덜 가므로 `brain.ts`의 `SPEED`도 함께 올린다.
- 플레이어의 키(120~210cm)는 `src/game/player.ts`에서 눈높이로 바뀐다. 시점에만 쓰고 물리에는 넣지 않는다.
- 휴대폰 조작은 `src/ui/Touch.tsx`(버튼과 큐 자리), `src/game/swipe.ts`(손놀림을 겨냥과 세기로 바꾸는 값), `src/game/touch.ts`(전체 화면과 화면 방향, 화면 꺼짐 방지)에 있다. 서 있을 때의 둥근 버튼은 `Ring`, 엎드렸을 때의 버튼은 `Pad`이고, 자리를 정해 두어 지금 할 수 없는 버튼이 있어도 나머지가 옮겨 다니지 않는다. **버튼에는 `onClick`만 쓰지 말고 `tap()`을 쓴다.** 휴대폰은 다른 손가락이 화면에 닿아 있으면(걷는 중이면) `click`을 보내지 않는다. HUD는 `env(safe-area-inset-*)`만큼 안쪽에 놓아 카메라 구멍과 겹치지 않게 한다. 세로 화면의 배치는 `src/style.css` 맨 아래에 모여 있다. 세로에서는 `scene.ts`가 위아래 시야를 넓히고(`widen`), 엎드리면 큐볼이 버튼에 가리지 않게 그림을 올린다(`raise`). 채팅을 쓰는 동안에는 자판 때문에 화면이 납작해지지 않게 그리는 높이를 붙들어 둔다(`game.ts`의 `holdCanvas`). 전체 화면을 버튼으로 켤 수 없는 브라우저에서는 홈 화면에 추가하는 방법을 안내하고, 그렇게 연 화면의 모양은 `public/app.webmanifest`가 정한다. 주된 입력이 손가락인 기기(`pointer: coarse`)에서만 켜진다. 겨냥 속도나 세기가 맞지 않으면 `swipe.ts`의 값을 고친다.
- 의견은 비공개 저장소의 GitHub 이슈로 받는다. `server/feedback.ts`가 먼저 DB에 적고, `server/issues.ts`로 이슈를 만든 뒤 지운다. 실패하면 남겨 두었다가 서버가 켜질 때와, 접속한 사람이 있는 동안 10분마다 다시 보낸다(최근 1000개까지). 주소 하나에서 한 시간에 5개까지 받고, 하루에 200개까지만 이슈로 올린다. 저장소는 `wrangler.jsonc`의 `FEEDBACK_REPO`, 토큰은 `FEEDBACK_TOKEN`이고 Node에서는 둘 다 환경 변수다. 하나라도 없으면 DB에 쌓아 두기만 한다. 의견이 오지 않으면 Cloudflare 로그에서 `의견을 전하지 못했습니다`를 찾아본다. 토큰이 만료됐으면 까닭이 적혀 있다.
- 온라인은 닉네임과 비밀번호로 들어간다(`server/players.ts`). 없는 닉네임이면 새로 만든다. 브라우저에는 비밀번호 대신 무작위 토큰을 두고, 서버에는 토큰과 비밀번호의 해시만 둔다. 한 사람이 기기 10대까지 접속을 이어 갈 수 있고, 비밀번호를 바꾸면 다른 기기의 접속은 끊긴다. 비밀번호 해시의 비용(`COST`)은 무료 플랜에 맞춰 workerd에서 7ms쯤 걸리는 값으로 낮게 잡았다. 해시에 비용을 함께 적으므로 올려도 예전 비밀번호를 확인할 수 있다. 틀린 비밀번호는 주소마다 1분에 10번, 닉네임마다 10분에 20번까지 받는다. 이메일을 받지 않아 잊은 비밀번호는 되찾을 수 없고, 접속이 남아 있는 기기에서 바꿀 수만 있다.
- 닉네임은 방 밖에서 한 시간에 다섯 번까지 바꿀 수 있다. 전적은 번호로 이어져 있어 그대로 남는다. `Admin`처럼 만든 사람으로 오해할 수 있는 닉네임은 쓸 수 없다.
- 방은 모두 공개다. 서버가 자리가 남은 방을 최근 것부터 50개까지, 방에 없는 접속자에게 보낸다. 목록이 바뀌면 0.3초 동안 모아 한 번에 알리고 같은 내용은 보내지 않는다(`server/hub.ts`의 `relist`).
- 휴대폰은 화면이 잠기거나 전화가 오면 소리를 멈추고 저절로 켜 주지 않는다. `src/game/audio.ts`가 누를 때와 화면으로 돌아올 때 다시 켜고, 그래도 안 되면 장치를 새로 만든다. 휴대폰 스피커는 낮은 소리를 거의 못 내므로 쿠션이나 발소리 같은 낮은 소리에는 400~900Hz를 조금 섞는다. 아이폰은 무음 스위치를 켜면 게임 소리도 나지 않는다.
- 초크칠 소리(`audio.ts`의 `chalk`)는 실제 녹음을 재서 맞췄다. 7~10kHz가 센 마른 소리이고, 두드리는 소리와 달리 커지다가 끝에서 턱 걸린다. 손목을 비트는 쪽이 바뀔 때(`chalkTurns`)마다 한 번 낸다.
- 공이 구르는 소리는 이어지는 소리 하나를 화면마다 속도에 맞춘다(`audio.ts`의 `roll`). 다른 탭으로 가면 화면이 멈춰 끄라는 말을 할 수 없으므로, 0.3초 동안 부르지 않으면 저절로 잦아들게 예약해 둔다.
- 공, 나무틀, 큐에는 테이블 가운데에서 찍은 주위가 비친다(`scene.ts`의 `reflect`). 장소나 종목이 바뀔 때만 찍는다. 공에는 천까지, 나무와 큐에는 테이블을 뺀 방만 비친다. 테이블 한가운데에서 찍으므로 나무에 그대로 쓰면 옆면까지 파래진다. 새 물건에 비치게 하려면 `glossy`로 재질을 만든다. 고친 뒤에는 `check:venues <폴더> club,rooftop,hanok table`로 공의 점이 반사에 묻히지 않는지 본다.
- 규칙은 `shared/rules`에 있다. `judge.ts`가 샷 하나를 판정하고 `match.ts`가 점수, 이닝, 후구, 승패를 정한다. 사람(`players`)과 편(`sides`)이 따로 있고, 점수와 목표는 편이 가진다. 개인전은 한 사람이 한 편이다. 후구는 편이 둘일 때만 있고, 셋 이상이면 두 수구를 차례마다 번갈아 쓴다. 4구 초구는 어느 빨간 공부터 맞혀도 된다. 걸어가서 엎드릴 때 먼저 겨냥하는 것만 건너편 공이고(`shared/setups.ts`의 `openingTarget`), 엎드린 뒤 `swapTarget`으로 바꾼다.
- **브라우저의 그래픽 가속을 켜고 쓰는 것을 전제로 한다.** Chrome과 Edge는 설정 → 시스템 → "가능한 경우 그래픽 가속 사용"을 켜고 브라우저를 다시 시작한다. 게임 중 `F`를 누르면 초당 화면 수와 그래픽 장치 이름이 보인다. `Basic Render Driver`나 `SwiftShader`가 보이면 가속이 꺼진 상태이고, 메뉴에도 안내가 뜬다.
- 맥주와 취기는 `shared/condition.ts`, 초크와 삑사리 확률은 `shared/chalk.ts`에서 조정한다. **초크가 닳은 정도와 삑사리, 난입이 날 수 있다는 것은 화면과 README에 적지 않는다.** 모르고 겪는 돌발 상황으로 두기로 했다. 대신 초크가 닳을수록 큐 끝의 색이 옅어진다(`chalk.ts`의 `faded`, `src/game/tip.ts`). 눈여겨본 사람만 알아채면 되므로 설명을 덧붙이지 않는다. 상대의 큐와 휴대폰의 큐 그림도 같은 색이다. 삑사리는 서버가 정한다. 내 화면에서 샷이 늦게 출발하지 않게 서버가 다음 샷의 난수(`luck`)를 미리 보내고 양쪽이 같은 계산을 한다. 화면에는 보이지 않지만 통신 내용을 뜯어보는 사람은 미리 알 수 있다.
- 엎드릴 때 설 자리와 큐를 받치는 방법은 `src/game/bridge.ts`가 고른다. 왼손과 오른손, 서기(`stand`), 걸터앉기(`sit`), 다리 걸치기(`leg`)가 있고, 왼손 자세는 오른손 자세를 뒤집어 구한다. 보조대(레스트)는 쓰지 않는다. 자세마다 다른 시야는 `player.ts`의 `VIEWS`에 있다. 손이 화면 아래로 잘리지 않게 `scene.ts`의 `raise`가 그림을 올리고, 일어날 때는 `game.ts`의 `rising` 동안 큐와 손을 몸 쪽으로 거둔다. 물리엔진 없이 공, 쿠션, 테이블과 겹치는지만 확인한다. 모습일 뿐이라 샷에는 영향이 없다. 고친 뒤에는 `node scripts/check-pose.ts <폴더>`로 여러 자세를 한 장에 찍어 눈으로 본다. 큐와 손이 맞닿는 곳은 `node scripts/check-pose.ts <폴더> 이름 hands`로 가까이서 본다. 손의 자리는 손가락 뿌리 뼈(`Middle2`)로 잰다. `Middle1`은 손목 바로 앞에 있어 쓰면 큐가 손목에 걸린다.
- 채팅은 `shared/chat.ts`의 길이와 횟수 한도를 서버가 지키게 한다. DB에 저장하지 않고 방마다 최근 30개만 메모리에 둔다.
- AI 상대는 샷을 고르는 머리(`src/game/brain.ts`)와 걷고 엎드리는 몸(`src/game/bot.ts`)으로 나뉜다. 머리는 1~3초를 쓰므로 Web Worker에서 돈다. 실력은 `brain.ts`의 `SKILL`에서 떠올리는 샷의 수와 손의 오차로 조정하고 `measure:ai`로 확인한다. 몸은 온라인 상대와 같은 자세 값을 만들어 같은 아바타로 보인다.
- 예상 경로는 `src/game/forecast.ts`가 실제 샷과 같은 `simulate`로 구한다. 두 길에 20ms쯤(PC 기준. 휴대폰은 더) 걸리므로 `forecast.worker.ts`에서 돌고, `forecaster.ts`가 계산 중에 온 요청은 마지막 것만 남기고 늦게 온 답을 버린다. 세기는 치기 전에 알 수 없다. 마지막으로 친 세기 하나로 그렸더니 손으로 민 세기가 조금만 달라도 공이 다른 곳으로 가 계산이 틀린 것처럼 보였다. 그래서 그보다 30% 약할 때와 셀 때(`paces`)의 길을 다른 색(`PATH_COLOR`)으로 함께 그리고, 겹치는 앞부분은 흰색 한 줄로 그린다. 삑사리와 난입은 반영하지 않는다. 길이 처음 자리로 돌아오면 아직 거기 놓인 내 공에 부딪히는 것처럼 보이므로 그 둘레(`CLEAR`)에는 점을 두지 않는다. **온라인에서는 보여 주지 않는다.** 온라인 화면에는 버튼과 키 안내도 없다.
- 혼자 치기는 메뉴에서는 따로 고르는 방식이지만, 설정에는 `mode: 'ai'`에 `solo: true`로 남는다. 상대 고르기 안에 두었더니 있는 줄 모르는 사람이 있어 꺼냈다. 경기(`match`)도 AI도 없이 친다(`game.ts`의 `alone`). 되돌리기는 마지막 한 번만 된다.
- 위에서 내려다보는 카메라는 `src/game/overhead.ts`가 점수와 버튼 사이의 빈 곳(`frameOf`)에 테이블이 들어오게 놓는다. 화면의 버튼을 옮기면 이 값도 고친다. 등과 천장은 카메라의 가까운 쪽 경계(`near`)로 잘라 내므로 장소마다 따로 숨길 것이 없다. 상대에게 보내는 자세와 소리는 원래 눈의 자리를 그대로 쓴다.
- 당점은 손가락 밑에 가리지 않게, 민 만큼만 옮기고 누르는 동안 위쪽에 크게 보여 준다(`src/ui/SpinPad.tsx`). 세밀한 정도는 `GAIN`으로 고친다.
- 장소는 `src/game/venue.ts`에 있다. 기본 당구장은 코드로 그리고, 나머지는 Blender에서 빛까지 계산해 그림에 구운 모델이다. 조명 계산이 없어 기본 당구장보다 가볍다. **방의 크기, 의자, 냉장고, 점수판, 구경꾼의 자리는 `player.ts`, `crowd.ts`, `board.ts`의 값과 같아야 한다.** 온라인에서도 저마다 다르게 고르며 서버는 모른다.
- 장소의 움직임은 `src/game/life.ts`에 있다. 시간 하나만 넘기면 그래픽 카드가 모두 계산하므로 CPU가 할 일이 없다. 루프탑의 창은 `rooftop-live.webp`의 값으로 깜빡인다(빨강 = 꺼졌다 켜질 창, 파랑 = 켜졌다 꺼질 빈 창, 초록 = 건물 꼭대기의 붉은 불). 값이 창마다의 차례이므로 **손실 압축을 하거나 부드럽게 섞어 읽으면 창이 얼룩진다.** 달리는 차는 `rooftop.py`가 건물에 가리지 않는 차로만 골라 하늘 메시에 적어 둔 `roads`를 따라간다. 먼 거리는 둥근 배경 그림이라, 차도 그 그림 바로 앞에 띄운다.
- 장소의 모델은 `scripts/venues/`의 Python으로 만든다. `blender -b --factory-startup --python-exit-code 1 --python scripts/venues/hanok.py -- <결과 폴더> [draft]`로 굽고, 나온 GLB를 `public/models/venues/`에 넣는다. `draft`는 1분쯤, 최종 화질은 2~5분 걸린다. 루프탑은 `rooftop-live.webp`도 함께 넣는다. 한옥의 현판에는 나눔명조 글꼴 파일이 필요하다(`hanok.py`의 설명). 새 장소는 `kit.py`를 써서 만들고, `venue.ts`의 `VENUES`, `VENUE_NAMES`, `AIR`에 넣는다. 사람과 테이블은 구운 빛을 받지 않으므로 `AIR`에서 분위기를 맞춘다. 고친 뒤에는 `check:venues`로 눈으로 보고 양을 잰다.
- 구경꾼 난입의 확률은 `shared/intruder.ts`, 바람의 세기는 `shared/physics/gust.ts`에 있다. 바람으로 바뀐 결과를 그대로 판정하고, 온라인에서는 서버가 정한다. 순위를 매기는 경기에서는 난입하지 않는다.
- 상대가 파울, 미스큐를 하거나 아무 공도 못 맞히면 5초 안에 `T`로 세러머니를 할 수 있다. 동작은 `src/game/dance.ts`에 있으며 모두 새로 만들었다(하카도 분위기만 빌렸다). 누른 사람의 브라우저가 무작위로 고른 종류를 서버가 모두에게 알린다. 종류를 더하려면 `shared/protocol.ts`의 `DANCES`에 이름을, `dance.ts`의 `ROUTINES`에 동작과 소리를 넣고 `VERSION`을 올린다. 길이는 모두 `TAUNT.time`이다. 추는 사람은 걷고 뛸 수 있고 카메라가 따라간다(`followStage`). 다른 사람은 끝날 때까지 그 사람을 보며 움직이거나 칠 수 없다(`game.ts`의 `watching`). 서버가 같은 길이만큼 제한 시간을 늘린다. 공이 구르거나, 마시고 초크칠하던 것을 마저 하는 동안은 비추지 않는다. 고친 뒤에는 `node scripts/check-pose.ts <폴더> 이름 dances`로 본다(`chalk`는 초크칠하는 내 손).
- 구경꾼의 동작은 `src/game/antics.ts`에 있다. 경기를 지켜보는 동작(`WATCHING`), 공이 멈췄을 때의 딴짓(`IDLING`), 오래 기다릴 때의 지루한 동작(`BORED`), 일마다의 반응(`REACTIONS`)으로 나뉘고, 언제 무엇을 할지는 `crowd.ts`가 사람마다 따로 고른다. 팔을 든 채 멈춰 있지 않은지 `test/antics.test.ts`가 확인한다. 반응은 들어갈 듯한 공을 숨죽여 볼 때(`hush`, 때는 `feat.ts`의 `suspenseOf`가 정한다), 누가 난입할 때(`gasp`), 경기가 끝났을 때(`win`, 파도타기로 시작한다)에도 있다. 앉은 사람이 일어서는 동작에는 `rise`, 병이나 휴대폰을 드는 동작에는 `prop`, 휘파람을 부는 때에는 `whistle`을 적는다. 온라인에서도 화면마다 다르며 서버는 관여하지 않는다. 고친 뒤에는 `node scripts/check-pose.ts <폴더> 이름 crowd`로 본다.
- 쿠션을 세 번 이상 돈 득점은 `src/game/feat.ts`가 치는 순간 계산한 결과에서 찾아, 두 번째 공에 닿는 때에 맞춰 알린다. 점수는 그대로 공이 멈춘 뒤(온라인은 서버의 판정으로) 오른다.
- 벽의 점수판은 `src/game/board.ts`가 캔버스에 그리고, 경기 상태가 바뀔 때만 다시 그린다. 모양은 `check-pose.ts <폴더> 이름 board`로 본다.
- 사람 모델은 Quaternius의 CC0 모델을 `scripts/build-people.ts`로 줄인 것이다. 출처는 `public/models/LICENSE.md`에 있다. 앉기, 엎드리기, 마시기, 춤은 코드로 관절을 움직인다(`people.ts`, `postures.ts`).
- 얼굴의 뼈 5개(`Jaw`, `LipLow`, `LipTop`, `Mouth.L`, `Mouth.R`)는 **모든 인물이 이름과 방향이 같다**(위가 z, 앞이 -y). 그래서 모델을 바꿔도 말하는 코드는 그대로 쓴다. 입의 모양(벌림, 오므림, 입꼬리)을 뼈로 옮기는 곳은 `people.ts`의 `speak`, 무엇을 할 때 어떤 모양인지는 `mouth.ts`다. 채팅은 글자의 모음을 차례로 입모양으로 바꾸므로 서버가 따로 보내는 것이 없다. 단색 인물은 입이 없는 모델이라 `build-people.ts` 다음에 `node scripts/people/face.ts`로 뼈와 단순한 입을 달고, 그림을 입은 인물은 `rig.ts`가 원본의 얼굴 무게를 살려 잇는다. 고친 뒤에는 `node scripts/check-face.ts <폴더> mouths 모습`으로 본다.
- **서린**(`seorin.glb`)은 그림을 입은 첫 인물이고 AI의 모습이다. 한옥에서만 임금이 AI를 맡는다(`people.ts`의 `aiLook`). 온라인에서도 닉네임에 따라 나온다. Blender 5.3에 MPFB 2.0.18(https://extensions.blender.org/add-ons/mpfb/)을 설치하고 MakeHuman의 CC0 재료(`makehuman_system_assets_cc0.zip`)를 풀어 둔 뒤 차례로 실행한다. 1분쯤 걸린다.
  1. `blender -b --python-exit-code 1 --python scripts/people/dress.py -- <재료 폴더> <결과 폴더> game`: 몸을 만들고 옷을 재단해 입힌다.
  2. `blender -b <결과 폴더>/dressed-game.blend --python-exit-code 1 --python scripts/people/paint.py -- <재료 폴더> <결과 폴더> game`: 면을 줄이고 붓질한 듯한 그림 한 장을 굽는다.
  3. `node scripts/people/rig.ts <결과 폴더>/seorin-game.json <결과 폴더>/seorin-game.glb public/models/seorin.glb`: 게임의 뼈에 잇는다. 뼈 이름은 `hoodie.glb`와 같고, 손목이 꼬이지 않게 아래팔을 나누어 비트는 뼈(`Twist1`, `Twist2`)가 더 있다.
- **선비**(`scholar.glb`)와 **임금**(`king.glb`)은 같은 재료로 만든 조선의 두 인물이다. 옛 옷을 그대로 옮기지 않고 현대 한복으로 재단했다(좁은 소매, 무릎 길이). 재료 도구와 굽기는 서린의 `paint.py`를 함께 쓴다.
  1. `node scripts/people/joseon-dragon.mjs <결과 폴더>/dragon.png`: 임금의 용보를 그린다.
  2. `blender -b --python-exit-code 1 --python scripts/people/joseon-dress.py -- <재료 폴더> <결과 폴더> scholar`(또는 `king`)
  3. `blender -b <결과 폴더>/scholar-dressed.blend --python-exit-code 1 --python scripts/people/joseon-paint.py -- <재료 폴더> <결과 폴더> <결과 폴더>/dragon.png`: 끝에 `draft`를 붙이면 그림을 거칠게 구워 모양만 빨리 보고, `cpu`를 붙이면 그래픽 카드를 쓰지 않는다. 그래픽 메모리가 모자라면 멈춘 듯 느려진다.
  4. `node scripts/people/rig.ts <결과 폴더>/scholar-game.json <결과 폴더>/scholar.webp public/models/scholar.glb`: 모자를 뺀 키(`tall`)를 함께 적는다. 게임은 이 키로 몸의 크기를 정하고, 이름표는 모자 위에 단다.
  - 자락과 띠의 허리 쪽은 윗옷의 아랫단과 **뼈 무게가 같아야** 하고(`waistband`), 골반 아래는 허벅지를 그대로 따라가야 한다(`sway`). 아니면 엎드릴 때 허리가 벌어지고 세러머니에서 허벅지가 천을 뚫는다. 겹치는 자락끼리는 세로줄의 각도를 맞춰야 안쪽 장이 비어져 나오지 않는다. 고친 뒤에는 `check-pose.ts`의 `places`, `forms`, `hands`, `dances`로 본다.
  - 자락이 퍼진 만큼 엎드릴 때 큐에서 비켜선다(`people.ts`의 `SKIRT`). 아니면 쥔 큐가 천 속으로 들어간다.
- 내 눈에 보이는 손(초크칠, 받치는 손, 맥주)은 `hand.glb` 하나를 쥔 모양마다 굳혀 쓴다(`src/game/arm.ts`). 피부와 소매, 장갑의 색은 내 모습에서 가져와(그림을 입은 인물은 `people.ts`의 `PAINTED`에 적는다) **남이 보는 나와 같게** 한다. 모델은 `scripts/people/hand.py -- <재료 폴더> <결과 폴더>`로 만들고 `node scripts/people/rig.ts <결과 폴더>/hand.json <결과 폴더>/hand.webp public/models/hand.glb`로 잇는다.
- 인물이나 손을 고친 뒤에는 `node scripts/check-pose.ts <폴더> 이름 hands seorin`처럼 모습을 골라 본다. `chalk`는 내 손, `mine`은 엎드린 내 화면과 앞을 가려 비치는 상대다.
- 온라인은 `server/`가 맡는다. 서버가 샷을 같은 물리로 계산해 점수와 공 위치를 정하고, 브라우저는 결과만 따른다. 주고받는 메시지는 `shared/protocol.ts`에 있다. **메시지의 모양을 바꾸면 그 파일의 `VERSION`을 올린다.** 배포 직후 예전 화면으로 접속한 사람에게 새로고침하라고 알려 준다.
- 방장이 끊기면 다음 사람이 방장이 된다. 세 명 이상이면 기권하거나 90초 안에 돌아오지 않은 사람만 빠지고, 편이 하나만 남으면 끝난다. 치지 않는 사람의 자세는 절반만 보내 무료 한도를 아낀다.
- 진행 중인 방은 서버 메모리에만 있어 서버를 끄거나 새로 배포하면 사라진다. 닉네임, 비밀번호의 해시, 경기 기록은 DB에 남는다. Node로 켜면 `data/carom.db`이고, 하루에 한 번 `data/backups`에 사본을 만들어 14개까지 둔다. 되살리려면 서버를 끄고 `carom.db-wal`, `carom.db-shm`을 지운 뒤 사본을 `carom.db`로 복사한다.
- 전적과 순위는 `server/records.ts`, 순위 조건은 `shared/records.ts`에 있다. 1:1 공식 경기만 순위에 들어가며 옵션은 서버가 정한다. 셋 이상의 경기는 `party_matches`, `party_players` 표에 따로 저장해 1:1 전적과 섞이지 않는다. 아무도 치지 않고 끝난 경기는 저장하지 않는다.
- 기본은 이 PC에서만 접속할 수 있다. 같은 공유기의 다른 PC에서 접속하려면 환경 변수 `HOST=0.0.0.0`으로 실행하고 이 PC의 IP 주소로 연다.

## 배포

`main`에 푸시하면 GitHub Actions가 검사하고, 모두 통과했을 때만 서버(Cloudflare Workers), 화면(GitHub Pages) 순서로 올린다(`.github/workflows/deploy.yml`). **무료 플랜만 쓴다.** 한도를 넘으면 청구되지 않고 오류가 나며, 매일 오전 9시(한국 시각)에 풀린다.

- 플레이어가 여는 화면은 GitHub Pages에 있고 `VITE_SERVER`로 받은 서버 주소의 `/ws`에 접속한다. 서버는 `wrangler.jsonc`의 `PAGE_ORIGIN`과 자기 주소에서 연 화면만 받는다. Cloudflare 주소에도 같은 화면이 있어 예비로 쓸 수 있다. 방과 전적은 Durable Object 하나가 맡는다. 게임 규칙과 방은 Node 서버와 같은 `server/` 코드를 쓰고, 접속부와 DB 연결만 다르다(`server/app.ts`와 `worker/index.ts`, `server/db-node.ts`와 `worker/db.ts`).
- 서버를 바꾸면 진행 중인 경기가 끊긴다. 그래서 배포 작업이 먼저 `scripts/prepare-update.ts`로 점검을 알린다. 서버는 새 경기를 막고, 하던 경기가 끝나면(최대 5분) 바뀐다. 배포가 실패하면 10분 뒤 저절로 풀린다. 알릴 때 쓰는 열쇠(`UPDATE_KEY`)는 `CLOUDFLARE_API_TOKEN`에서 계산해 배포할 때마다 올리므로 따로 정하지 않는다. 토큰을 바꾼 직후의 배포는 열쇠가 달라 알리지 못하고 바로 바꾼다. Durable Object는 기본으로 접속이 있는 동안 최대 5분까지 옛 코드로 돌기 때문에 `wrangler.jsonc`의 `code_update_strategy`를 `immediate`로 둔다.
- 배포한 뒤에는 `npm run check:live -- https://서버주소`로 샷의 결과, 응답 시간, 전적을 확인하고, `npm run check:online -- https://meow-lee.github.io/carom-fp/`로 두 브라우저의 대결을 확인한다. 실제 DB에 `점검봇1`, `점검봇2`를 만들어 두고 다시 쓴다(비밀번호는 `data/live-check-password.txt`).
- GitHub Pages는 보안 헤더를 붙일 수 없어, 빌드할 때 `public/_headers`의 정책을 `index.html`에도 적는다(`vite.config.ts`).
- 처음 한 번 저장소에 값 네 개를 넣고, Settings → Pages에서 배포 방식을 GitHub Actions로 고른다. 비밀 값은 명령을 실행하면 물어본다.
  ```
  gh secret set CLOUDFLARE_API_TOKEN     # Cloudflare에서 "Edit Cloudflare Workers" 권한으로 만든 토큰
  gh secret set CLOUDFLARE_ACCOUNT_ID
  gh variable set GAME_SERVER            # 서버 주소. 예: https://carom-fp.이름.workers.dev
  gh secret set FEEDBACK_TOKEN           # 의견을 이슈로 올릴 토큰. 없어도 배포는 된다
  ```
- `FEEDBACK_TOKEN`은 GitHub의 Settings → Developer settings → Fine-grained tokens에서 만든다. 대상은 의견을 받을 저장소 하나, 권한은 Issues의 Read and write만 고른다. 만료되면 새로 만들어 넣고 다시 배포한다. 배포할 때 `scripts/check-feedback.ts`가 토큰이 듣는지 확인하고, 안 되면 까닭을 경고로 남긴다. 의견 저장소는 플레이어의 글이 보이지 않게 비공개로 둔다.
- DB의 테이블을 바꿀 때는 이미 저장된 전적이 있다는 점에 주의한다. `server/db.ts`의 `SCHEMA`는 없는 테이블만 만든다. 이미 있는 테이블의 모양을 바꾸려면 `DB_VERSION`을 올리고 `prepareDb`에 옮기는 방법을 적는다.

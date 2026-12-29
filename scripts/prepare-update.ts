// 서버를 바꾸기 전에 점검을 알리고, 하던 경기가 끝나기를 최대 5분 기다린다. 배포 작업이 부른다.
// 사용: UPDATE_KEY=... node scripts/prepare-update.ts https://서버주소
const [, , server] = process.argv, WAIT = 300_000, EVERY = 10_000, end = Date.now() + WAIT;

async function ask(): Promise<number | null> {
  try {
    const r = await fetch(new URL('/prepare-update', server), { method: 'POST', headers: { authorization: `Bearer ${process.env.UPDATE_KEY}` }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) { console.log(`점검을 알리지 못했습니다(${r.status}). 기다리지 않고 배포합니다.`); return null; }
    return (await r.json() as { playing: number }).playing;
  } catch (e) { console.log(`점검을 알리지 못했습니다(${(e as Error).name}). 기다리지 않고 배포합니다.`); return null; }
}

for (let left = await ask(); left !== null; left = await ask()) {
  console.log(left ? `하고 있는 경기 ${left}개` : '하고 있는 경기가 없습니다.');
  if (!left) break;
  if (Date.now() + EVERY > end) { console.log('5분이 지나 배포합니다.'); break; }
  await new Promise(ok => setTimeout(ok, EVERY));
}

export {};

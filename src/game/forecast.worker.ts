import { forecast } from './forecast.ts';
import type { Aim } from './forecast.ts';

// 한 번에 20ms쯤, 휴대폰에서는 그보다 오래 걸려 겨냥하는 동안 화면이 끊기지 않게 따로 돌린다
onmessage = ({ data: { id, aim } }: MessageEvent<{ id: number; aim: Aim }>) => postMessage({ id, result: forecast(aim) });

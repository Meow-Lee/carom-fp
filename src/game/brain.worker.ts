import { choose } from './brain.ts';
import type { Question } from './brain.ts';

// 샷을 고르는 데 1~3초가 걸려 화면이 끊기지 않게 따로 돌린다
onmessage = (e: MessageEvent<Question>) => postMessage(choose(e.data));

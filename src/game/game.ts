import { minCueLift } from '../../shared/cue-lift.ts';
import { faded, slips } from '../../shared/chalk.ts';
import { afterBeer, afterChalk, afterShot, canDrink, haze, rested, sober } from '../../shared/condition.ts';
import type { Condition } from '../../shared/condition.ts';
import { planGust } from '../../shared/intruder.ts';
import type { Point } from '../../shared/physics/ball.ts';
import { CUE } from '../../shared/physics/constants.ts';
import type { Shot } from '../../shared/physics/cue.ts';
import type { Gust } from '../../shared/physics/gust.ts';
import { simulate } from '../../shared/physics/simulate.ts';
import { BODIES, isDance, TAUNT } from '../../shared/protocol.ts';
import type { Act, AvatarPose, Body, Dance, RoomState, ShotResult } from '../../shared/protocol.ts';
import { canTaunt, judge } from '../../shared/rules/judge.ts';
import { applyShot, MAX_PLAYERS, needsFinish, newMatch } from '../../shared/rules/match.ts';
import type { Match } from '../../shared/rules/match.ts';
import type { Judgement } from '../../shared/rules/types.ts';
import { openingBalls, openingTarget, SETUPS } from '../../shared/setups.ts';
import type { BallIndex, GameKind, Setup } from '../../shared/setups.ts';
import { Sound } from './audio.ts';
import { Bot, BOT_HEIGHT } from './bot.ts';
import type { Situation } from './bot.ts';
import { callShot } from './call.ts';
import type { Call } from './call.ts';
import { tipColor } from './tip.ts';
import { CHALK_TIME, CHALK_TURNS, chalkTurns } from './chalk.ts';
import { boardPose } from './board.ts';
import { CROWD_BLOCKS } from './crowd.ts';
import { beatsOf, DANCE_TIME, pickDance } from './dance.ts';
import { DRINK_TIME, GULPS, OPEN_AT } from './drink.ts';
import { PACE } from './forecast.ts';
import type { Forecast } from './forecast.ts';
import { Forecaster } from './forecaster.ts';
import { FEAT_TIME, featOf, suspenseOf } from './feat.ts';
import type { Feat } from './feat.ts';
import { bodiesFor, riseFrom, takeStance } from './bridge.ts';
import type { Stand } from './bridge.ts';
import { frameOf, pushAcross, spotAt, topPose, topYaw } from './overhead.ts';
import { aiLook, playerLooks } from './people.ts';
import { Playback } from './playback.ts';
import type { Net } from './net.ts';
import { atFridge, BENCH, blendPose, FRIDGE, stancePose, ROOM, standBehind, standingPose, TABLE_EDGE, viewOf, VIEWS, walk, WALKWAY } from './player.ts';
import type { Block, Pose, View as Sight } from './player.ts';
import { FrameWatch, LEVELS } from './quality.ts';
import { Scene } from './scene.ts';
import { loadSettings, saveSettings } from './settings.ts';
import type { Settings } from './settings.ts';
import { Route } from './route.ts';
import { Stroke } from './stroke.ts';
import { aimGain, cuePixels, LOOK, NUDGE } from './swipe.ts';
import { Awake, filled, fillScreen, TOUCH } from './touch.ts';

/** 이 거리 안이면 엎드릴 수 있다(m) */
const REACH = 1.7;
const TIP_LIMIT = CUE.maxOffset - 0.02;
/** 취했을 때 흐려지는 정도. 움직임을 줄이도록 설정한 PC에서는 약하게 한다. */
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** 일어나면서 이만큼 남으면 큐가 눈 뒤로 다 빠진다 */
const RISEN = 0.35;
const BLUR = CALM ? 0.3 : 1;
/** 칠 때 몸이 큐를 따라 밀리는 시간(초)과 가장 세게 칠 때의 거리(m) */
const JOLT = { time: 0.12, far: CALM ? 0 : 0.007 };
/** 상대에게 내 자세를 보내는 간격(ms) */
const POSE_EVERY = 66;
/** 버튼을 눌러 저절로 걸어갈 때의 속도(m/s) */
const HURRY = 2.6;
/** 뛰어오르는 속도(m/s)와 중력. 0.35m쯤 뜬다 */
const LEAP = 2.6, GRAVITY = 9.8;
/** 엎드려 시점만 돌릴 때의 빠르기(라디안/초)와 돌릴 수 있는 끝: 좌우, 아래, 위 */
const GAZE = { speed: 1.5, side: 2.8, down: 0.9, up: 0.8 };
/** 온라인에서 자리마다 처음 서는 곳: 테이블의 네 모서리 바깥 */
const SPAWNS = [{ x: -2.1, y: -1.5, yaw: 0.62 }, { x: 2.1, y: 1.5, yaw: 0.62 + Math.PI }, { x: -2.1, y: 1.5, yaw: -0.62 }, { x: 2.1, y: -1.5, yaw: Math.PI - 0.62 }];

interface Online {
  net: Net;
  you: number;
  /** 방과 앉은 순서. 바뀌면 처음부터 다시 차린다 */
  key: string;
  names: string[];
  /** 제한 시간이 끝나는 때(performance.now 기준) */
  clockEnd: number | null;
  paused: boolean;
  /** 멈춰 있을 때 남은 시간(ms) */
  left: number;
  /** 서버가 보낸 이번 샷의 결과. 재생이 끝나면 적용한다. */
  outcome: ShotResult | null;
  /** 내 화면의 재생은 끝났지만 서버의 판정이 아직 오지 않음 */
  waiting: boolean;
  sent: number;
  lastPose: string;
}

export interface View {
  playing: boolean;
  mode: 'walk' | 'stance';
  moving: boolean;
  near: boolean;
  /** 내가 칠 차례라 공으로 가도 된다 */
  ready: boolean;
  /** 버튼을 눌러 걸어가는 중 */
  going: boolean;
  /** 맥주를 마실 수 있음 */
  thirsty: boolean;
  side: number;
  top: number;
  lift: number;
  stroke: 'shoot' | 'practice' | null;
  strokeSpeed: number;
  lastSpeed: number | null;
  miscue: boolean;
  /** 예상 경로를 보여 주는 중이면 기준으로 삼은 세기(m/s) */
  pace: number | null;
  act: Act | null;
  /** 지금 큐를 쥔 손과, 눌러서 바꿀 수 있는 다음 자세. 다른 자세가 안 되면 null */
  left: boolean;
  nextBody: Body | null;
  /** 내 큐 끝의 색 */
  tip: string;
  /** 취기가 가실 때까지 남은 시간(초) */
  drunk: number;
  /** 다시 마시려면 쳐야 하는 샷 */
  thirst: number;
  /** 냉장고 앞에 서 있음 */
  fridge: boolean;
  match: Match | null;
  /** 경기에서 내 번호 */
  you: number;
  online: boolean;
  /** 남은 제한 시간(초) */
  clock: number | null;
  paused: boolean;
  waiting: boolean;
  /** 마무리 3쿠션을 칠 차례 */
  finishing: boolean;
  call: Call | null;
  /** 난입이나 세러머니를 알리는 말 */
  notice: string | null;
  /** 세러머니를 할 수 있음 */
  canTaunt: boolean;
  /** 채팅을 쓰는 중 */
  typing: boolean;
  /** 그래픽 카드를 쓰지 못하고 CPU로 그리는 중 */
  software: boolean;
  /** 4구 초구를 겨냥하는 중. 먼저 맞힐 빨간 공을 바꿀 수 있다 */
  opening: boolean;
  /** 다른 사람의 세러머니를 비추는 중 */
  watching: boolean;
  /** 뛰어오를 수 있음 */
  canJump: boolean;
  /** 벽의 점수판을 가까이서 보는 중 */
  board: boolean;
  /** 위에서 내려다보는 중 */
  above: boolean;
  /** 혼자 칠 때, 방금 친 샷을 되돌릴 수 있음 */
  canUndo: boolean;
  /** 방금 쿠션을 세 번 이상 돌아 득점한 샷 */
  feat: Feat | null;
  /** 켰을 때만 보이는 성능 정보 */
  stats: string | null;
  settings: Settings;
}

/** 당점을 큐 끝이 벗어나지 않는 범위로 줄인다. */
function fitTip(side: number, top: number): { side: number; top: number } {
  const fit = Math.min(1, TIP_LIMIT / Math.max(1e-9, Math.hypot(side, top)));
  return { side: side * fit, top: top * fit };
}

/** a에서 b로 가는 선분이 네모(가운데 자리와 가로, 깊이)를 지나는지 */
function crosses(a: Point, b: Point, block: Block): boolean {
  let from = 0, to = 1;
  for (const [p, d, half] of [[a.x - block.x, b.x - a.x, block.w / 2], [a.y - block.y, b.y - a.y, block.d / 2]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > half) return false; continue; }
    const t = [(-half - p) / d, (half - p) / d];
    from = Math.max(from, Math.min(...t));
    to = Math.min(to, Math.max(...t));
  }
  return from <= to;
}

/** 세러머니를 비추는 카메라: 춤추는 사람의 정면에 가장 가까우면서 테이블이나 사람에 가리지 않는 자리에 둔다. near가 있으면 되도록 거기서 멀리 옮기지 않는다. */
function stageSpot(at: Point, yaw: number, blocks: readonly Block[], near: Point | null): Point {
  let best = { x: 0, y: 0 }, least = Infinity;
  for (const away of [2.9, 2.5, 2.1]) for (let off = 0.3; off < Math.PI; off += 0.15) for (const side of [1, -1]) {
    const from = yaw + off * side, spot = { x: at.x + Math.cos(from) * away, y: at.y + Math.sin(from) * away };
    if (Math.abs(spot.x) > ROOM.length / 2 - 0.3 || Math.abs(spot.y) > ROOM.width / 2 - 0.3) continue;
    const cost = off + (2.9 - away) + (blocks.some(b => crosses(at, spot, b)) ? 10 : 0) + (near ? 0.5 * Math.hypot(spot.x - near.x, spot.y - near.y) : 0);
    if (cost < least) { least = cost; best = spot; }
  }
  return best;
}

/** from에 세운 카메라로 춤추는 사람을 본다. */
function stagePose(from: Point, at: Point): Pose {
  const z = 1.45;
  return { ...from, z, yaw: Math.atan2(at.y - from.y, at.x - from.x), pitch: -Math.atan2(z - 0.85, Math.hypot(at.x - from.x, at.y - from.y)), fov: 50 };
}

const freshBodies = () => Array.from({ length: MAX_PLAYERS }, rested);

export class Game {
  private settings = loadSettings();
  /** 지금 놓인 테이블. 온라인에서는 방의 종목이라 설정과 다를 수 있다. */
  private kind: GameKind = this.settings.kind;
  private setup: Setup = SETUPS[this.kind];
  private net: Net | null = null;
  private online: Online | null = null;
  private bot: Bot | null = null;
  private balls: Point[] = this.setup.balls;
  /** 지금 치는 공 */
  private cue: BallIndex = 0;
  private match: Match | null = null;
  private pending: Judgement | null = null;
  private call: Call | null = null;
  private playback: Playback | null = null;
  /** 이번 샷을 치기 전의 공 */
  private from: Point[] = this.balls;
  /** 혼자 칠 때 방금 친 샷을 되돌릴 자리 */
  private before: { balls: Point[]; bodies: Condition[] } | null = null;
  /** 마지막 난입 뒤에 친 샷의 수(온라인에서는 서버가 센다) */
  private quiet = 0;
  /** 방금 실수한 사람과, 다른 사람이 세러머니를 할 수 있는 때 */
  private mock: { shooter: number; until: number } | null = null;
  /** 다른 사람이 추는 세러머니와 그것을 본 시간(초) */
  private rivalDance: { by: number; dance: Dance; time: number; /** 자리를 몰라 비추지 못할 때는 false */ watch: boolean } | null = null;
  /** 내가 마지막으로 춘 세러머니 */
  private danced: Dance | null = null;
  /** 누가 빠졌는지처럼 잠시 알리는 말 */
  private news: { text: string; until: number } | null = null;
  /** 세러머니를 할 때 3인칭으로 빠진 정도 0~1과, 그때의 카메라 */
  private outside = 0;
  private stage: Pose | null = null;
  /** 춤을 시작할 때 보던 방향. 카메라는 끝까지 그 앞쪽에 머문다 */
  private front = 0;
  /** 비추는 사람이 나인지 */
  private starring = false;

  /** 위에서 내려다보는지와, 올라간 정도 0~1, 화면의 위쪽이 가리키는 방향 */
  private above = false;
  private over = 0;
  private north = Math.PI / 2;
  /** 엎드려 겨냥은 그대로 두고 시점만 돌린 각도(왼쪽과 위가 +), 돌리고 있는 방향, 제자리로 돌아가는 중인지 */
  private gaze: Point = { x: 0, y: 0 };
  private gazing: Point = { x: 0, y: 0 };
  private gazeBack = false;

  /** 벽의 점수판을 보는지와, 그쪽으로 다가간 정도 0~1 */
  private reading = false;
  private closeup = 0;

  /** 이번 샷이 쿠션을 세 번 이상 돌아 득점하면 그때와, 이미 축하한 것을 화면에서 지울 때(performance.now 기준) */
  private feat: Feat | null = null;
  /** 구경꾼이 숨을 죽이는 때(친 뒤, 초)와, 이번 샷에서 숨을 죽였는지 */
  private suspense: number | null = null;
  private held = false;
  private fete: { feat: Feat; until: number } | null = null;

  private at: Point = { x: -2.1, y: -1.5 };
  private yaw = 0.62;
  private pitch = -0.42;
  /** 메뉴에서 키를 바꾸면 부드럽게 옮겨 간다 */
  private height = this.settings.height;
  /** 서서 하는 동작과, 시작한 뒤 지난 시간(초) */
  private act: { kind: Act; time: number } | null = null;
  /** 뛰어올라 발이 뜬 높이와 올라가는 속도 */
  private air: { up: number; speed: number } | null = null;
  private bodies: Condition[] = freshBodies();
  /** 다음에 칠 샷의 난수. 온라인에서는 서버가 준다. */
  private luck = Math.random();

  private mode: 'walk' | 'stance' = 'walk';
  /** 0이면 선 시점, 1이면 엎드린 시점 */
  private crouch = 0;
  private aim = 0;
  private look = 0;
  private posture = 1;
  private side = 0;
  private top = 0;
  private lift = 0;
  private stancePoint: Point = { x: 0, y: 0 };
  /** 엎드린 몸과 손의 자리 */
  private stand: Stand | null = null;
  /** 이번 샷에 쓰는 손과 고른 자세. 엎드릴 때마다 처음 값으로 돌아간다 */
  private left = this.settings.left;
  private wish: Body | null = null;
  private nextBody: Body | null = null;
  /** 지금 보이는 시야. 자세를 바꾸면 부드럽게 옮겨 간다 */
  private sight: Sight = { ...VIEWS.stand };
  private stroke = new Stroke();
  /** 친 뒤 큐가 따라 나가는 동안 남은 시간 */
  private follow = 0;
  /** 엎드려 있던 마지막 순간에 공에서 팁까지의 거리. 일어날 때 큐를 여기서부터 거둔다 */
  private tipAt = 0;
  /** 내가 막 친 충격. left는 남은 시간(초), power는 0~1 */
  private jolt = { left: 0, power: 0 };
  private lastSpeed: number | null = null;
  /** 내가 마지막으로 친 세기. 예상 경로는 이보다 약할 때와 셀 때를 보여 준다 */
  private pace: number = PACE.first;
  private forecaster = new Forecaster();
  private miscue = false;

  /** 버튼을 눌러 걸어가는 길과, 도착해서 할 일 */
  private route: { path: Route; face: (at: Point) => number; then: () => void } | null = null;
  /** 조이스틱을 민 정도: 오른쪽과 앞, -1~1 */
  private stick: Point = { x: 0, y: 0 };
  /** 겨냥할 공을 바꿔 돌아가는 중이면 그 방향 */
  private aimTo: number | null = null;
  /** 누르고 있는 겨냥 버튼의 방향 */
  private nudging = 0;

  private keys = new Set<string>();
  private playing = false;
  private typing = false;
  /** 채팅을 쓰는 동안 붙들어 둔 화면을 놓아 줄 타이머와, 붙들 때의 화면 너비 */
  private release: ReturnType<typeof setTimeout> | undefined;
  private heldWidth = 0;
  private scene: Scene;
  private sound = new Sound();
  private canvas: HTMLCanvasElement;
  private frame = 0;
  private last = 0;
  private level = 0;
  private watch = new FrameWatch();
  private stats: string | null = null;
  private statsOn = false;
  private counted = { frames: 0, since: 0 };
  private stop = new AbortController();
  private awake = new Awake(this.stop.signal);
  private listeners = new Set<() => void>();
  private view: View;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new Scene(canvas);
    this.scene.setTable(this.setup);
    void this.scene.setVenue(this.settings.venue);
    this.sound.volume = this.settings.volume;
    this.pickQuality();
    this.view = this.snapshot();
    this.placeBalls();
    const on = { signal: this.stop.signal };
    document.addEventListener('pointerlockchange', () => this.lockChanged(), on);
    document.addEventListener('mousemove', e => this.mouseMoved(e), on);
    document.addEventListener('mousedown', e => this.mouseDown(e), on);
    document.addEventListener('mouseup', () => this.stroke.end(), on);
    document.addEventListener('contextmenu', e => { if (this.playing) e.preventDefault(); }, on);
    document.addEventListener('wheel', e => this.wheel(e), on);
    document.addEventListener('keydown', e => this.keyDown(e), on);
    document.addEventListener('keyup', e => this.keys.delete(e.code), on);
    addEventListener('blur', () => this.keys.clear(), on);
    // 쓰는 도중에 휴대폰을 돌리면 붙들고 있던 높이가 맞지 않는다
    addEventListener('resize', () => { if (innerWidth !== this.heldWidth) this.canvas.style.height = ''; }, on);
    this.frame = requestAnimationFrame(t => { this.last = t; this.tick(t); });
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.stop.abort();
    clearTimeout(this.release);
    this.awake.set(false);
    this.bot?.dispose();
    this.forecaster.dispose();
    this.sound.dispose();
    this.scene.dispose();
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  getView = () => this.view;

  /** 마우스를 화면에 가두고 시작한다. Esc를 누른 직후에는 브라우저가 잠깐 거절할 수 있다. */
  async start(): Promise<void> {
    this.sound.unlock();
    if (TOUCH) {
      this.playing = true;
      this.awake.set(true);
      if (this.settings.full) void fillScreen(this.settings.turn);
      return this.publish();
    }
    try {
      await this.canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (e) {
      // 마우스 가속 끄기를 지원하지 않는 환경이면 일반 방식으로 다시 시도한다
      if (!(e instanceof DOMException) || e.name !== 'NotSupportedError') throw e;
      await this.canvas.requestPointerLock();
    }
  }

  /** 전체 화면을 켜거나 끈다. 끄면 다음에 시작할 때도 켜지 않는다. */
  toggleFull(): void {
    const full = !filled();
    this.change({ full });
    if (full) void fillScreen(this.settings.turn); else void document.exitFullscreen();
  }

  /** 메뉴를 연다. */
  pause(): void {
    if (!TOUCH) return document.exitPointerLock();
    this.awake.set(false);
    this.setPlaying(false);
  }

  change(patch: Partial<Settings>): void {
    const { kind } = this.settings;
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.sound.volume = this.settings.volume;
    if (patch.quality) this.pickQuality();
    if (patch.venue) void this.scene.setVenue(patch.venue);
    if (patch.turn && filled()) void fillScreen(patch.turn);
    if (this.settings.kind !== kind && !this.online) this.quit();
    this.publish();
  }

  private setKind(kind: GameKind): void {
    if (this.kind === kind) return;
    this.kind = kind;
    this.setup = SETUPS[kind];
    this.scene.setTable(this.setup);
  }

  /** AI와의 새 경기를 처음 배치에서 시작한다. 이어서 다시 하면 선공을 바꾼다. */
  newMatch(): void {
    const { kind, rules, target } = this.settings, you = this.bot && this.me === 0 ? 1 : 0, names = you === 0 ? ['나', 'AI'] : ['AI', '나'], looks = names.map(n => n === 'AI' ? aiLook(this.settings.venue) : 'hoodie');
    this.quit();
    this.match = newMatch(kind, rules, names.map(name => ({ name, target: target[kind] })));
    const { yaw, ...at } = SPAWNS[you];
    this.at = at;
    this.yaw = yaw;
    const bot = this.bot = new Bot(1 - you, SPAWNS, {
      strike: p => {
        this.strike({ dirX: Math.cos(p.yaw), dirY: Math.sin(p.yaw), side: p.side, top: p.top, speed: p.speed, lift: Math.sin(p.lift) });
        this.scene.rivalStrikes(bot.seat);
      },
      chalk: () => { this.bodies = this.bodies.with(bot.seat, afterChalk(this.bodies[bot.seat])); },
    });
    this.scene.setLook(looks[you]);
    this.scene.setRivals([{ seat: bot.seat, name: 'AI', height: BOT_HEIGHT, look: looks[bot.seat] }]);
    this.publish();
  }

  /** 경기를 그만두고 처음 배치로 돌아간다. */
  quit(): void {
    this.match = null;
    this.online = null;
    this.bot?.dispose();
    this.bot = null;
    this.scene.setRivals([]);
    this.cue = 0;
    this.setKind(this.settings.kind);
    this.reset();
    this.at = { x: -2.1, y: -1.5 };
    this.yaw = 0.62;
    this.pitch = -0.42;
    this.height = this.settings.height;
    this.publish();
  }

  private pickQuality(): void {
    const { quality } = this.settings;
    this.level = quality === 'low' ? LEVELS.length - 1 : quality === 'auto' && TOUCH ? 1 : 0;
    this.applyQuality();
  }

  private applyQuality(): void {
    this.scene.setQuality(LEVELS[this.level]);
    this.watch.reset();
  }

  private reset(): void {
    this.playback = null;
    this.pace = PACE.first;
    this.pending = this.call = this.act = this.lastSpeed = null;
    this.bodies = freshBodies();
    this.quiet = 0;
    this.mock = this.rivalDance = this.news = this.air = this.feat = this.fete = null;
    this.reading = this.above = false;
    this.before = null;
    this.scene.crowd.clear();
    this.balls = openingBalls(this.kind, 0);
    this.standUp();
    this.placeBalls();
  }

  /** 상대 없이 혼자 치는 중인지 */
  private get alone(): boolean { return !this.match && !this.online; }

  /** 혼자 칠 때 공을 처음 배치로 돌려놓는다. */
  restart(): void { if (this.alone) this.reset(); }

  /** 혼자 칠 때 방금 친 샷을 되돌린다. 공이 구르는 중에도 된다. */
  undo(): void {
    if (!this.alone || !this.before || this.stroke.kind) return;
    this.playback = this.pending = this.call = this.feat = this.fete = null;
    this.scene.crowd.clear();
    ({ balls: this.balls, bodies: this.bodies } = this.before);
    this.before = null;
    this.standUp();
    this.placeBalls();
  }

  private placeBalls(): void {
    this.balls.forEach((b, i) => this.scene.setBall(i, { ...b, wx: 0, wy: 0, wz: 0 }, 0));
  }

  // ---- 온라인 ----

  attach(net: Net): void {
    this.net = net;
    net.handlers = {
      state: s => this.roomState(s),
      shot: r => this.roomShot(r),
      taunt: (by, dance) => {
        if (!this.online || by === this.online.you) return;
        // 한 사람만 할 수 있으므로 거의 동시에 눌렀으면 늦은 쪽이 그만둔다
        if (isDance(this.act?.kind)) this.act = null;
        this.teased(by, dance);
      },
      condition: c => { this.bodies = c; },
      luck: luck => { this.luck = luck; },
      presence: (connected, clock, paused) => {
        const o = this.online;
        if (!o) return;
        if (!o.outcome) this.setClock(clock, paused);
        // 여럿이면 끊긴 사람을 두고 이어서 하므로 우두커니 서 있지 않게 숨긴다
        if (connected.length > 2) connected.forEach((on, i) => { if (!on) this.scene.setRival(i, null); });
      },
      chat: line => {
        if (line.nick === net.getView().nick) return;
        if (this.online) this.scene.rivalSays(this.online.names.indexOf(line.nick), line.text);
        this.sound.pop();
      },
      pose: (by, p) => { if (this.online) this.scene.setRival(by, p, this.cue); },
    };
  }

  /** 다른 사람이 세러머니를 시작했다. */
  private teased(by: number, dance: Dance): void {
    const at = this.scene.rivalAt(by), shooter = this.mock?.shooter ?? this.turn, foe = shooter === this.me ? this.at : this.scene.rivalAt(shooter) ?? this.at;
    this.mock = null;
    this.rivalDance = { by, dance, time: 0, watch: at !== null };
    this.reading = false;
    this.route = null;
    this.stroke.end();
    if (at) this.setStage(at, Math.atan2(foe.y - at.y, foe.x - at.x), false);
    this.scene.crowd.react('party', DANCE_TIME);
  }

  private setClock(ms: number | null, paused: boolean): void {
    const o = this.online!;
    o.clockEnd = ms === null ? null : performance.now() + ms;
    o.left = ms ?? 0;
    o.paused = paused;
  }

  /** 서버의 상태로 통째로 맞춘다: 시작, 재접속, 시간 초과, 거절된 샷, 경기 끝 */
  private roomState(s: RoomState | null): void {
    // 하던 경기가 없어졌으면 메뉴로 나와야 까닭을 볼 수 있다
    if (!s) { if (this.online) { this.quit(); this.pause(); } return; }
    if (!s.match || !this.net) return; // 아직 상대를 기다리는 중
    const names = s.seats.map(p => p.nick), key = [s.room, s.you, ...names].join();
    if (this.online?.key !== key) {
      this.quit();
      this.setKind(s.options.kind);
      const { yaw, ...at } = SPAWNS[s.you], looks = playerLooks(names);
      this.at = at;
      this.yaw = yaw;
      this.online = { net: this.net, you: s.you, key, names, clockEnd: null, paused: false, left: 0, outcome: null, waiting: false, sent: 0, lastPose: '' };
      this.scene.setLook(looks[s.you]);
      this.scene.setRivals(s.seats.flatMap((p, seat) => seat === s.you ? [] : [{ seat, name: p.nick, height: p.height, look: looks[seat] }]));
    }
    s.seats.forEach((p, i) => { if (p.left) this.scene.setRival(i, null); });
    const out = this.match && s.match.players.findIndex((p, i) => p.gone && !this.match!.players[i]?.gone);
    if (out !== null && out >= 0 && s.phase !== 'over') this.news = { text: `${names[out]} 님이 경기에서 빠졌습니다`, until: performance.now() + 4000 };
    // 다른 사람이 빠졌다는 소식뿐이면 겨냥하던 자세를 그대로 둔다
    if (!s.note && s.phase === 'aim' && this.match && this.match.winner === null && this.match.turn === s.match.turn && !this.playback && !this.online.outcome && !this.online.waiting && String(s.balls.flatMap(b => [b.x, b.y])) === String(this.balls.flatMap(b => [b.x, b.y]))) {
      this.match = s.match;
      this.bodies = s.conditions;
      this.setClock(s.clock, s.paused);
      return this.publish();
    }
    this.online.outcome = this.playback = this.pending = null;
    if (s.phase !== 'over') { this.mock = this.rivalDance = null; if (isDance(this.act?.kind)) this.act = null; }
    this.online.waiting = false;
    this.standUp();
    // 기권이나 시간 초과로 끝난 경기는 샷의 결과 없이 여기로 온다
    this.ovation(s.match);
    this.match = s.match;
    this.cue = s.match.ball;
    this.balls = s.balls;
    this.bodies = s.conditions;
    this.luck = s.luck;
    this.call = s.note === 'timeout' ? { text: '제한 시간이 지났습니다', tone: 'bad' }
      : s.note === 'rejected' ? { text: '서버가 받지 않은 샷입니다', tone: 'bad' } : null;
    this.setClock(s.clock, s.paused);
    this.placeBalls();
    this.publish();
  }

  private roomShot(r: ShotResult): void {
    const o = this.online;
    if (!o) return;
    // 화면이 뒤처져 앞 샷을 아직 재생 중이면 먼저 끝낸다
    if (o.outcome) { this.playback = null; this.settle(); }
    if (r.by !== o.you) { this.launch(r.shot, r.gust); this.scene.rivalStrikes(r.by); }
    else if (this.playback && (r.gust || !!r.shot.slip !== this.miscue)) {
      // 이미 재생하고 있는 내 샷에 바람을 끼워 넣는다. 불기 전까지의 궤적은 같다.
      // 치는 순간 술이 깨거나 해서 삑사리 여부가 서버와 달랐을 때도 서버의 결과로 바꾼다
      const blown = simulate(this.setup.table, this.from, this.cue, r.shot, true, r.gust);
      this.playback.swap(blown);
      this.balls = blown.final;
      this.feat = this.fete ? null : featOf(this.kind, blown.events, this.cue);
      this.suspense = this.held ? null : suspenseOf(this.kind, blown.events, this.cue);
      this.miscue = !!r.shot.slip;
      if (r.gust) this.scene.crowd.enter(r.gust, this.playback.time, this.setup.table);
    }
    o.outcome = r;
    this.bodies = r.conditions;
    this.setClock(r.clock === null ? null : r.rest + r.clock, false);
    if (!this.playback) { this.settle(); this.placeBalls(); }
  }

  private sendPose(now: number, pose: Pose, gap: number): void {
    const o = this.online;
    // 여럿이면 치지 않는 사람은 절반만 보내 서버의 무료 한도를 아낀다
    if (!o || now - o.sent < POSE_EVERY * (o.names.length > 2 && this.match?.turn !== o.you ? 2 : 1)) return;
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const feet = this.mode === 'stance' && this.stand ? riseFrom(this.stand, this.setup.table, WALKWAY) : this.at;
    const p: AvatarPose = {
      x: r(pose.x), y: r(pose.y), z: r(pose.z), yaw: r(pose.yaw), pitch: r(pose.pitch), fx: r(feet.x), fy: r(feet.y), up: r(this.air?.up ?? 0), act: this.act?.kind ?? null, left: this.mode === 'stance' ? this.left : this.settings.left,
      cue: this.mode === 'stance' ? { yaw: r(this.aim), lift: r(this.lift), side: r(this.side), top: r(this.top), gap: r(gap), body: this.stand?.body } : null,
    };
    const text = JSON.stringify(p);
    if (text === o.lastPose && now - o.sent < 1000) return; // 가만히 있으면 1초에 한 번만
    if (o.net.send({ type: 'pose', pose: p })) { o.lastPose = text; o.sent = now; }
  }

  // ---- 입력 ----

  private lockChanged(): void { this.setPlaying(document.pointerLockElement === this.canvas); }

  private setPlaying(on: boolean): void {
    this.playing = on;
    if (this.typing) this.holdCanvas(false);
    this.typing = false;
    this.nudging = 0;
    this.stick = { x: 0, y: 0 };
    this.gazing = { x: 0, y: 0 };
    this.keys.clear();
    this.stroke.end();
    this.publish();
  }

  /** 채팅을 쓰는 동안에는 걷기와 단축키, 큐를 멈춘다. 둘러보기만 할 수 있다. */
  setTyping(on: boolean): void {
    if (on !== this.typing) this.holdCanvas(on);
    this.typing = on;
    this.keys.clear();
    this.stroke.end();
    this.publish();
  }

  /** 자판이 올라오며 화면 높이를 줄이는 브라우저가 있다. 쓰는 동안 그리는 크기를 붙들어 화면이 납작해지지 않게 한다. */
  private holdCanvas(on: boolean): void {
    if (!TOUCH) return;
    const { canvas } = this;
    clearTimeout(this.release);
    if (on) { canvas.style.height ||= `${canvas.clientHeight}px`; this.heldWidth = innerWidth; return; }
    // 아이폰은 자판이 내려가도 화면이 밀려 올라가 있을 때가 있다
    scrollTo(0, 0);
    this.release = setTimeout(() => { canvas.style.height = ''; }, 500); // 자판이 다 내려갈 때까지
  }

  // 손가락으로 눌러도 마우스 이벤트가 따라오므로 터치 기기에서는 마우스를 보지 않는다
  private mouseMoved(e: MouseEvent): void {
    if (!this.playing || TOUCH) return;
    const speed = 0.0022; // 마우스 1px에 도는 각도(라디안)
    if (this.mode === 'walk') return this.lookAround(e.movementX * speed, e.movementY * speed);
    if (this.stroke.kind) return this.moveCue(e.movementY, e.timeStamp);
    if (this.above) {
      const push = pushAcross(e.movementX, e.movementY, this.aim, this.north) * speed * 0.35;
      return this.turnAim(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? push * 0.15 : push, 0);
    }
    if (this.keys.has('Space')) return this.lookAside(e.movementX * speed, e.movementY * speed);
    const fine = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 0.15 : 1;
    this.turnAim(e.movementX * speed * 0.35 * fine, e.movementY * speed * 0.35 * fine);
  }

  private mouseDown(e: MouseEvent): void {
    if (TOUCH) return;
    if (this.typing) return e.preventDefault(); // 누르면 쓰던 칸에서 빠져나온다
    if (e.button === 0) this.grabCue('shoot', e.timeStamp);
    if (e.button === 2) this.grabCue('practice', e.timeStamp);
  }

  private lookAround(right: number, down: number): void {
    if (isDance(this.act?.kind) || this.watching || this.reading || this.route) return;
    this.yaw -= right;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - down));
  }

  private turnAim(right: number, down: number): void {
    if (this.playback || this.follow > 0 || this.typing || this.stroke.kind || this.watching) return;
    if (right) this.aimTo = null;
    this.aim -= right;
    this.look = Math.max(-0.5, Math.min(0.6, this.look - down));
    this.updateLift();
  }

  // 다 엎드리기 전에 잡아도 받는다. 화면이 잠깐 멈추면 엎드리는 시간이 늘어나, 기다리게 하면 누른 것이 사라진다
  private grabCue(kind: 'shoot' | 'practice', t: number): void {
    if (!this.playing || this.mode !== 'stance' || this.playback || this.follow > 0 || this.watching) return;
    this.followAim(1);
    this.faceAim();
    this.stroke.begin(kind, t);
  }

  /** 엎드린 채 겨냥은 그대로 두고 시점만 돌린다. */
  private lookAside(right: number, down: number): void {
    if (this.mode !== 'stance' || this.above || this.watching) return;
    this.gazeBack = false;
    this.gaze = { x: Math.max(-GAZE.side, Math.min(GAZE.side, this.gaze.x - right)), y: Math.max(-GAZE.down, Math.min(GAZE.up, this.gaze.y - down)) };
  }

  /** 시점을 겨냥하는 쪽으로 되돌린다. */
  faceAim(): void { this.gazeBack = true; this.gazing = { x: 0, y: 0 }; this.keys.delete('Space'); }
  /** 엎드려 둘러보는 방향 패드를 민 정도: 오른쪽과 위, -1~1 */
  peek(right: number, up: number): void { this.gazing = { x: right, y: up }; }

  private moveCue(dy: number, t: number): void {
    if (this.playback || this.follow > 0 || this.typing) return;
    const hit = this.stroke.move(dy, t);
    if (hit !== null) this.shoot(hit);
  }

  // ---- 손가락과 버튼 ----

  /** 화면을 민다. ms는 앞 움직임과의 간격 */
  swipe(dx: number, dy: number, ms: number): void {
    if (!this.playing) return;
    if (this.mode === 'walk') return this.lookAround(dx * LOOK, dy * LOOK);
    if (this.above) { const push = pushAcross(dx, dy, this.aim, this.north); return this.turnAim(push * aimGain(push, ms), 0); }
    this.turnAim(dx * aimGain(dx, ms), dy * aimGain(dy, ms) * 0.5);
  }

  /** 내려다보며 테이블을 누르면 그쪽을 겨냥한다. x와 y는 화면의 자리(px) */
  aimAt(x: number, y: number): void {
    if (!this.above || !this.settled || this.watching) return;
    const ball = this.balls[this.cue], to = spotAt(this.setup.table, this.frameNow(), this.north, x, y);
    if (Math.hypot(to.x - ball.x, to.y - ball.y) > 0.06) this.aimTo = Math.atan2(to.y - ball.y, to.x - ball.x);
  }

  /** 위에서 내려다보거나 그만둔다. 걷거나 겨냥하거나 공이 구를 때 모두 된다. */
  toggleAbove(): void {
    if (!this.playing || this.watching) return;
    this.above = !this.above;
    this.reading = false;
    if (this.above) this.north = topYaw(this.mode === 'stance' ? this.aim : this.yaw);
  }

  private frameNow() { return frameOf(this.canvas.clientWidth, this.canvas.clientHeight, TOUCH); }

  /** 조이스틱으로 걷는다. 걸어가던 길이 있으면 그만둔다. */
  stroll(right: number, forward: number): void {
    this.stick = { x: right, y: forward };
    if (right || forward) this.route = null;
  }

  /** 칠 공이 가까우면 서 있는 쪽에서 그대로 엎드리고, 멀면 공 뒤로 걸어가 엎드린다. */
  hit(): void { if (this.watching) return; if (this.near) this.address(); else this.goHit(); }

  /** 큐 자리를 누르고, 움직이고, 뗀다. height는 큐 자리의 높이(px) */
  cueDown(t: number): void { this.grabCue('shoot', t); }
  cueMove(dy: number, height: number, t: number): void { this.moveCue(cuePixels(dy, height), t); }
  cueUp(): void { this.stroke.end(); }

  /** 누르고 있는 동안 아주 조금씩 돌린다. -1 왼쪽, 1 오른쪽, 0 그만 */
  nudge(way: number): void { this.nudging = way; }

  /** 당점을 지금 자리에서 옮긴다. 끝에 닿은 뒤에도 되돌리면 바로 따라온다. */
  moveTip(side: number, top: number): void { this.setTip(this.side + side, this.top + top); }

  setTip(side: number, top: number): void {
    if (this.mode !== 'stance' || this.stroke.kind || this.playback) return;
    Object.assign(this, fitTip(side, top));
    this.updateLift();
  }

  /** 테이블을 돌아 공 뒤로 가서, 가까운 목적구를 겨냥해 엎드린다. */
  private goHit(): void {
    if (!this.ready || this.mode === 'stance') return;
    const { table } = this.setup, ball = this.balls[this.cue], away = (b: Point) => Math.hypot(b.x - ball.x, b.y - ball.y);
    // 초구는 보통 건너편 빨간 공부터 맞히므로 그쪽을 먼저 본다. 엎드린 뒤 바꿀 수 있다
    const first = openingTarget(this.kind, this.balls, this.cue);
    const target = first !== null ? this.balls[first] : this.balls.filter((_, i) => i !== this.cue && !(this.kind === 'four' && i < 2)).reduce((a, b) => away(b) < away(a) ? b : a);
    const aim = Math.atan2(target.y - ball.y, target.x - ball.x);
    this.go([standBehind(ball, aim, table)], at => Math.atan2(ball.y - at.y, ball.x - at.x), () => this.address(aim));
  }

  /** 냉장고까지 가서 마신다. */
  goDrink(): void {
    if (this.watching || this.mode === 'stance' || !this.thirsty) return;
    if (atFridge(this.at)) return this.takeBeer();
    const { table } = this.setup, front = { x: FRIDGE.x, y: FRIDGE.y - 0.9 };
    this.go([{ x: table.length / 2 + WALKWAY, y: table.width / 2 + WALKWAY }, front], at => Math.atan2(FRIDGE.y - at.y, FRIDGE.x - at.x), () => this.takeBeer());
  }

  private go(stops: Point[], face: (at: Point) => number, then: () => void): void {
    if (this.act?.kind !== 'chalk') this.act = null; // 초크칠은 걸으면서도 한다
    this.route = { path: new Route([this.at, ...stops], this.setup.table, HURRY), face, then };
  }

  /** 손이나 자세를 바꿀 수 있음. 엎드리는 중에도 된다 */
  private get settled(): boolean { return this.mode === 'stance' && !this.stroke.kind && !this.playback && this.follow <= 0; }

  /** 큐를 다른 손으로 바꿔 쥔다. 이번 샷에만 쓴다. */
  swapHand(): void {
    if (!this.settled) return;
    this.left = !this.left;
    this.wish = null;
    this.updateLift();
  }

  /** 서기, 걸터앉기, 다리 걸치기 가운데 이 자리에서 되는 다음 자세로 바꾼다. */
  swapBody(): void {
    if (!this.settled || !this.nextBody) return;
    this.wish = this.nextBody;
    this.updateLift();
  }

  private get canRetarget(): boolean { return this.settled && openingTarget(this.kind, this.balls, this.cue) !== null; }

  /** 4구 초구에서 먼저 맞힐 빨간 공을 다른 쪽으로 바꾼다. */
  swapTarget(): void {
    if (!this.canRetarget) return;
    const ball = this.balls[this.cue], now = this.aimTo ?? this.aim;
    const off = (yaw: number) => Math.abs(Math.atan2(Math.sin(yaw - now), Math.cos(yaw - now)));
    this.aimTo = [2, 3].map(i => Math.atan2(this.balls[i].y - ball.y, this.balls[i].x - ball.x)).reduce((a, b) => off(b) > off(a) ? b : a);
  }

  /** 바꾼 공 쪽으로 돌아간다. k가 1이면 바로 마친다. */
  private followAim(k: number): void {
    if (this.aimTo === null) return;
    const left = Math.atan2(Math.sin(this.aimTo - this.aim), Math.cos(this.aimTo - this.aim)), done = k >= 1 || Math.abs(left) < 0.002;
    this.aim = done ? this.aimTo : this.aim + left * k;
    if (done) this.aimTo = null;
    this.updateLift();
  }

  rise(): void { this.standUp(); }
  /** 제자리나 걷는 중에 뛰어오른다. 저절로 걸어가는 중에도 된다. */
  jump(): void { if (this.canJump) this.air = { up: 0, speed: LEAP }; }
  chalkUp(): void { this.begin('chalk'); }
  taunt(): void { this.startTaunt(); }
  again(): void { if (this.online) this.online.net.send({ type: 'rematch' }); else this.newMatch(); }
  /** 예상 경로를 켜거나 끈다. 온라인에서는 안 된다. */
  toggleGuide(): void { if (!this.online) this.change({ guide: !this.settings.guide }); }

  private wheel(e: WheelEvent): void {
    if (this.playing && this.mode === 'stance') this.posture = Math.max(0.7, Math.min(2.2, this.posture + Math.sign(e.deltaY) * 0.1));
  }

  private keyDown(e: KeyboardEvent): void {
    if (!this.playing || this.typing) return;
    if (this.online && (e.code === 'Enter' || e.code === 'NumpadEnter')) {
      e.preventDefault(); // 이 Enter가 새로 생긴 칸에 들어가지 않게 한다
      if (!e.repeat) this.setTyping(true);
      return;
    }
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat || this.watching) return;
    if (e.code === 'KeyE') { if (this.mode === 'stance') this.standUp(); else this.address(); }
    if (e.code === 'KeyX') this.swapHand();
    if (e.code === 'KeyV') this.swapBody();
    if (e.code === 'KeyB') this.swapTarget();
    if (e.code === 'KeyC') { this.side = this.top = 0; this.updateLift(); }
    if (e.code === 'KeyT') this.startTaunt();
    if (e.code === 'KeyQ') this.begin('chalk');
    if (e.code === 'Space') this.jump();
    if (e.code === 'Tab') this.toggleBoard();
    if (e.code === 'Digit1' || e.code === 'Numpad1') this.takeBeer();
    if (e.code === 'KeyF') { this.statsOn = !this.statsOn; this.stats = null; this.counted = { frames: 0, since: performance.now() }; }
    if (e.code === 'Digit2' || e.code === 'Numpad2') this.toggleAbove();
    if (e.code === 'KeyR') { if (this.alone) this.restart(); else if (this.match && this.match.winner !== null) this.again(); }
    if (e.code === 'KeyZ') this.undo();
    if (e.code === 'KeyG') this.toggleGuide();
  }

  // ---- 샷 ----

  /** 내가 칠 차례이고 공이 멈춰 있음 */
  private get ready(): boolean {
    if (this.match && (this.match.turn !== this.me || this.online?.waiting)) return false;
    return !this.playback && (this.match?.winner ?? null) === null;
  }

  private get near(): boolean {
    const ball = this.balls[this.cue];
    return this.ready && Math.hypot(ball.x - this.at.x, ball.y - this.at.y) <= REACH;
  }

  private get canJump(): boolean { return this.playing && this.mode === 'walk' && this.crouch === 0 && !this.air && !this.reading && !this.watching; }

  /** 벽의 점수판을 가까이서 보거나 그만 본다. 움직여도 돌아온다. */
  toggleBoard(): void {
    if (this.reading) this.reading = false;
    else if (this.playing && !this.watching && this.mode === 'walk' && this.crouch === 0 && !this.route && !isDance(this.act?.kind)) this.reading = true;
  }

  private get thirsty(): boolean { return canDrink(this.bodies[this.me]) && (this.match?.winner ?? null) === null; }

  /** aim을 주면 그 방향을 겨냥해 엎드린다. 없으면 서 있는 쪽에서 공을 본다. */
  private address(aim?: number): void {
    const ball = this.balls[this.cue];
    if (aim === undefined ? !this.near : !this.ready) return;
    this.mode = 'stance';
    this.reading = false;
    this.act = null;
    this.call = null;
    this.stancePoint = ball;
    this.aim = aim ?? Math.atan2(ball.y - this.at.y, ball.x - this.at.x);
    this.look = this.side = this.top = 0;
    this.miscue = false;
    this.stand = this.wish = this.aimTo = null;
    this.gaze = { x: 0, y: 0 };
    this.left = this.settings.left;
    this.updateLift();
  }

  private standUp(): void {
    this.stroke.end();
    this.follow = 0;
    this.route = this.aimTo = null;
    this.gaze = { x: 0, y: 0 };
    if (this.mode !== 'stance') return;
    this.mode = 'walk';
    if (this.stand) this.at = riseFrom(this.stand, this.setup.table, WALKWAY);
    this.yaw = this.aim;
    this.pitch = -0.45;
  }

  private updateLift(): void {
    this.lift = minCueLift(this.setup.table, this.balls, this.cue, { x: Math.cos(this.aim), y: Math.sin(this.aim) }, this.side, this.top);
    this.stand = takeStance(this.setup.table, this.balls, this.cue, this.aim, this.lift, this.top, this.height, this.stand, true, { left: this.left, body: this.wish });
    const can = bodiesFor(this.setup.table, this.balls[this.cue], this.aim, this.lift, this.height, this.left), now = this.stand.body;
    this.nextBody = [...BODIES, ...BODIES].slice(BODIES.indexOf(now) + 1).find(b => b !== now && can.includes(b)) ?? null;
  }

  /** 지금 겨냥과 당점으로 이 세기로 치는 샷 */
  private shotAt(speed: number): Shot { return { dirX: Math.cos(this.aim), dirY: Math.sin(this.aim), side: this.side, top: this.top, speed, lift: Math.sin(this.lift) }; }

  private shoot(speed: number): void {
    const shot = this.shotAt(speed);
    // 연결이 끊긴 동안 친 샷은 서버가 모르므로 치지 않은 것으로 한다
    if (this.online && !this.online.net.send({ type: 'shot', shot })) { this.call = { text: '연결이 끊겨 치지 못했습니다', tone: 'bad' }; return; }
    this.pace = Math.max(PACE.least, speed);
    this.strike(shot);
    this.follow = 0.45;
    this.jolt = { left: JOLT.time, power: Math.min(1, speed / CUE.maxSpeed) };
    // 지원하는 휴대폰에서는 손에도 전한다(아이폰의 브라우저에는 없다)
    if (TOUCH) navigator.vibrate?.(Math.round(8 + 22 * this.jolt.power));
  }

  /** 큐가 나가는 쪽으로 화면을 몇 mm 밀었다가 되돌린다. 겨냥과 상대에게 보내는 자세는 그대로다. */
  private shake(view: Pose, dt: number): Pose {
    const { jolt } = this;
    if (jolt.left <= 0) return view;
    const push = Math.sin(Math.PI * (jolt.left / JOLT.time) ** 2) * jolt.power;
    jolt.left -= dt;
    return { ...view, x: view.x + Math.cos(this.aim) * JOLT.far * push, y: view.y + Math.sin(this.aim) * JOLT.far * push, z: view.z - JOLT.far * 0.4 * push };
  }

  /** 지금 차례인 사람이 친다. */
  private strike(shot: Shot): void {
    if (this.alone) this.before = { balls: this.balls, bodies: this.bodies };
    const { turn } = this, slip = slips(this.bodies[turn], shot.side, shot.top, this.luck);
    this.launch({ ...shot, slip });
    // 온라인에서는 서버가 세고 다음 난수를 보낸다
    if (!this.online) { this.bodies = this.bodies.with(turn, afterShot(this.bodies[turn])); this.luck = Math.random(); }
  }

  /** 샷을 계산해 재생을 시작한다. 온라인에서는 서버도 같은 계산을 하고, 점수는 서버의 결과를 쓴다. */
  private launch(shot: Shot, given: Gust | null = null): void {
    const { speed } = shot, { table } = this.setup;
    this.from = this.balls;
    let result = simulate(table, this.balls, this.cue, shot), gust = given;
    if (!this.online) {
      gust = planGust(this.quiet, table, result, this.cue, shot, Math.random);
      this.quiet = gust ? 0 : this.quiet + 1;
    }
    if (gust) {
      result = simulate(table, this.balls, this.cue, shot, true, gust);
      this.scene.crowd.enter(gust, 0, table);
    }
    this.mock = this.fete = null;
    this.feat = featOf(this.kind, result.events, this.cue);
    this.suspense = suspenseOf(this.kind, result.events, this.cue);
    this.held = false;
    this.miscue = result.events[0]?.type === 'miscue';
    this.lastSpeed = speed;
    this.call = null;
    this.pending = this.online ? null : judge(this.kind, result.events, this.cue);
    this.balls = result.final;
    this.playback = new Playback(result);
    this.sound.cue(speed, this.miscue);
  }

  /** 공이 모두 멈춘 뒤 점수와 차례를 정한다. */
  private settle(): void {
    const o = this.online;
    this.scene.crowd.relax();
    if (o) {
      const r = o.outcome;
      o.waiting = r === null;
      if (!r) return;
      this.call = callShot(this.kind, r.judgement, this.match, r.match);
      this.respond(r.judgement, r.by);
      this.ovation(r.match);
      this.match = r.match;
      this.balls = r.balls;
      this.cue = r.match.ball;
      o.outcome = null;
      return;
    }
    const j = this.pending;
    this.pending = null;
    if (!j) return;
    const before = this.match;
    this.respond(j, this.turn);
    if (before) {
      const { match, change } = applyShot(before, j);
      this.ovation(match);
      this.match = match;
      this.cue = match.ball;
      if (change === 'last') this.balls = openingBalls(match.kind, 1);
    }
    this.call = callShot(this.kind, j, before, this.match);
  }

  // ---- 서서 하는 동작 ----

  /** 지금 이 화면을 보는 사람의 번호 */
  private get me(): number { return this.online?.you ?? (this.bot ? 1 - this.bot.seat : 0); }
  /** 지금 칠 사람의 번호 */
  private get turn(): number { return this.match?.turn ?? 0; }

  /** 샷 결과에 구경꾼이 반응하고, 실수였으면 상대가 세러머니를 할 수 있게 한다. */
  private respond(j: Judgement, shooter: number): void {
    const { crowd } = this.scene, foul = canTaunt(j);
    if (this.match && foul) this.mock = { shooter, until: performance.now() + TAUNT.window * 1000 };
    const dance = this.bot && foul && shooter === this.me ? this.bot.tease() : null;
    if (dance) this.teased(this.bot!.seat, dance);
    // 쿠션을 세 번 이상 돈 득점은 공이 맞은 순간에 이미 축하했다
    if (j.scored && this.fete) return;
    // 두 공을 다 맞히고도 쿠션이 모자라거나, 숨죽여 보던 공이 그냥 지나간 것은 아까운 샷이다
    if (!j.scored && !foul) { if (j.hits === 2 || this.held) crowd.react('sigh', 2.2); return; }
    // 이어서 세 번 넘게 넣고 있으면 더 크게 좋아한다
    const hot = j.scored && (this.match?.players[shooter]?.run ?? 0) >= 2;
    crowd.react(j.scored ? hot ? 'wow' : 'clap' : 'laugh');
    if (j.scored) this.sound.applause(); else this.sound.laugh();
  }

  /** 하던 경기가 이제 끝났으면 구경꾼이 모두 일어나 환호한다. */
  private ovation(next: Match): void {
    if (next.winner === null || this.match?.winner !== null) return;
    this.scene.crowd.react('win', 8);
    this.sound.applause();
  }

  private get mockable(): boolean {
    const { mock } = this;
    return mock !== null && performance.now() < mock.until && mock.shooter !== this.me && !this.playback && this.mode === 'walk' && !this.act;
  }

  private startTaunt(): void {
    if (!this.mockable || this.crouch > 0) return;
    this.route = null;
    this.reading = false;
    const dance = pickDance(this.danced);
    if (this.online && !this.online.net.send({ type: 'taunt', dance })) return;
    this.danced = dance;
    const { shooter } = this.mock!;
    this.mock = this.call = null;
    // 상대(없으면 테이블)를 바라보고 시작한다. 그 뒤에는 추면서 걷고 뛸 수 있다
    const face = this.scene.rivalAt(shooter) ?? { x: 0, y: 0 };
    this.yaw = Math.atan2(face.y - this.at.y, face.x - this.at.x);
    this.pitch = -0.1;
    this.setStage(this.at, this.yaw, true);
    this.begin(dance);
    this.scene.crowd.react('party', DANCE_TIME);
  }

  /** 춤추는 사람을 정면에서 비출 카메라를 놓는다. */
  private setStage(at: Point, yaw: number, starring: boolean): void {
    this.front = yaw;
    this.stage = stagePose(stageSpot(at, yaw, this.hurdles, null), at);
    this.starring = starring;
  }

  /** 세러머니를 비추는 카메라와 춤추는 사람 사이를 막는 것들 */
  private get hurdles(): Block[] {
    const { length, width } = this.setup.table, edge = 2 * TABLE_EDGE + 0.1;
    return [{ x: 0, y: 0, w: length + edge, d: width + edge }, BENCH, FRIDGE, ...CROWD_BLOCKS];
  }

  /** 춤추는 사람이 움직이면 카메라도 부드럽게 따라간다. */
  private followStage(at: Point, dt: number): void {
    const now = this.stage!, to = stageSpot(at, this.front, this.hurdles, now), k = 1 - Math.exp(-dt * 3.5);
    this.stage = stagePose({ x: now.x + (to.x - now.x) * k, y: now.y + (to.y - now.y) * k }, at);
  }

  /** 다른 사람의 세러머니를 보는 중. 끝날 때까지 움직이거나 칠 수 없다. 서버가 그만큼 제한 시간을 늘려 준다. 마시거나 초크칠하던 것은 마저 한다. */
  private get watching(): boolean { return this.rivalDance !== null && this.rivalDance.watch && this.playing && !this.playback && this.follow <= 0 && !this.act; }

  /** 위에서 내려다보거나, 겨냥은 그대로 두고 고개만 돌린 시점 */
  private seeFrom(dt: number, eye: Pose): Pose {
    this.over = Math.max(0, Math.min(1, this.over + (this.above ? dt : -dt) / 0.4));
    const { x, y } = this.gaze, seen = x || y ? { ...eye, yaw: eye.yaw + x * this.crouch, pitch: Math.max(-1.4, Math.min(0.9, eye.pitch + y * this.crouch)) } : eye;
    if (this.over === 0) return seen;
    const top = topPose(this.setup.table, this.frameNow(), this.north);
    return this.over === 1 ? top : { ...blendPose(seen, top, this.over), near: top.near! * Math.max(0, this.over * 2 - 1) };
  }

  /** 세러머니를 하는 동안 춤추는 사람을 비추고, 내 것이면 내 모습도 보여 주고 박자에 맞춰 소리를 낸다. */
  private playDance(dt: number, eye: Pose, seen: Pose): Pose {
    const { act } = this, dancing = isDance(act?.kind);
    this.outside = Math.max(0, Math.min(1, this.outside + (dancing || this.watching ? dt : -dt) / 0.4));
    if (this.rivalDance !== null) {
      const { by, dance, time: before } = this.rivalDance, time = this.rivalDance.time += dt;
      this.beat(dance, before, time);
      // 상대가 도중에 그만두면 같이 멈춘다
      if (time > DANCE_TIME || (time > 0.7 && !isDance(this.scene.rivalAct(by)))) this.rivalDance = null;
    }
    const star = dancing ? this.at : this.rivalDance && this.scene.rivalAt(this.rivalDance.by);
    if (star && this.stage) this.followStage(star, dt);
    const body: AvatarPose = { x: eye.x, y: eye.y, z: eye.z, yaw: eye.yaw, pitch: eye.pitch, fx: this.at.x, fy: this.at.y, up: this.air?.up ?? 0, cue: null, act: act?.kind ?? null, left: this.settings.left };
    this.scene.setSelf((this.starring && this.outside > 0.25) || (this.over > 0.25 && this.mode === 'walk' && this.crouch === 0) ? body : null, this.height, dt);
    return this.outside > 0 && this.stage ? blendPose(seen, this.stage, this.outside) : seen;
  }

  /** 점수판을 보는 동안 카메라를 그 앞으로 옮긴다. */
  private readBoard(dt: number, eye: Pose): Pose {
    this.closeup = Math.max(0, Math.min(1, this.closeup + (this.reading ? dt : -dt) / 0.45));
    this.scene.setBoard(this.match, this.kind);
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    return this.closeup > 0 ? blendPose(eye, boardPose(aspect, TOUCH && aspect > 1 ? 0.41 : 0), this.closeup) : eye;
  }

  private beat(dance: Dance, from: number, to: number): void { for (const b of beatsOf(dance)) if (b.t > from && b.t <= to) this.sound.dance(b.sound); }

  /** 서 있을 때만 한다. 걷거나 공을 보면서도 할 수 있고, 초크칠은 저절로 걸어가는 중에도 된다. */
  private begin(kind: Act): void {
    if (this.mode === 'walk' && !this.act && !this.watching && (kind === 'chalk' || !this.route)) this.act = { kind, time: 0 };
  }

  private takeBeer(): void {
    if (atFridge(this.at) && this.thirsty) this.begin('beer');
  }

  /** 다 마셨거나 초크칠을 끝냈다. 온라인에서는 서버에 알리고 답을 받아 바꾼다. */
  private treat(type: 'drink' | 'chalk'): void {
    if (!this.online) this.bodies = this.bodies.with(this.me, (type === 'drink' ? afterBeer : afterChalk)(this.bodies[this.me]));
    else if (!this.online.net.send({ type })) this.call = { text: `연결이 끊겨 ${type === 'drink' ? '마신' : '초크칠한'} 것이 반영되지 않았습니다`, tone: 'bad' };
  }

  private playAct(dt: number): void {
    const { act } = this;
    if (!act) return;
    const { kind } = act, before = act.time;
    act.time += dt;
    if (kind === 'chalk') {
      const turn = chalkTurns(act.time);
      if (turn > chalkTurns(before)) this.sound.chalk(turn % 2 === 0, turn > 1 && turn < CHALK_TURNS);
      if (act.time >= CHALK_TIME) { this.act = null; this.treat('chalk'); }
      return;
    }
    if (isDance(kind)) {
      this.beat(kind, before, act.time);
      if (act.time >= DANCE_TIME) this.act = null;
      return;
    }
    const passed = (at: number) => before < at * DRINK_TIME && act.time >= at * DRINK_TIME;
    if (passed(OPEN_AT)) this.sound.open();
    if (GULPS.some(passed)) this.sound.gulp();
    if (act.time < DRINK_TIME) return;
    this.act = null;
    this.treat('drink');
  }

  private fall(dt: number): void {
    const { air } = this;
    if (!air) return;
    air.up += air.speed * dt - GRAVITY * dt * dt / 2;
    air.speed -= GRAVITY * dt;
    if (air.up > 0) return;
    this.air = null;
    this.sound.step();
  }

  private tick = (now: number): void => {
    const gap = now - this.last, dt = Math.min(0.1, gap / 1000);
    this.last = now;
    this.measure(now, gap);
    if (this.playing) this.control(dt);

    if (this.follow > 0) {
      this.follow -= dt;
      if (this.follow <= 0) this.standUp();
    }
    this.crouch = Math.max(0, Math.min(1, this.crouch + (this.mode === 'stance' ? dt : -dt) / 0.45));

    this.fall(dt);
    this.playAct(dt);
    this.bodies = this.bodies.map(b => sober(b, dt));
    const tall = this.settings.height;
    this.height += (tall - this.height) * Math.min(1, dt * 6);
    if (Math.abs(tall - this.height) < 0.05) this.height = tall;

    const goal = viewOf(this.stand?.body ?? 'stand', this.left), ease = Math.min(1, dt * 7);
    for (const k of ['up', 'back', 'fov', 'roll'] as const) this.sight[k] += (goal[k] - this.sight[k]) * ease;
    const pose = this.pose(), view = this.readBoard(dt, this.playDance(dt, pose, this.seeFrom(dt, pose)));
    // 온라인에서는 다른 탭에 다녀온 시간만큼 건너뛰어 상대와 맞춘다
    if (this.playback) this.play(this.online ? gap / 1000 : dt, pose);
    this.rumble(pose);
    this.scene.setCamera(this.shake(view, dt));
    const tip = this.follow > 0 ? -0.12 * Math.min(1, (0.45 - this.follow) / 0.08) : this.stroke.gap;
    this.scene.setAiming(this.mode === 'stance' && !this.above ? Math.hypot(pose.x - this.stancePoint.x, pose.y - this.stancePoint.y) : null);
    // 메뉴를 연 동안 AI는 멈춰 기다린다
    if (this.bot && this.playing) this.scene.setRival(this.bot.seat, this.bot.update(dt, this.situation()), this.cue);
    if (this.online || this.bot) this.scene.updateRivals(dt, this.playback ? this.from : this.balls);
    if (this.online) this.sendPose(now, pose, tip);
    // 일어나는 동안에는 큐를 몸 쪽으로 거두고 받치던 손도 함께 물린다
    const down = this.mode === 'stance', rising = !down && this.crouch > RISEN;
    if (down) this.tipAt = tip;
    if (down || rising) this.scene.aimCue(this.stancePoint, this.aim, this.lift, this.side, this.top, this.tipAt + (down ? 0 : 1.3 * ((1 - this.crouch) / (1 - RISEN)) ** 2));
    else this.scene.hideCue();
    this.scene.setBridge(down || rising ? this.stand : null, this.stancePoint, this.aim, this.lift, this.top, (this.crouch - 0.5) * 2, dt);
    const { act } = this;
    this.scene.setChalk(act?.kind === 'chalk' && !this.over ? act.time / CHALK_TIME : null, this.settings.left, faded(this.bodies[this.me]));
    this.scene.setTips(this.bodies.map(faded), this.me);
    this.scene.setDrink(act?.kind === 'beer' && !this.over ? act.time / DRINK_TIME : null);
    this.scene.setHaze(this.playing ? haze(this.bodies[this.me].drunk, now / 1000) * BLUR : 0);
    this.scene.setForecast(this.foresee(), this.above);
    for (const s of this.scene.updateCrowd(dt, this.watched())) { if (s === 'step') this.sound.step(); else if (s === 'blow') this.sound.blow(); else if (s === 'whistle') this.sound.whistle(); else this.sound.laugh(); }
    this.scene.render();
    this.publish();
    this.frame = requestAnimationFrame(this.tick);
  };

  /** AI가 보는 경기 */
  private situation(): Situation {
    const { match, balls, cue, playback } = this, { seat } = this.bot!, idle = !playback && match!.winner === null, theirs = match!.turn === seat;
    return {
      question: idle && theirs ? { kind: this.kind, balls, cue, finishing: needsFinish(match!), level: this.settings.level } : null,
      waiting: idle && !theirs, balls: playback ? this.from : balls, cue, worn: this.bodies[seat].worn, ball: this.watched(), rival: this.at,
    };
  }

  /** 자동 화질이면 계속 느릴 때 한 단계씩 낮춘다. */
  private measure(now: number, gap: number): void {
    if (this.watch.add(gap) && this.settings.quality === 'auto' && this.level < LEVELS.length - 1) {
      this.level++;
      this.applyQuality();
    }
    if (!this.statsOn) return;
    this.counted.frames++;
    const span = now - this.counted.since;
    if (span < 500) return;
    this.stats = `초당 ${Math.round(this.counted.frames * 1000 / span)}장 · 화질 ${LEVELS.length - this.level}/${LEVELS.length} · ${this.scene.gpu}`;
    this.counted = { frames: 0, since: now };
  }

  private control(dt: number): void {
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + (this.mode === 'walk' ? this.stick.y : 0);
    const right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + (this.mode === 'walk' ? this.stick.x : 0);
    if (this.watching) return;
    if (forward || right || this.route) this.reading = false;
    if (this.mode === 'stance') this.followAim(Math.min(1, dt * 7));
    if (this.nudging && this.mode === 'stance') this.turnAim(this.nudging * NUDGE * dt, 0);
    if (this.gazing.x || this.gazing.y) this.lookAside(this.gazing.x * GAZE.speed * dt, -this.gazing.y * GAZE.speed * dt);
    // PC에서는 Space를 누르고 있는 동안만 둘러본다
    else if (this.gazeBack || (!TOUCH && !this.keys.has('Space'))) { const { x, y } = this.gaze, k = Math.hypot(x, y) < 0.002 ? 0 : Math.exp(-dt * 8); if (x || y) this.gaze = { x: x * k, y: y * k }; }
    if (this.route) {
      const { path, face, then } = this.route;
      if (!path.done) this.at = path.step(dt);
      const to = face(this.at), k = Math.min(1, dt * 6);
      this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * k;
      this.pitch += (-0.42 - this.pitch) * k;
      // 뛰어올랐으면 내려오고, 초크칠하던 중이면 마저 한 뒤에 엎드린다
      if (path.done && !this.air && !this.act) { this.route = null; then(); }
    } else if (this.mode === 'walk') {
      // 카메라가 눈에서 떨어져 있으면 화면에 보이는 방향대로 걷고, 몸은 가는 쪽을 본다
      const afar = isDance(this.act?.kind) ? this.stage!.yaw : this.above ? this.north : null, was = this.at;
      this.at = walk(was, afar ?? this.yaw, forward, right, dt, this.setup.table, [BENCH, FRIDGE, ...CROWD_BLOCKS]);
      if (afar !== null && (forward || right)) {
        const to = afar + Math.atan2(-right, forward);
        this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * Math.min(1, dt * 9);
      }
    } else if ((forward || right) && !this.stroke.kind && !this.playback) {
      Object.assign(this, fitTip(this.side + right * dt * 0.5, this.top + forward * dt * 0.5));
      this.updateLift();
    }
  }

  /** 구경꾼이 눈으로 따라갈 공: 구르는 중이면 큐볼, 아니면 다음에 칠 공 */
  private watched(): Point { return this.playback ? this.playback.ball(this.cue) : this.balls[this.cue]; }

  private pose(): Pose {
    const { height } = this;
    const stand = standingPose(this.at, this.yaw, this.pitch, height);
    stand.z += this.air?.up ?? 0;
    if (this.crouch === 0) return stand;
    return blendPose(stand, stancePose(this.stancePoint, this.aim, height, this.posture, this.lift, this.look, this.sight), this.crouch);
  }

  /** 이 자리에서 나는 소리가 들리는 쪽(왼쪽 -1에서 오른쪽 1)과 거리 */
  private heard(at: Point, ear: Pose): { pan: number; distance: number } {
    const dx = at.x - ear.x, dy = at.y - ear.y, distance = Math.hypot(dx, dy);
    return { pan: (dx * Math.sin(ear.yaw) - dy * Math.cos(ear.yaw)) / Math.max(1, distance) * 0.8, distance };
  }

  /** 공이 구르는 소리. 여러 개가 구르면 빠르고 가까운 공의 자리에서 들린다. 메뉴를 열거나 공이 멈추면 끈다. */
  private rumble(ear: Pose): void {
    const p = this.playback;
    let all = 0, loudest = 0, from = { pan: 0, distance: 0 };
    if (p && this.playing) for (let i = 0; i < this.balls.length; i++) {
      const v = p.speed(i), at = this.heard(p.ball(i), ear), loud = v / (1 + at.distance * 0.5);
      all += v * v;
      if (loud > loudest) { loudest = loud; from = at; }
    }
    this.sound.roll(Math.sqrt(all), from.pan, from.distance);
  }

  private play(dt: number, ear: Pose): void {
    const p = this.playback!;
    for (const e of p.advance(dt)) {
      if (e.type === 'miscue' || dt > 0.5) continue;
      const { pan, distance } = this.heard(p.ball(e.type === 'ball' ? e.a : e.ball), ear);
      this.sound.event(e, pan, distance);
    }
    for (let i = 0; i < this.balls.length; i++) this.scene.setBall(i, p.ball(i), dt);
    if (this.suspense !== null && p.time >= this.suspense) { this.suspense = null; this.held = true; this.scene.crowd.react('hush', 12); }
    if (this.feat && p.time >= this.feat.t) this.celebrate(this.feat);
    if (p.done) { this.playback = null; this.settle(); this.placeBalls(); }
  }

  /** 쿠션을 세 번 이상 돌아 두 번째 공을 맞힌 순간 글자를 띄우고 소리를 낸다. */
  private celebrate(feat: Feat): void {
    this.feat = null;
    this.fete = { feat, until: performance.now() + FEAT_TIME * 1000 };
    this.scene.crowd.react('wow', 3.2);
    this.sound.fanfare(feat.cushions);
    this.sound.applause();
  }

  /** 예상 경로를 보여 줄 때인지. 온라인에서는 설정이 켜져 있어도 보여 주지 않는다. */
  private get foreseeing(): boolean { return !this.online && this.settings.guide && this.mode === 'stance' && !this.playback && this.follow <= 0; }

  /** 지금 겨냥대로 치면 내 공이 갈 길. 큐를 당기는 동안에는 당기기 전의 길을 그대로 둔다. */
  private foresee(): Forecast | null {
    if (!this.foreseeing) { this.forecaster.clear(); return null; }
    if (!this.stroke.kind) this.forecaster.ask({ kind: this.kind, balls: this.balls, cue: this.cue, shot: this.shotAt(this.pace) });
    return this.forecaster.result;
  }

  // ---- 화면 표시용 상태 ----

  private snapshot(): View {
    const round = (v: number, k: number) => Math.round(v * k) / k;
    const o = this.online, timed = o && o.clockEnd !== null && !this.playback && !o.waiting && this.match?.winner === null;
    const left = timed ? (o.paused ? o.left : o.clockEnd! - performance.now()) : 0;
    return {
      you: this.me, online: o !== null, clock: timed ? Math.max(0, Math.ceil(left / 1000)) : null, paused: o?.paused ?? false, waiting: o?.waiting ?? false,
      playing: this.playing, mode: this.mode, moving: this.playback !== null, near: this.near, ready: this.ready, going: this.route !== null, thirsty: this.thirsty,
      side: round(this.side, 100), top: round(this.top, 100), lift: Math.round(this.lift * 180 / Math.PI),
      stroke: this.stroke.kind, strokeSpeed: round(this.stroke.speed, 10), lastSpeed: this.lastSpeed, miscue: this.miscue,
      pace: this.foreseeing ? round(this.pace, 10) : null, act: this.act?.kind ?? null,
      left: this.left, nextBody: this.nextBody, tip: tipColor(faded(this.bodies[this.me])), drunk: Math.ceil(this.bodies[this.me].drunk), thirst: this.bodies[this.me].wait,
      fridge: this.mode === 'walk' && atFridge(this.at),
      match: this.match, finishing: this.match !== null && this.match.winner === null && needsFinish(this.match), call: this.call,
      notice: this.notice(), canTaunt: this.mockable, canJump: this.canJump,
      opening: this.canRetarget, watching: this.watching,
      above: this.above, canUndo: this.alone && this.before !== null,
      typing: this.typing, board: this.reading, feat: this.fete && performance.now() < this.fete.until ? this.fete.feat : null,
      software: this.scene.software, stats: this.stats, settings: this.settings,
    };
  }

  private notice(): string | null {
    if (this.scene.crowd.blowing) return '난입! 구경꾼이 공을 불었습니다';
    // 세러머니는 끝까지 이어지므로 잠깐 뜨는 소식을 먼저 알린다
    if (this.news && performance.now() < this.news.until) return this.news.text;
    if (this.rivalDance) return this.online ? `${this.online.names[this.rivalDance.by]} 님이 도발합니다` : 'AI가 도발합니다';
    return null;
  }

  private publish(): void {
    const next = this.snapshot(), old = this.view;
    if ((Object.keys(next) as (keyof View)[]).every(k => next[k] === old[k])) return;
    this.view = next;
    for (const f of this.listeners) f();
  }
}

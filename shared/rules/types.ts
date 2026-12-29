export interface Judgement {
  /** 두 목적구를 규칙대로 맞혔는지 */
  scored: boolean;
  /** opponent: 상대 큐볼을 맞힘(4구). nothing: 아무 공도 맞히지 못함 */
  foul: 'opponent' | 'nothing' | null;
  /** 두 번째 목적구에 닿기 전까지의 쿠션 수. 닿지 못했으면 전체 쿠션 수 */
  cushions: number;
  /** 큐볼이 맞힌 목적구 수 */
  hits: number;
  miscue: boolean;
}

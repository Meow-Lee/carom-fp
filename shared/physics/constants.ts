// 단위는 m, kg, s. 조정할 물리 계수는 모두 이 파일에 둔다.

export interface Table {
  /** 쿠션 날에서 날까지의 길이(x축)와 폭(y축). 원점은 테이블 중앙이다. */
  length: number;
  width: number;
  /** 공 반지름과 무게 */
  radius: number;
  mass: number;
  /** 바닥 천에서 쿠션 날까지의 높이 */
  cushionHeight: number;
}

/** 대대: 3쿠션 */
export const THREE_CUSHION_TABLE: Table = { length: 2.844, width: 1.422, radius: 0.03075, mass: 0.21, cushionHeight: 0.037 };
/** 중대: 4구 */
export const FOUR_BALL_TABLE: Table = { length: 2.54, width: 1.27, radius: 0.03275, mass: 0.23, cushionHeight: 0.0385 };

export const GRAVITY = 9.81;

/** 천: 미끄럼 마찰, 구름 저항, 제자리 회전 감속(rad/s²) */
export const CLOTH = { slide: 0.2, roll: 0.006, spinDecel: 9 };

/** 공끼리: 반발, 마찰(느릴수록 크다: base + extra / (1 + falloff * 접촉면 속도)) */
export const BALL = { restitution: 0.95, frictionBase: 0.01, frictionExtra: 0.1, frictionFalloff: 1.5 };

/** 쿠션: 반발(빠를수록 줄어든다: max - perSpeed * 수직 속도, min 이상), 마찰 */
export const CUSHION = { restitutionMax: 0.95, restitutionPerSpeed: 0.02, restitutionMin: 0.7, friction: 0.2 };

/** 큐: 무게, 팁 반발, 미스큐가 나는 당점 한계(반지름 비율), 최대 속도 */
export const CUE = { mass: 0.5, restitution: 0.75, maxOffset: 0.5, maxSpeed: 7 };

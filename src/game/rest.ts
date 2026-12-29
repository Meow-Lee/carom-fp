import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0), LONG = 1.25;

/** 레스트: 끝에 큐를 얹는 받침이 달린 긴 막대 */
export class Rest {
  readonly group = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly shaft: THREE.Mesh;

  constructor() {
    const wood = new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: 0.4 }), brass = new THREE.MeshStandardMaterial({ color: '#c9a227', roughness: 0.3, metalness: 0.4 });
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, LONG, 14).translate(0, -LONG / 2, 0), wood);
    // 가운데가 파인 받침. 원점은 천에 닿는 자리이고 큐는 z 방향으로 지나간다
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.01), brass);
      wing.position.set(s * 0.022, 0.026, 0);
      wing.rotation.z = s * 0.7;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.01), brass);
      leg.position.set(s * 0.036, 0.015, 0);
      this.head.add(wing, leg);
    }
    this.group.add(this.head, this.shaft);
    this.group.traverse(o => { o.castShadow = true; });
    this.group.visible = false;
  }

  show(k: number): void { this.group.visible = k > 0.5; }

  /** 받침을 spot에 놓고 막대를 손 쪽으로 뻗는다. */
  place(spot: THREE.Vector3, hand: THREE.Vector3): void {
    this.head.position.copy(spot);
    this.head.rotation.y = Math.atan2(hand.x - spot.x, hand.z - spot.z);
    this.shaft.position.copy(spot).add(new THREE.Vector3(0, 0.02, 0));
    this.shaft.quaternion.setFromUnitVectors(UP, this.shaft.position.clone().sub(hand).normalize());
  }
}

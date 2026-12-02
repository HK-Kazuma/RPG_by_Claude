/**
 * 入力の抽象化（docs/spec.md 2章）。キーボード＋マウスとゲームパッドを同じボタンにまとめる。
 * ボタンの「押した瞬間」は固定ステップごとに取り出す（takePressed）。
 */

export type Button =
  | 'attack'
  | 'strike'
  | 'bolt'
  | 'heal'
  | 'dodge'
  | 'jump'
  | 'lockOn'
  | 'switchLeft'
  | 'switchRight'
  | 'retry'
  /** フィールドで調べる（石碑・苔の葉） */
  | 'interact'
  /** フィールドで栞にヒントを聞く */
  | 'hint'
  /** 白露の雫を使う */
  | 'item';

const KEY_MAP: Readonly<Record<string, Button>> = {
  KeyJ: 'attack',
  Digit1: 'strike',
  KeyU: 'strike',
  Digit2: 'bolt',
  KeyI: 'bolt',
  Digit3: 'heal',
  KeyO: 'heal',
  Space: 'dodge',
  KeyK: 'dodge',
  ShiftLeft: 'jump',
  ShiftRight: 'jump',
  KeyL: 'jump',
  Tab: 'lockOn',
  KeyQ: 'switchLeft',
  KeyE: 'switchRight',
  Enter: 'retry',
  KeyF: 'interact',
  KeyH: 'hint',
  Digit4: 'item',
  KeyP: 'item',
};

/** 標準マッピングのゲームパッドのボタン番号 */
const PAD_MAP: readonly (readonly [number, Button])[] = [
  [0, 'jump'], // A
  [1, 'dodge'], // B
  [2, 'attack'], // X
  [3, 'strike'], // Y
  [4, 'heal'], // LB
  [5, 'bolt'], // RB
  [11, 'lockOn'], // R3
  [9, 'retry'], // Start
  [12, 'interact'], // 十字↑
  [13, 'hint'], // 十字↓
  [14, 'item'], // 十字←
];

const STICK_DEADZONE = 0.2;
/** 右スティックでロックオン対象を切り替えるしきい値 */
const STICK_SWITCH_THRESHOLD = 0.7;

export interface StickVector {
  /** 右が + */
  x: number;
  /** 前（奥）が + */
  y: number;
}

export class Input {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<Button>();
  private mouseDx = 0;
  private mouseDy = 0;
  private padPrev: boolean[] = [];
  private padStickSwitchArmed = true;
  private padLook: StickVector = { x: 0, y: 0 };
  private padMove: StickVector = { x: 0, y: 0 };
  private readonly target: HTMLElement;
  /** 一度でもキー・クリック・パッド入力があったか（開始画面を閉じる） */
  interacted = false;
  private readonly abort = new AbortController();

  constructor(target: HTMLElement) {
    this.target = target;
    const opts = { signal: this.abort.signal };
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      this.interacted = true;
      if (!e.repeat) {
        const b = KEY_MAP[e.code];
        if (b) this.pressed.add(b);
      }
      this.held.add(e.code);
    }, opts);
    window.addEventListener('keyup', (e) => this.held.delete(e.code), opts);
    window.addEventListener('blur', () => this.held.clear(), opts);
    target.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    target.addEventListener('mousedown', (e) => {
      this.interacted = true;
      if (!this.pointerLocked) {
        void target.requestPointerLock();
        return;
      }
      if (e.button === 0) this.pressed.add('attack');
      if (e.button === 2) this.pressed.add('lockOn');
    }, opts);
    window.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.mouseDx += e.movementX;
      this.mouseDy += e.movementY;
    }, opts);
    target.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.pressed.add(e.deltaY < 0 ? 'switchLeft' : 'switchRight');
    }, { signal: this.abort.signal, passive: false });
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.target;
  }

  /** ゲームパッドの状態を読む。毎フレーム（描画前）に1回呼ぶ */
  pollGamepad(): void {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard') ?? null;
    if (!pad) {
      this.padMove = { x: 0, y: 0 };
      this.padLook = { x: 0, y: 0 };
      return;
    }
    const now = pad.buttons.map((b) => b.pressed);
    for (const [index, button] of PAD_MAP) {
      if (now[index] && !this.padPrev[index]) this.pressed.add(button);
    }
    if (now.some(Boolean)) this.interacted = true;
    this.padPrev = now;
    const dz = (v: number): number => (Math.abs(v) < STICK_DEADZONE ? 0 : v);
    this.padMove = { x: dz(pad.axes[0] ?? 0), y: -dz(pad.axes[1] ?? 0) };
    this.padLook = { x: dz(pad.axes[2] ?? 0), y: dz(pad.axes[3] ?? 0) };
    // 右スティックを倒した瞬間 = ロックオン中の対象切り替え（spec 2章）
    const lx = this.padLook.x;
    if (Math.abs(lx) > STICK_SWITCH_THRESHOLD && this.padStickSwitchArmed) {
      this.pressed.add(lx < 0 ? 'switchLeft' : 'switchRight');
      this.padStickSwitchArmed = false;
    } else if (Math.abs(lx) < STICK_DEADZONE) {
      this.padStickSwitchArmed = true;
    }
  }

  /** 移動入力（長さ 0〜1） */
  getMove(): StickVector {
    let x = 0;
    let y = 0;
    if (this.held.has('KeyW')) y += 1;
    if (this.held.has('KeyS')) y -= 1;
    if (this.held.has('KeyD')) x += 1;
    if (this.held.has('KeyA')) x -= 1;
    x += this.padMove.x;
    y += this.padMove.y;
    const len = Math.hypot(x, y);
    return len > 1 ? { x: x / len, y: y / len } : { x, y };
  }

  /** 右スティックのカメラ入力（-1〜1） */
  getStickLook(): StickVector {
    return this.padLook;
  }

  /** 前回から溜まったマウス移動量（ピクセル） */
  takeMouseDelta(): StickVector {
    const d = { x: this.mouseDx, y: this.mouseDy };
    this.mouseDx = 0;
    this.mouseDy = 0;
    return d;
  }

  /** 前回から押されたボタンを取り出す */
  takePressed(): Set<Button> {
    const out = new Set(this.pressed);
    this.pressed.clear();
    return out;
  }

  dispose(): void {
    this.abort.abort();
  }
}

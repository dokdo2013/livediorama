/**
 * Small collection of things to find in the model. Progress lives in
 * localStorage only (no account, nothing leaves the browser).
 */
export interface AchievementDef {
  id: string;
  title: [en: string, ko: string];
  detail: [en: string, ko: string];
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: "turn", title: ["Model maker", "모형 제작자"], detail: ["Turned the diorama around", "디오라마를 돌려 봤다"] },
  { id: "levels", title: ["Going underground", "지하 탐험"], detail: ["Opened the station levels", "역의 층 보기를 열었다"] },
  { id: "deepest", title: ["Deepest platform", "가장 깊은 승강장"], detail: ["Reached the lowest level", "가장 아래층까지 내려갔다"] },
  { id: "spotter", title: ["Vehicle spotter", "차량 관찰자"], detail: ["Identified a vehicle on the road", "도로 위 차량을 확인했다"] },
  { id: "surveyor", title: ["Surveyor", "측량사"], detail: ["Inspected a building", "건물 정보를 확인했다"] },
  { id: "night", title: ["Night shift", "야간 근무"], detail: ["Watched the model at night", "밤의 모형을 봤다"] },
  { id: "grand-tour", title: ["Grand tour", "그랜드 투어"], detail: ["Visited every live scene", "모든 라이브 씬을 방문했다"] },
];

const STORE_KEY = "ld.achievements.v1";
const VISIT_KEY = "ld.visited.v1";

function readSet(key: string): Set<string> {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    const arr: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

function writeSet(key: string, set: ReadonlySet<string>): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify([...set]));
  } catch {
    // storage unavailable: progress simply does not persist
  }
}

export class Achievements {
  private readonly unlocked = readSet(STORE_KEY);
  private readonly visited = readSet(VISIT_KEY);
  private queue: AchievementDef[] = [];
  private showing: { def: AchievementDef; untilMs: number; fromMs: number } | null = null;

  get count(): number {
    return this.unlocked.size;
  }

  has(id: string): boolean {
    return this.unlocked.has(id);
  }

  /** Unlocks once; returns true the first time. */
  unlock(id: string): boolean {
    if (this.unlocked.has(id)) return false;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return false;
    this.unlocked.add(id);
    writeSet(STORE_KEY, this.unlocked);
    this.queue.push(def);
    return true;
  }

  visit(sceneId: string, allSceneIds: readonly string[]): void {
    if (!this.visited.has(sceneId)) {
      this.visited.add(sceneId);
      writeSet(VISIT_KEY, this.visited);
    }
    if (allSceneIds.length > 1 && allSceneIds.every((id) => this.visited.has(id))) this.unlock("grand-tour");
  }

  /** The toast to show now, with its fade (0..1), or null. */
  current(nowMs: number): { def: AchievementDef; alpha: number } | null {
    if (this.showing && nowMs > this.showing.untilMs) this.showing = null;
    if (!this.showing && this.queue.length > 0) {
      const def = this.queue.shift() as AchievementDef;
      this.showing = { def, fromMs: nowMs, untilMs: nowMs + 4200 };
    }
    if (!this.showing) return null;
    const fadeIn = Math.min(1, (nowMs - this.showing.fromMs) / 250);
    const fadeOut = Math.min(1, (this.showing.untilMs - nowMs) / 400);
    return { def: this.showing.def, alpha: Math.max(0, Math.min(fadeIn, fadeOut)) };
  }
}

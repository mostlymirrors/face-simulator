import { clampParam } from './clamp';
import { defaultValues, type GroupId, type ParamDef, type ParamValues } from './schema';

export type ChangeListener = (changed: ReadonlySet<string>) => void;

/** Holds the current value of every parameter; everything written to it is clamped. */
export class ParamStore {
  /** Live values. Bound directly by the UI; write through set()/setMany() elsewhere. */
  readonly values: ParamValues;
  private byId = new Map<string, ParamDef>();
  private listeners = new Set<ChangeListener>();

  constructor(readonly defs: readonly ParamDef[]) {
    this.values = defaultValues(defs);
    for (const def of defs) this.byId.set(def.id, def);
  }

  get(id: string): number {
    return this.values[id];
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** Set one parameter. Returns false for unknown ids. */
  set(id: string, value: number): boolean {
    return this.setMany({ [id]: value }) === 1;
  }

  /** Set several at once with a single notification. Returns how many ids were recognised. */
  setMany(input: Readonly<Record<string, number>>): number {
    const changed = new Set<string>();
    let recognised = 0;
    for (const [id, value] of Object.entries(input)) {
      const def = this.byId.get(id);
      if (!def) continue;
      recognised++;
      const next = clampParam(def, value);
      if (next !== this.values[id]) {
        this.values[id] = next;
        changed.add(id);
      }
    }
    // Always notify recognised writes: UI bindings may have already mutated `values`.
    if (recognised > 0) this.emit(changed);
    return recognised;
  }

  /** Reset everything, or just one group, to defaults. */
  reset(group?: GroupId): void {
    const changed = new Set<string>();
    for (const def of this.defs) {
      if (group && def.group !== group) continue;
      if (this.values[def.id] !== def.default) {
        this.values[def.id] = def.default;
        changed.add(def.id);
      }
    }
    this.emit(changed);
  }

  /** Re-clamp after something (a UI binding) wrote to `values` directly, and notify. */
  touch(id: string): void {
    const def = this.byId.get(id);
    if (!def) return;
    this.values[id] = clampParam(def, this.values[id]);
    this.emit(new Set([id]));
  }

  snapshot(): ParamValues {
    return { ...this.values };
  }

  onChange(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(changed: ReadonlySet<string>): void {
    for (const listener of this.listeners) listener(changed);
  }
}

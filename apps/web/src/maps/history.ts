/** Undo and redo. Records are never changed in place, so keeping whole ones is cheap: unchanged parts are shared. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private last = '';
  constructor(
    public now: T,
    private max = 200,
  ) {}
  /** Steps with the same `join` key in a row, such as typing in one box, count as one. */
  set(next: T, join = ''): void {
    if (next === this.now) return;
    if (!join || join !== this.last) {
      this.past.push(this.now);
      if (this.past.length > this.max) this.past.shift();
    }
    this.last = join;
    this.future = [];
    this.now = next;
  }
  /** The next step counts as a new one, whatever its key. */
  split(): void {
    this.last = '';
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  undo(): T {
    if (this.past.length) {
      this.future.push(this.now);
      this.now = this.past.pop()!;
    }
    this.split();
    return this.now;
  }
  redo(): T {
    if (this.future.length) {
      this.past.push(this.now);
      this.now = this.future.pop()!;
    }
    this.split();
    return this.now;
  }
}

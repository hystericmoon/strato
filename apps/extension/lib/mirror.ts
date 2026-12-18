import type { NodeSnap } from './storage';

export type Kind = NodeSnap['kind'];

/** In-memory index over `SyncState.nodes` with reverse lookups by Supabase id. */
export class Mirror {
  private nodes: Record<string, NodeSnap>;
  private reverse = { item: new Map<string, string>(), collection: new Map<string, string>() };

  constructor(nodes: Record<string, NodeSnap> = {}) {
    this.nodes = { ...nodes };
    for (const [chromeId, snap] of Object.entries(this.nodes)) this.reverse[snap.kind].set(snap.id, chromeId);
  }

  get(chromeId: string): NodeSnap | undefined {
    return this.nodes[chromeId];
  }

  chromeIdOf(kind: Kind, id: string): string | undefined {
    return this.reverse[kind].get(id);
  }

  set(chromeId: string, snap: NodeSnap): void {
    const prev = this.nodes[chromeId];
    if (prev) this.reverse[prev.kind].delete(prev.id);
    // A remote row maps to exactly one Chrome node.
    const other = this.reverse[snap.kind].get(snap.id);
    if (other && other !== chromeId) delete this.nodes[other];
    this.nodes[chromeId] = snap;
    this.reverse[snap.kind].set(snap.id, chromeId);
  }

  delete(chromeId: string): void {
    const prev = this.nodes[chromeId];
    if (!prev) return;
    this.reverse[prev.kind].delete(prev.id);
    delete this.nodes[chromeId];
  }

  entries(): [string, NodeSnap][] {
    return Object.entries(this.nodes);
  }

  toRecord(): Record<string, NodeSnap> {
    return { ...this.nodes };
  }
}

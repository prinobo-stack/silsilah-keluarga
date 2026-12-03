import type { State } from "../src/domain.ts";
import { proposalChanges } from "./changes.ts";
import { applySelectedChanges } from "./reviewed-proposal.ts";

type Snapshot = { state: State; files: Record<string, string> };

function extendBranch(ids: Set<string>, state: State, eligible: Set<string>) {
  const children = new Map<string, string[]>();
  for (const { parentId, childId } of state.parents) {
    const list = children.get(parentId) ?? [];
    list.push(childId);
    children.set(parentId, list);
  }
  for (const id of ids) {
    for (const child of children.get(id) ?? []) {
      if (eligible.has(child)) ids.add(child);
    }
  }
}

// Existing people acquire scope only through the official tree. A submitted
// parent link may extend the branch only to a genuinely new person.
export function partitionBranch(before: Snapshot, draft: Snapshot, anchor: string | null) {
  const original = before.state.persons;
  if (!anchor || !original.some(p => p.id === anchor && !p.deletedAt))
    return { official: null, review: true };
  const scope = new Set([anchor]);
  extendBranch(scope, before.state, new Set(original.filter(p => !p.deletedAt).map(p => p.id)));
  const known = new Set(original.map(p => p.id));
  extendBranch(scope, draft.state, new Set(draft.state.persons.filter(p => !known.has(p.id) && !p.deletedAt).map(p => p.id)));

  const localPhotos = new Set<string>(), sharedPhotos = new Set<string>();
  for (const state of [before.state, draft.state]) {
    for (const p of state.persons) if (p.photoId)
      (scope.has(p.id) ? localPhotos : sharedPhotos).add(p.photoId);
    if (state.familyProfile?.coverPhotoId) sharedPhotos.add(state.familyProfile.coverPhotoId);
    for (const m of state.memories) for (const id of m.mediaIds)
      (m.personIds.length && m.personIds.every(p => scope.has(p)) ? localPhotos : sharedPhotos).add(id);
  }
  const changes = proposalChanges(before, draft);
  const selected: number[] = [];
  changes.forEach((change, i) => {
    const rows = [change.before, change.after].filter(Boolean) as any[];
    const allowed = rows.every(row => {
      switch (change.section) {
        case "Anggota": return scope.has(row.id) && !!change.after && !row.deletedAt;
        case "Orang tua-anak": return scope.has(row.parentId) && scope.has(row.childId);
        case "Kakak-adik": return scope.has(row.olderId) && scope.has(row.youngerId);
        case "Pasangan": return row.members.every((id: string) => scope.has(id));
        case "Cerita": return row.personIds.length > 0 && row.personIds.every((id: string) => scope.has(id));
        case "Foto": return localPhotos.has(row.id) && !sharedPhotos.has(row.id);
        default: return false;
      }
    });
    if (allowed) selected.push(i);
  });
  if (!selected.length) return { official: null, review: changes.length > 0 };
  try {
    // Build official data from the authoritative snapshot and allowed rows only.
    const official = applySelectedChanges(before, draft, changes, selected);
    return { official, review: selected.length !== changes.length };
  } catch {
    // Keep interdependent changes together if a partial snapshot is invalid.
    return { official: null, review: true };
  }
}

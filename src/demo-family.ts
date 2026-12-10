export const people = [
  { name: "Kakek Hasan", initials: "KH", parent: null },
  { name: "Pak Bima", initials: "PB", parent: 0 },
  { name: "Bu Rani", initials: "BR", parent: 0 },
  { name: "Adit", initials: "A", parent: 1 },
  { name: "Rina", initials: "R", parent: 2 },
] as const;

function ancestors(index: number): number[] {
  const parent = people[index].parent;
  return parent === null ? [index] : [index, ...ancestors(parent)];
}

export function demoRelationship(first: number, second: number) {
  const left = ancestors(first), right = ancestors(second);
  const shared = left.find((index) => right.includes(index))!;
  const a = left.indexOf(shared), b = right.indexOf(shared);
  const label = Math.min(a, b) === 0
    ? Math.max(a, b) === 1 ? "orang tua dan anak" : "kakek dan cucu"
    : a === 1 && b === 1 ? "saudara kandung"
    : a === 2 && b === 2 ? "sepupu" : "paman atau bibi dan keponakan";
  return {
    title: people[first].name + " dan " + people[second].name + ": " + label,
    path: [...left.slice(0, a + 1), ...right.slice(0, b).reverse()],
  };
}

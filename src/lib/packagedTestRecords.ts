import type { Bottle } from "../types";
import backup from "../data/packagedTestBackup.json";

// Require both a reserved fixture ID and its original product identity. Renamed
// or rebranded entries may have been repurposed as real records; leave them alone.
const identities = new Map(backup.bottles.map(b => [b.id, { name: b.name, brand: b.brand }]));
export function isPackagedTestRecord(bottle: Bottle): boolean {
  const fixture = identities.get(bottle.id);
  return !!fixture && bottle.name === fixture.name && bottle.brand === fixture.brand;
}
export function getPackagedTestRecords(bottles: Bottle[]): Bottle[] {
  return bottles.filter(isPackagedTestRecord);
}

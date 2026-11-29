import { describe, expect, it } from 'vitest';
import type { Shot, StagedShot } from '@daybreak/contracts';
import { addFiles, changes, fromStore, move, toOrder } from './draft';

const shot = (id: string): Shot => ({
  id,
  fileName: `${id}.png`,
  checksum: null,
  url: null,
  state: 'COMPLETE',
});
const staged = (n: string): StagedShot => ({
  stagedId: n.repeat(64),
  fileName: `${n}.png`,
  width: 1290,
  height: 2796,
  size: 100,
  previewUrl: `daybreak-img://staged/${n.repeat(64)}`,
});

describe('screenshot draft', () => {
  it('moves, adds and describes the change', () => {
    const current = [shot('a'), shot('b')];
    let list = fromStore(current);
    expect(changes(current, list).any).toBe(false);
    list = addFiles(list, [staged('f'), staged('f')]).list;
    expect(changes(current, list).summary).toBe('1 new');
    list = move(list, 2, 0);
    expect(toOrder(list)).toEqual([{ stagedId: 'f'.repeat(64) }, { id: 'a' }, { id: 'b' }]);
    list = list.filter((d) => d.key !== 'b');
    expect(changes(current, list).summary).toBe('1 new · 1 to remove · new order');
  });

  it('stops at 10 and says how many were left out', () => {
    const current = Array.from({ length: 9 }, (_, i) => shot(`s${i}`));
    const r = addFiles(fromStore(current), [staged('a'), staged('b'), staged('c')]);
    expect(r.list).toHaveLength(10);
    expect(r.dropped).toBe(2);
  });
});

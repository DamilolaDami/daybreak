import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { applyFixToWorktree } from './fix-check';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
function tree() {
  const root = mkdtempSync(join(tmpdir(), 'daybreak-fixcheck-'));
  dirs.push(root);
  mkdirSync(join(root, 'lib'));
  writeFileSync(join(root, 'lib/cart.dart'), 'final first = items[0];\n');
  writeFileSync(join(root, 'lib/old.dart'), 'old\n');
  return root;
}

it('applies edits, new files and deletions inside the copy', async () => {
  const root = tree();
  const changed = await applyFixToWorktree(root, {
    edits: [{ path: 'lib/cart.dart', find: 'items[0]', replace: 'items.firstOrNull' }],
    newFiles: [{ path: 'test/cart_test.dart', content: 'void main() {}\n' }],
    deleteFiles: ['lib/old.dart'],
  });
  expect(changed).toEqual(['lib/cart.dart', 'test/cart_test.dart', 'lib/old.dart']);
  expect(readFileSync(join(root, 'lib/cart.dart'), 'utf8')).toBe(
    'final first = items.firstOrNull;\n',
  );
  expect(existsSync(join(root, 'test/cart_test.dart'))).toBe(true);
  expect(existsSync(join(root, 'lib/old.dart'))).toBe(false);
});

it('refuses paths outside the copy, links, and edits that don’t match', async () => {
  const root = tree();
  await expect(
    applyFixToWorktree(root, { edits: [{ path: '../x', find: 'a', replace: 'b' }] }),
  ).rejects.toThrow();
  symlinkSync('/etc/hosts', join(root, 'lib/link.dart'));
  await expect(
    applyFixToWorktree(root, { edits: [{ path: 'lib/link.dart', find: 'a', replace: 'b' }] }),
  ).rejects.toThrow(/isn’t a file/);
  await expect(
    applyFixToWorktree(root, { edits: [{ path: 'lib/cart.dart', find: 'nope', replace: 'b' }] }),
  ).rejects.toThrow(/isn’t in the file/);
  await expect(
    applyFixToWorktree(root, { newFiles: [{ path: 'lib/cart.dart', content: 'x' }] }),
  ).rejects.toThrow(/already exists/);
});

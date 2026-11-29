import { useMemo } from 'react';
import type { App } from '@daybreak/contracts';
import { cn } from '@daybreak/ui';
import { useApps, useListing } from '../../lib/ipc';
import { cachedImage } from '../../lib/images';

export function useAppLookup() {
  const apps = useApps().data;
  return useMemo(() => {
    const m = new Map((apps ?? []).map((a) => [a.id, a]));
    return (id: string): App | null => m.get(id) ?? null;
  }, [apps]);
}

/** The app's real store icon (cached), or a lettered tile. iOS corner ≈ 22.4%. */
export function PlanAppIcon({ app, size }: { app: App | null; size: number }) {
  const linked = Boolean(app?.ascCredentialId && app.ascAppId);
  const url = useListing(linked && app ? app.id : null).data?.iconUrl ?? null;
  const style = { width: size, height: size, borderRadius: size * 0.224 };
  if (url) {
    return (
      <img
        src={cachedImage(url)}
        alt=""
        aria-hidden="true"
        style={style}
        className="shrink-0 border border-black/[0.06] object-cover shadow-sm"
      />
    );
  }
  const name = app?.name ?? '?';
  const hues = [24, 200, 150, 280, 340, 50, 110];
  const hue = hues[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % hues.length];
  return (
    <span
      aria-hidden="true"
      style={{ ...style, background: `oklch(0.62 0.14 ${hue})`, fontSize: size * 0.45 }}
      className={cn('inline-flex shrink-0 items-center justify-center font-bold text-white')}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

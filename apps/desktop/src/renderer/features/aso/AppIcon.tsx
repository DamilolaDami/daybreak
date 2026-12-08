import { useState } from 'react';
import { cn } from '@daybreak/ui';
import { cachedImage } from '../../lib/images';

/**
 * Another app's App Store icon, small, as an iOS-style squircle. It is
 * decorative (the name always sits next to it), so alt is empty. Ranks
 * saved before icons were kept, or an image that fails to load, fall back
 * to a neutral tile with the first letter.
 */
export function AppIcon({
  url,
  name,
  size,
  className,
}: {
  url: string | null;
  name: string;
  size: 20 | 36;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const box = cn(
    'shrink-0 border border-fg/[0.08]',
    size === 20 ? 'size-5 rounded-[5px]' : 'size-9 rounded-[9px]',
    className,
  );
  if (!url || broken)
    return (
      <span
        aria-hidden="true"
        className={cn(
          box,
          'flex items-center justify-center bg-fg/[0.07] font-semibold text-fg-muted',
          size === 20 ? 'text-[10px]' : 'text-[15px]',
        )}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    );
  return (
    <img
      src={cachedImage(url)}
      alt=""
      loading="lazy"
      draggable={false}
      onError={() => setBroken(true)}
      className={cn(box, 'object-cover')}
    />
  );
}

import type { OfferingType } from '@chimi/shared';
import { Armchair, Sparkles } from 'lucide-react';
import { cx } from './cx';

interface OfferingImageProps {
  photo: { url: string; altText: string } | null | undefined;
  name: string;
  type: OfferingType;
  className?: string;
  /** Image principale d'une page (chargée en priorité). */
  priority?: boolean;
}

/**
 * Photo d'une prestation, ou visuel neutre quand l'entreprise n'en a pas encore ajouté
 * (aucune photo d'illustration n'est inventée).
 */
export function OfferingImage({
  photo,
  name,
  type,
  className,
  priority = false,
}: OfferingImageProps) {
  if (photo) {
    return (
      <img
        src={photo.url}
        alt={photo.altText}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        className={cx('h-full w-full object-cover', className)}
      />
    );
  }
  const Icon = type === 'SERVICE' ? Sparkles : Armchair;
  return (
    <div
      role="img"
      aria-label={`${name} — photo à venir`}
      className={cx(
        'flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-50 via-champagne-200/40 to-brand-100',
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-12 text-brand-600/70" strokeWidth={1.25} />
    </div>
  );
}

import { BOOKING_STATUSES, BOOKING_STATUS_INFO } from '@chimi/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it.each(BOOKING_STATUSES)('affiche un libellé lisible pour le statut %s', (status) => {
    render(<StatusBadge status={status} />);
    const badge = screen.getByText(BOOKING_STATUS_INFO[status].label);
    expect(badge).toBeVisible();
    // La signification est expliquée au survol, pas seulement portée par la couleur.
    expect(badge).toHaveAttribute('title', BOOKING_STATUS_INFO[status].description);
  });

  it('n’expose pas l’icône décorative aux lecteurs d’écran', () => {
    const { container } = render(<StatusBadge status="CONFIRMED" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

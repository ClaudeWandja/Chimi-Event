import { retentionCutoff } from './privacy.service.js';

describe('retentionCutoff', () => {
  it('recule du nombre de mois indiqué', () => {
    expect(retentionCutoff('2026-10-19', 36)).toBe('2023-10-19');
    expect(retentionCutoff('2026-10-19', 6)).toBe('2026-04-19');
  });

  it('gère les fins de mois', () => {
    expect(retentionCutoff('2026-03-31', 1)).toBe('2026-02-28');
    expect(retentionCutoff('2024-03-31', 1)).toBe('2024-02-29');
  });
});

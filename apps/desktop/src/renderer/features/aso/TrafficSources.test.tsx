// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AsoFunnel } from '@daybreak/contracts';
import { takeaway, TrafficSources } from './TrafficSources';

const src = (source: string, impressions: number, pageViews: number, gets: number) => ({
  source,
  impressions,
  pageViews,
  gets,
});

describe('traffic sources', () => {
  it('names the biggest source and the one that converts best', () => {
    expect(
      takeaway('Fernly', [
        src('App Store search', 600, 200, 60),
        src('Web referrer', 400, 100, 50),
      ]),
    ).toBe(
      'Most people find Fernly by searching (60%). Visitors who came through links on websites download most often: 50%.',
    );
  });

  it('says so when the biggest source also converts best, and ignores tiny ones', () => {
    expect(
      takeaway('Fernly', [src('App Store search', 900, 300, 150), src('App referrer', 100, 4, 4)]),
    ).toBe(
      'Most people find Fernly by searching (90%). Those visitors also download most often: 50%.',
    );
    expect(takeaway('Fernly', [])).toBeNull();
  });

  it('shows each source as a table row with its share and download rate', () => {
    const f = {
      sources: [src('App Store browse', 250, 50, 10), src('App Store search', 750, 300, 90)],
      days: Array.from({ length: 30 }, () => ({})),
      daysAvailable: 28,
    } as unknown as AsoFunnel;
    render(<TrafficSources name="Fernly" f={f} />);
    const table = screen.getByRole('table', { name: /traffic by source/i });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual([
      expect.stringContaining('Searching'),
      expect.stringContaining('Browsing the store'),
    ]);
    const [first] = rows;
    if (!first) throw new Error('no rows');
    expect(
      within(first)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual([expect.stringContaining('75%'), '30%']);
  });
});

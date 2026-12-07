import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { RoleCards } from './RoleCards';

describe('RoleCards', () => {
  it('keeps the Mafia card classified (visually and for screen readers) until revealed', async () => {
    render(<RoleCards />);
    expect(screen.queryByRole('heading', { name: 'Mafia' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Classified' })).toBeInTheDocument();

    const reveal = screen.getByRole('button', { name: 'Reveal the hidden role' });
    expect(reveal).toHaveAttribute('aria-pressed', 'false');
    await userEvent.setup().click(reveal);

    expect(screen.getByRole('heading', { name: 'Mafia' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Classified' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide the Mafia card' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('describes a distinct action for each of the three team roles', () => {
    render(<RoleCards />);
    for (const [name, ability] of [['Detective', /investigate one active player/i], ['Hacker', /reverse one active sabotage/i], ['Civilian', /add 15 seconds/i]] as const) {
      const card = screen.getByRole('heading', { name }).closest('li')!;
      expect(within(card).getByText(ability)).toBeInTheDocument();
    }
  });

  it('flips a team card with its button and back again', async () => {
    render(<RoleCards />);
    const user = userEvent.setup();
    const flip = screen.getByRole('button', { name: 'Flip the Hacker card' });

    await user.click(flip);
    expect(flip).toHaveAttribute('aria-pressed', 'true');
    expect(flip.closest('li')).toHaveAttribute('data-flipped', 'true');

    await user.click(flip);
    expect(flip).toHaveAttribute('aria-pressed', 'false');
    expect(flip.closest('li')).not.toHaveAttribute('data-flipped');
  });
});

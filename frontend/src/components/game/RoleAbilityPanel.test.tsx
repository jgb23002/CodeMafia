import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import type { AbilityReceipt, GameSnapshot } from '../../api/types';
import { useAbilityNotifications } from '../../hooks/useSolveNotifications';
import { SEAT, deferred, fakeApi, makeGame, renderApp } from '../../test/renderApp';
import { ToastProvider } from '../Toasts';

const path = '/room/ABC234/play';
const detective = (roleAbility: GameSnapshot['roleAbility'], phase: GameSnapshot['phase'] = 'DISCUSSION') =>
  makeGame({ phase, round: 3, roleAbility });
const available = {
  remaining: 1, options: { INVESTIGATE: 'AVAILABLE' }, eligibleTargetIds: ['p2', 'p3'], lastUse: null,
} as const;
const intel: AbilityReceipt = {
  action: 'INVESTIGATE', round: 3, investigation: { playerId: 'p2', displayName: 'Bob', isMafia: true },
  secondsAdded: null,
};

describe('private role abilities', () => {
  it('shows a locked investigation and only the caller’s role controls', async () => {
    const user = userEvent.setup();
    renderApp(path, { ...fakeApi({
      getGame: async () => ({ ...detective({
        remaining: 1, options: { INVESTIGATE: 'LOCKED_ROUND' }, eligibleTargetIds: [], lastUse: null,
      }), round: 2 }),
    }), useRoleAbility: vi.fn() }, SEAT);
    await user.click(await screen.findByText('Private role abilities'));
    const panel = screen.getByRole('region', { name: /Investigation Terminal/ });
    expect(within(panel).getByText('Uses remaining 1/1')).toBeVisible();
    expect(within(panel).getByRole('button', { name: 'Investigate Player' })).toBeDisabled();
    expect(within(panel).getByText('Unlocks in Round 3.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Recover Hidden Clue' })).not.toBeInTheDocument();
    expect(screen.queryByText('Confidential intelligence')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('roster-player').map((node) => node.textContent).join(' ')).not.toMatch(/Detective|Mafia|Hacker/);
  });

  it('confirms the selected target, handles a lost response and keeps the same idempotency key', async () => {
    const user = userEvent.setup();
    const pending = deferred<AbilityReceipt>();
    const useRoleAbility = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(intel);
    const api = { ...fakeApi({
      getGame: async () => detective({ ...available, eligibleTargetIds: [...available.eligibleTargetIds] }),
    }), useRoleAbility };
    renderApp(path, api, SEAT);
    await user.click(await screen.findByText('Private role abilities'));
    const open = screen.getByRole('button', { name: 'Investigate Player' });
    expect(open).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Bob' }));
    await user.click(open);
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(open).toHaveFocus();
    expect(useRoleAbility).not.toHaveBeenCalled();
    await user.click(open);
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Activate ability' }));
    expect(screen.getByText('Activating ability…')).toBeVisible();
    expect(open).toBeDisabled();
    await act(async () => pending.reject(new ApiError('NETWORK_ERROR')));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Can’t reach/);
    await user.click(open);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Activate ability' }));
    expect(await screen.findByText('Bob is the Mafia.')).toBeVisible();
    expect(screen.getByText('Uses remaining 0/1')).toBeVisible();
    expect(useRoleAbility).toHaveBeenCalledTimes(2);
    expect(useRoleAbility.mock.calls[0]).toEqual(useRoleAbility.mock.calls[1]);
    expect(useRoleAbility.mock.calls[0]?.[2]).toMatchObject({ targetId: 'p2', action: 'INVESTIGATE', round: 3 });
    expect(JSON.stringify(sessionStorage)).not.toContain('Bob is the Mafia');
  });

  it('shows a persisted result on a fresh game screen', async () => {
    renderApp(path, { ...fakeApi({
      getGame: async () => detective({
        remaining: 0, options: { INVESTIGATE: 'USED' }, eligibleTargetIds: [], lastUse: intel,
      }, 'VOTING'),
    }), useRoleAbility: vi.fn() }, SEAT);
    await userEvent.setup().click(await screen.findByText('Private role abilities'));
    expect(screen.getByText('Confidential intelligence')).toBeVisible();
    expect(screen.getByText('Bob is the Mafia.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Extend Challenge Time +15s' })).not.toBeInTheDocument();
  });

  it('announces public effects once and skips events already present on reload', async () => {
    const previous = makeGame({ systemEvents: [{ round: 1, action: 'RECOVER_CLUE' }] });
    const current = makeGame({ systemEvents: [...previous.systemEvents!, { round: 2, action: 'EXTEND_TIME' }] });
    const { rerender, unmount } = renderHook(useAbilityNotifications, { wrapper: ToastProvider, initialProps: previous });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    rerender(current);
    await waitFor(() => expect(screen.getAllByTestId('toast')).toHaveLength(1));
    expect(screen.getByTestId('toast')).toHaveTextContent('Emergency support activated. Challenge time increased by 15 seconds.');
    rerender({ ...current });
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    unmount();
    renderHook(useAbilityNotifications, { wrapper: ToastProvider, initialProps: current });
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });
});

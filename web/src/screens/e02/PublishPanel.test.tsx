import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';
import { publishVersion, submitForReview } from './api';
import { availableSteps, PublishPanel, type PublishPanelProps } from './PublishPanel';
import { e02Text } from './text';

vi.mock('./api', () => ({ publishVersion: vi.fn(), submitForReview: vi.fn() }));

const text = e02Text('en');

function problem(status: number, errors: { field: string; code: string }[] = []) {
  return {
    type: '/errors/x',
    title: 'x',
    status,
    code: status === 422 ? 'validation_failed' : 'conflict',
    request_id: 'r1',
    errors,
  } as unknown as ConstructorParameters<typeof ApiError>[1];
}

function renderPanel(props: Partial<PublishPanelProps> = {}) {
  const onDone = vi.fn();
  const onReload = vi.fn();
  render(
    <PublishPanel
      workspaceId="ws-1"
      versionId="version-1"
      etag={'"4"'}
      mode="home"
      permissions={['recipe.edit']}
      moduleAccess="on"
      text={text}
      onDone={onDone}
      onReload={onReload}
      {...props}
    />,
  );
  return { onDone, onReload };
}

beforeEach(() => {
  vi.mocked(publishVersion).mockReset();
  vi.mocked(submitForReview).mockReset();
});

afterEach(() => {
  cleanup();
});

describe('PublishPanel', () => {
  it('publishes the draft in Home mode with the last saved ETag', async () => {
    vi.mocked(publishVersion).mockResolvedValue({} as never);
    const { onDone } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: text.publish }));

    expect(screen.getByRole('button', { name: text.publishing })).toBeDisabled();
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith('approved'));
    expect(publishVersion).toHaveBeenCalledWith('ws-1', 'version-1', '"4"');
    expect(submitForReview).not.toHaveBeenCalled();
  });

  it('sends the draft for review in Business mode', async () => {
    vi.mocked(submitForReview).mockResolvedValue({ review_state: 'in_review' });
    const { onDone } = renderPanel({ mode: 'business', permissions: ['recipe.edit'] });

    expect(screen.queryByRole('button', { name: text.approveAndPublish })).toBeNull();
    expect(screen.getByText(text.reviewHint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.submitReview }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith('in_review'));
    expect(submitForReview).toHaveBeenCalledWith('ws-1', 'version-1', '"4"');
    expect(publishVersion).not.toHaveBeenCalled();
  });

  it('lets an approver publish directly in Business mode', async () => {
    vi.mocked(publishVersion).mockResolvedValue({} as never);
    const { onDone } = renderPanel({
      mode: 'business',
      permissions: ['recipe.edit', 'recipe.approve'],
    });

    // One primary action on the tab: the review step comes first.
    const primary = document.querySelectorAll('[data-variant="primary"]');
    expect(primary).toHaveLength(1);
    expect(primary[0]).toHaveTextContent(text.submitReview);
    fireEvent.click(screen.getByRole('button', { name: text.approveAndPublish }));

    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith('approved'));
  });

  it('asks for a fermentable line when the server refuses an empty recipe', async () => {
    vi.mocked(publishVersion).mockRejectedValue(
      new ApiError(422, problem(422, [{ field: '/fermentables', code: 'too_few_items' }])),
    );
    const { onDone } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: text.publish }));

    expect(await screen.findByText(text.needFermentable)).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('offers to load the draft again after a 412 conflict', async () => {
    vi.mocked(publishVersion).mockRejectedValue(new StaleVersionError(412, problem(412)));
    const { onReload } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: text.publish }));
    fireEvent.click(await screen.findByRole('button', { name: text.reload }));

    expect(screen.getByText(text.publishConflict)).toBeInTheDocument();
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('keeps the buttons off when the core module is read only', () => {
    renderPanel({ moduleAccess: 'read_only' });
    expect(screen.getByRole('button', { name: text.publish })).toBeDisabled();
  });

  it('shows nothing without a permission for any step', () => {
    renderPanel({ permissions: ['cost.view'] });
    expect(screen.queryByRole('region', { name: text.publishHeading })).toBeNull();
  });
});

describe('availableSteps', () => {
  it('follows the mode and the permissions', () => {
    expect(availableSteps('home', ['recipe.edit'])).toEqual(['publish']);
    expect(availableSteps(undefined, undefined)).toEqual(['publish']);
    expect(availableSteps('business', ['recipe.edit'])).toEqual(['review']);
    expect(availableSteps('business', ['recipe.edit', 'recipe.approve'])).toEqual([
      'review',
      'publish',
    ]);
    expect(availableSteps('business', ['recipe.approve'])).toEqual(['publish']);
    expect(availableSteps('home', ['cost.view'])).toEqual([]);
  });
});

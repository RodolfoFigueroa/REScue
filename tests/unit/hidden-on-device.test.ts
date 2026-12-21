import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEVICE_HIDE_REASON,
  hiddenOnDevice,
  hidePost,
} from '../../src/modules/listings/hiddenOnDevice';
import type { ActionResult } from '../../src/core/actions';

const post = (id = 't3_a') => ({ id, source: document.createElement('shreddit-post') });

function ctxOf(result: ActionResult, stored: Record<string, number> = {}, kind = 'front') {
  let data: Record<string, unknown> = { hiddenPosts: stored };
  const hidden: string[] = [];
  const unhidden: string[] = [];
  const notices: Array<{ message: string; opts: { actions?: Array<{ run(): void }> } }> = [];
  const ctx = {
    route: { kind },
    actions: { hide: vi.fn(async () => result) },
    data: {
      get: async (k: string) => data[k],
      set: (k: string, v: unknown) => void (data = { ...data, [k]: v }),
    },
    ui: {
      hide: (p: { id: string }, reason: string) => void hidden.push(`${p.id}:${reason}`),
      unhide: (p: { id: string }, reason: string) => void unhidden.push(`${p.id}:${reason}`),
    },
    notices: {
      show: (message: string, opts: never) => void notices.push({ message, opts }),
      dismiss: vi.fn(),
    },
  };
  return { ctx, hidden, unhidden, notices, stored: () => data.hiddenPosts as Record<string, number> };
}

beforeEach(async () => {
  // Reset the module's cached list between tests.
  hiddenOnDevice.dispose!();
});

describe('hidePost', () => {
  it('uses Reddit’s own Hide when the post menu has one', async () => {
    const t = ctxOf({ ok: true });
    expect(await hidePost(t.ctx as never, post())).toEqual({ ok: true });
    expect(t.hidden).toEqual([]);
    expect(t.stored()).toEqual({});
  });

  it('hides on this device when Reddit’s menu has no Hide row (home feed), with an Undo', async () => {
    const t = ctxOf({ ok: false, reason: 'not-found', detail: 'no-item' });
    expect(await hidePost(t.ctx as never, post())).toEqual({ ok: true, onDevice: true });
    expect(t.hidden).toEqual([`t3_a:${DEVICE_HIDE_REASON}`]);
    expect(Object.keys(t.stored())).toEqual(['t3_a']);
    expect(t.notices[0]!.message).toMatch(/this device only/);

    t.notices[0]!.opts.actions![0]!.run();
    await vi.waitFor(() => expect(t.unhidden).toEqual([`t3_a:${DEVICE_HIDE_REASON}`]));
    expect(t.stored()).toEqual({});
  });

  it('returns any other failure unchanged and hides nothing', async () => {
    for (const r of [
      { ok: false, reason: 'signed-out' },
      { ok: false, reason: 'not-found', detail: 'Reddit’s hide row is not readable' },
      { ok: false, reason: 'timeout' },
    ] as ActionResult[]) {
      const t = ctxOf(r);
      expect(await hidePost(t.ctx as never, post())).toEqual(r);
      expect(t.hidden).toEqual([]);
      expect(t.notices).toEqual([]);
    }
  });
});

describe('hiddenOnDevice module', () => {
  it('hides stored posts again on later page views, but never on a post’s own page', async () => {
    const t = ctxOf({ ok: true }, { t3_a: 1 });
    await hiddenOnDevice.init!(t.ctx as never);
    hiddenOnDevice.onItems!({ posts: [post('t3_a'), post('t3_b')], comments: [] } as never, t.ctx as never);
    expect(t.hidden).toEqual([`t3_a:${DEVICE_HIDE_REASON}`]);

    const thread = ctxOf({ ok: true }, { t3_a: 1 }, 'thread');
    await hiddenOnDevice.init!(thread.ctx as never);
    hiddenOnDevice.onItems!({ posts: [post('t3_a')], comments: [] } as never, thread.ctx as never);
    expect(thread.hidden).toEqual([]);
  });

  it('its clear action shows every stored post again and empties the list', async () => {
    const t = ctxOf({ ok: true }, { t3_a: 1, t3_b: 2 });
    await hiddenOnDevice.init!(t.ctx as never);
    await hiddenOnDevice.actions![0]!.run(t.ctx as never);
    expect(t.unhidden).toEqual([`t3_a:${DEVICE_HIDE_REASON}`, `t3_b:${DEVICE_HIDE_REASON}`]);
    expect(t.stored()).toEqual({});
  });
});

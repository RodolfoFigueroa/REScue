/**
 * hiddenOnDevice: posts hidden on THIS device when Reddit offers no Hide for them. Reddit's home
 * feed drops the Hide row from a post's menu ("Show fewer posts like this" takes its place, seen
 * live 2026-12-20), so a "hide" word, the Old Reddit look's "hide" or the h key cannot hide there
 * on the account. `hidePost` asks Reddit first and, only when the menu has no Hide row, hides the
 * post here instead (owner's choice), with an Undo. The ids live in the shared `hiddenPosts` key
 * (post id -> time, pruned after 90 days by the background); this module hides them again on later
 * page views and can clear the list.
 */
import type { ActionResult, ActionTarget } from '../../core/actions';
import { NO_ITEM } from '../../core/bridge-protocol';
import { hint } from '../../core/hints';
import { STORAGE_KEYS } from '../../core/storage/store';
import { defineModule, type ModuleContext } from '../../core/types';

export const DEVICE_HIDE_REASON = 'hiddenOnDevice';
const KEY = STORAGE_KEYS.hiddenPosts;
const NOTICE_ID = 'hidden-on-device';

/** The stored ids (post id -> when it was hidden); null until first read. */
let hidden: Record<string, number> | null = null;

async function load(ctx: ModuleContext): Promise<Record<string, number>> {
  hidden ??= (await ctx.data.get<Record<string, number>>(KEY)) ?? {};
  return hidden;
}

/** Show a post hidden on this device again, and forget it. */
export async function unhideOnDevice(ctx: ModuleContext, post: ActionTarget): Promise<void> {
  const map = await load(ctx);
  ctx.ui.unhide(post, DEVICE_HIDE_REASON);
  if (!(post.id in map)) return;
  delete map[post.id];
  ctx.data.set(KEY, { ...map });
}

async function hideOnDevice(ctx: ModuleContext, post: ActionTarget): Promise<void> {
  const map = await load(ctx);
  map[post.id] = Date.now();
  ctx.data.set(KEY, { ...map });
  ctx.ui.hide(post, DEVICE_HIDE_REASON);
}

/** What `hidePost` did: Reddit's own Hide, or (no Hide row on this page) a hide on this device. */
export type HideOutcome = ActionResult | { ok: true; onDevice: true };

/**
 * Hide a post through Reddit's own Hide row; when the post's menu has no Hide row (the home
 * feed), hide it on this device instead and say so, with an Undo. Any other failure is returned
 * unchanged for the caller to report.
 */
export async function hidePost(ctx: ModuleContext, post: ActionTarget): Promise<HideOutcome> {
  const r = await ctx.actions.hide(post, true);
  if (r.ok || r.detail !== NO_ITEM) return r;
  await hideOnDevice(ctx, post);
  ctx.notices.show(
    'Reddit offers no Hide for posts here, so REScue hid this post on this device only.',
    {
      id: NOTICE_ID,
      kind: 'info',
      timeoutMs: 8000,
      actions: [
        {
          label: 'Undo',
          hint: hint.unhideOnDevice,
          run: () => {
            void unhideOnDevice(ctx, post);
            ctx.notices.dismiss(NOTICE_ID);
          },
        },
      ],
    },
  );
  return { ok: true, onDevice: true };
}

export const hiddenOnDevice = defineModule({
  id: 'hiddenOnDevice',
  category: 'listings',
  title: 'Posts hidden on this device',
  description:
    'Reddit’s home feed has no Hide for posts. When you hide a post there (with a “hide” word, the Old Reddit look’s “hide” or the h key), REScue hides it on this device only, and this keeps it hidden on your later visits. Subreddit feeds still use Reddit’s own Hide, which follows your account everywhere. Posts are forgotten after 90 days.',
  enabledByDefault: true,
  options: {},
  actions: [
    {
      id: 'clear',
      label: 'Show all posts hidden on this device again',
      confirm: 'Show every post REScue hid on this device again?',
      async run(ctx) {
        const ids = Object.keys(await load(ctx));
        hidden = {};
        ctx.data.set(KEY, {});
        for (const id of ids) ctx.ui.unhide({ id }, DEVICE_HIDE_REASON);
      },
    },
  ],

  async init(ctx) {
    hidden = null;
    await load(ctx);
  },

  onItems(batch, ctx) {
    // A post's own page always shows the post you opened.
    if (ctx.route.kind === 'thread' || !hidden) return;
    for (const p of batch.posts) if (p.id in hidden) ctx.ui.hide(p, DEVICE_HIDE_REASON);
  },

  dispose() {
    hidden = null;
  },
});

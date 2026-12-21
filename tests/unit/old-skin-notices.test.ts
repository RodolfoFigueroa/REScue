import { describe, expect, it } from 'vitest';
import { muteKey } from '../../src/core/notices';
import type { NoticeOptions } from '../../src/core/types';
import { say } from '../../src/modules/appearance/oldSkin/shared';

describe('Old Reddit look notices', () => {
  it('mute one message at a time: muting “Sign in to vote.” leaves a failed hide audible', () => {
    const shown: NoticeOptions[] = [];
    const ctx = { notices: { show: (_m: string, o: NoticeOptions) => void shown.push(o) } };
    say(ctx as never, 'Sign in to vote.');
    say(ctx as never, "REScue could not hide here: Reddit's own control was not found.");
    // One notice on screen at a time (same id), but separate "Don't show this again" switches.
    expect(shown.map((o) => o.id)).toEqual(['old-skin', 'old-skin']);
    const [a, b] = shown.map((o) => muteKey(o));
    expect(a).toBeDefined();
    expect(a).not.toBe(b);
    expect(a).not.toBe(muteKey({ id: 'old-skin' }));
  });
});

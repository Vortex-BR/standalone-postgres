import { describe, expect, it } from 'vitest';
import { selectWeightedMessage } from './dispatch.service';

describe('selectWeightedMessage', () => {
  const messages = [
    { id: 'a', weight: 1 },
    { id: 'b', weight: 3 },
  ];

  it('selects according to cumulative weights', () => {
    expect(selectWeightedMessage(messages, () => 0)?.id).toBe('a');
    expect(selectWeightedMessage(messages, () => 0.26)?.id).toBe('b');
    expect(selectWeightedMessage(messages, () => 0.99)?.id).toBe('b');
  });

  it('returns null when no active messages exist', () => {
    expect(selectWeightedMessage([], () => 0)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { participantStatusEvent } from './participant-notification-event.js';

describe('participant workflow event semantics', () => {
  it('only announces meaningful category changes', () => {
    expect(participantStatusEvent('pending', 'accepted')).toBe('accepted');
    expect(participantStatusEvent('waitlisted', 'accepted')).toBe(
      'waitlist-promoted',
    );
    expect(participantStatusEvent('pending', 'rejected')).toBe('rejected');
    expect(participantStatusEvent('accepted', 'accepted')).toBeNull();
    expect(participantStatusEvent('pending', 'pending')).toBeNull();
    expect(participantStatusEvent('accepted', 'withdrawn')).toBeNull();
  });
});

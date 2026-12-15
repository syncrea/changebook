import { TestBed } from '@angular/core/testing';

import { ApiEvents, parseApiEvent, type StreamSignal } from './events';
import { MOCK_SERVER, provideMockApi } from './mock/mock-api';

describe('the event stream', () => {
  it('reads an event from its name and data, and drops what does not fit', () => {
    expect(
      parseApiEvent('version-published', '{"id":"hello-name","version":3}'),
    ).toEqual({
      type: 'version-published',
      id: 'hello-name',
      version: 3,
    });
    expect(
      parseApiEvent('version-published', '{"id":"hello-name"}'),
    ).toBeUndefined();
    expect(parseApiEvent('no-such-event', '{"id":"x"}')).toBeUndefined();
    expect(parseApiEvent('bundle-created', 'not json')).toBeUndefined();
  });

  it('passes events on and says when it is connected again after a break', async () => {
    TestBed.configureTestingModule({
      providers: provideMockApi({ signedIn: true }),
    });
    const seen: StreamSignal[] = [];
    const subscription = TestBed.inject(ApiEvents).signals.subscribe((signal) =>
      seen.push(signal),
    );
    await Promise.resolve(); // the first `open`
    const server = TestBed.inject(MOCK_SERVER);
    server.emit({ type: 'bundle-created', id: 'new-one' });
    server.reconnect();
    subscription.unsubscribe();
    expect(seen).toEqual([
      { kind: 'event', event: { type: 'bundle-created', id: 'new-one' } },
      { kind: 'reconnected' },
    ]);
  });
});

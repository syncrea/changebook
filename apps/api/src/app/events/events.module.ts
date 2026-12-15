import { Module, type DynamicModule } from '@nestjs/common';

import { EVENT_HUB, type EventHub } from './event-hub.js';
import { EventsController } from './events.controller.js';

/** The stream of the server's events (add-api D8); the hub is also the `EVENT_SINK` every service announces to. */
@Module({})
export class EventsModule {
  static forRoot(hub: EventHub): DynamicModule {
    return {
      module: EventsModule,
      global: true,
      controllers: [EventsController],
      providers: [{ provide: EVENT_HUB, useValue: hub }],
      exports: [EVENT_HUB],
    };
  }
}

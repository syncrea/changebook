import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import {
  createReviewBodySchema,
  reviewsQuerySchema,
  type Review,
  type ReviewList,
} from '@changebook/format/contract';

import { parseOr400 } from '../../lib/parse.js';
import { CurrentCaller, type Caller } from '../auth/caller.js';
import { checkedId as bundleParam } from '../bundles/bundles.controller.js';
import { ReviewsService } from './reviews.service.js';

/** `/api/bundles/:id/reviews`: send a round; list the rounds after one, waiting for the next (add-api D3, D6). */
@Controller('bundles/:id/reviews')
export class ReviewsController {
  constructor(
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  @Post()
  @HttpCode(201)
  send(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Review> {
    return this.reviews.send(
      bundleParam(id),
      caller,
      parseOr400(createReviewBodySchema, body),
    );
  }

  /** The rounds after `after`; with `wait`, held until one comes or the time is up (204). */
  @Get()
  async list(
    @Param('id') id: string,
    @Query() query: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<ReviewList | undefined> {
    const { after, wait } = parseOr400(reviewsQuerySchema, query);
    const reviews = await this.reviews.list(
      bundleParam(id),
      after ?? 0,
      wait ?? 0,
      (stop) => reply.raw.once('close', stop),
    );
    if (reviews !== undefined) return { reviews };
    void reply.status(204);
    return undefined;
  }
}

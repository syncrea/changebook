import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import {
  createCommentBodySchema,
  editCommentBodySchema,
  resolveBodySchema,
  textBodySchema,
  threadsQuerySchema,
  type Thread,
  type ThreadList,
} from '@changebook/format/contract';

import { parseOr400 } from '../../lib/parse.js';
import { CurrentCaller, type Caller } from '../auth/caller.js';
import { checkedId as bundleParam } from '../bundles/bundles.controller.js';
import { commentParam } from './bundle-access.js';
import { CommentsService } from './comments.service.js';

/** `/api/bundles/:id/comments`: threads, drafts, replies, resolutions (add-api D3, D6). */
@Controller('bundles/:id/comments')
export class CommentsController {
  constructor(
    @Inject(CommentsService) private readonly comments: CommentsService,
  ) {}

  @Get()
  async list(
    @Param('id') id: string,
    @Query() query: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<ThreadList> {
    return {
      threads: await this.comments.list(
        bundleParam(id),
        caller,
        parseOr400(threadsQuerySchema, query),
      ),
    };
  }

  @Post()
  @HttpCode(201)
  create(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Thread> {
    return this.comments.create(
      bundleParam(id),
      caller,
      parseOr400(createCommentBodySchema, body),
    );
  }

  @Patch(':cid')
  edit(
    @Param('id') id: string,
    @Param('cid') cid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Thread> {
    return this.comments.edit(
      bundleParam(id),
      caller,
      commentParam(cid),
      parseOr400(editCommentBodySchema, body),
    );
  }

  @Delete(':cid')
  @HttpCode(204)
  remove(
    @Param('id') id: string,
    @Param('cid') cid: string,
    @CurrentCaller() caller: Caller,
  ): Promise<void> {
    return this.comments.deleteDraft(
      bundleParam(id),
      caller,
      commentParam(cid),
    );
  }

  @Post(':cid/replies')
  @HttpCode(200)
  reply(
    @Param('id') id: string,
    @Param('cid') cid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Thread> {
    return this.comments.act(
      bundleParam(id),
      caller,
      commentParam(cid),
      'reply',
      parseOr400(textBodySchema, body).body,
    );
  }

  @Post(':cid/resolve')
  @HttpCode(200)
  resolve(
    @Param('id') id: string,
    @Param('cid') cid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Thread> {
    return this.comments.act(
      bundleParam(id),
      caller,
      commentParam(cid),
      'resolved',
      parseOr400(resolveBodySchema, body).reply ?? '',
    );
  }

  @Post(':cid/reopen')
  @HttpCode(200)
  reopen(
    @Param('id') id: string,
    @Param('cid') cid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
  ): Promise<Thread> {
    return this.comments.act(
      bundleParam(id),
      caller,
      commentParam(cid),
      'reopened',
      parseOr400(resolveBodySchema, body).reply ?? '',
    );
  }
}

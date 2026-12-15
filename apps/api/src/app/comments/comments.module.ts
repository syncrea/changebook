import { Module } from '@nestjs/common';

import { BundlesModule } from '../bundles/bundles.module.js';
import { ReviewsController } from '../reviews/reviews.controller.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { CommentsController } from './comments.controller.js';
import { CommentsService } from './comments.service.js';

/** Comments and reviews on the bundles' logs (add-api D6). */
@Module({
  imports: [BundlesModule],
  controllers: [CommentsController, ReviewsController],
  providers: [CommentsService, ReviewsService],
})
export class CommentsModule {}

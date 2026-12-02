import { Global, Module } from '@nestjs/common';
import { DataRetentionService } from './data-retention.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, DataRetentionService],
  exports: [PrismaService, DataRetentionService],
})
export class PrismaModule {}

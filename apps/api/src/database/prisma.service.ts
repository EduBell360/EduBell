import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@edubell/database";

/// Thin NestJS lifecycle wrapper around the generated Prisma client. Business
/// modules should generally not inject this directly — prefer a per-module
/// repository/service so entities never leak straight into a controller
/// response (see Decision D2 in the plan).
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

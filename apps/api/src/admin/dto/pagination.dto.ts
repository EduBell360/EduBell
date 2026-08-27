import type { Type } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type as TransformType } from "class-transformer";
import { IsInt, IsOptional, Max, Min } from "class-validator";

/// Shared query DTO for every admin list endpoint (Modules 2-9). `page`/
/// `pageSize` need @TransformType(() => Number) because query-string values
/// always arrive as strings — ValidationPipe's global `transform: true`
/// (see bootstrap.ts) performs the actual coercion before validation runs.
export class PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @TransformType(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @TransformType(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}

/// Plain TS shape returned by every admin service's list method (as opposed
/// to `PaginatedDto` below, which is the Swagger-facing class mixin used by
/// controllers). Kept in this same file since the two always travel
/// together — a service returns `Paginated<ItemDto>`, its controller
/// documents that response as `PaginatedDto(ItemDto)`.
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/// Standard NestJS/Swagger generic-DTO mixin pattern ("ApiOkResponsePaginated"):
/// TypeScript generics vanish at runtime, so a plain `PaginatedDto<T>`
/// interface would show up in Swagger as an opaque, untyped object. Passing
/// `type: [ItemDto]` to `@ApiProperty` lets Swagger's model scanner resolve
/// and register the real item schema for `items`, the same way it would for
/// any other array-of-DTO property — no manual `getSchemaPath`/
/// `@ApiExtraModels` wiring needed at the call site.
export function PaginatedDto<T>(ItemDto: Type<T>) {
  abstract class PaginatedDtoClass {
    @ApiProperty({ type: [ItemDto] })
    items!: T[];

    @ApiProperty()
    total!: number;

    @ApiProperty()
    page!: number;

    @ApiProperty()
    pageSize!: number;
  }

  Object.defineProperty(PaginatedDtoClass, "name", {
    value: `Paginated${ItemDto.name}Dto`,
  });

  return PaginatedDtoClass;
}

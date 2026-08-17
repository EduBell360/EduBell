import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Observable } from "rxjs";
import type { Request, Response } from "express";

/// Stamps every request with a correlation ID so structured logs can be tied
/// together end-to-end (spec §53: "track request ID"). Echoed back as a response
/// header so mobile/admin clients can include it in bug reports.
@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request & { requestId?: string }>();
    const response = context.switchToHttp().getResponse<Response>();

    const requestId = (request.headers["x-request-id"] as string | undefined) ?? randomUUID();
    request.requestId = requestId;
    response.setHeader("x-request-id", requestId);

    return next.handle();
  }
}

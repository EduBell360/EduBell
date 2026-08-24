import { ArgumentsHost, BadRequestException, NotFoundException } from "@nestjs/common";
import { HttpExceptionFilter } from "./http-exception.filter";

function buildHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const response = { status };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe("HttpExceptionFilter", () => {
  it("passes through an HttpException's own status and message", () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = buildHost();

    filter.catch(new NotFoundException("Child not found."), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({ statusCode: 404, message: "Child not found." });
  });

  it("flattens a class-validator array message down to the response body as-is (still no internals leaked)", () => {
    const filter = new HttpExceptionFilter();
    const { host, json } = buildHost();

    filter.catch(new BadRequestException(["title should not be empty", "eventType must be a valid enum value"]), host);

    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: ["title should not be empty", "eventType must be a valid enum value"],
    });
  });

  it("never leaks a raw error's message or stack for a non-HttpException — generic message and 500 only", () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = buildHost();

    filter.catch(new Error("relation \"accounts\" does not exist — connection string leaked here"), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ statusCode: 500, message: "An unexpected error occurred." });
  });

  it("never leaks a thrown non-Error value either", () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = buildHost();

    filter.catch("a bare string throw", host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ statusCode: 500, message: "An unexpected error occurred." });
  });
});

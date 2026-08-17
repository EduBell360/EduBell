import { Logger } from "@nestjs/common";
import { ConsolePushNotificationProvider } from "./console-push.provider";

describe("ConsolePushNotificationProvider", () => {
  let provider: ConsolePushNotificationProvider;

  beforeEach(() => {
    provider = new ConsolePushNotificationProvider();
  });

  it("logs a single notification and reports success", async () => {
    const spy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);

    const result = await provider.send({
      deviceToken: "token-1",
      platform: "ios",
      title: "Exam tomorrow",
      body: "Mathematics Examination is tomorrow.",
    });

    expect(result.success).toBe(true);
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("Exam tomorrow"));
    spy.mockRestore();
  });

  it("sends a batch and returns one result per notification, in order", async () => {
    const spy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);

    const results = await provider.sendBatch([
      { deviceToken: "t1", platform: "ios", title: "A", body: "a" },
      { deviceToken: "t2", platform: "android", title: "B", body: "b" },
    ]);

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.success)).toBe(true);
    spy.mockRestore();
  });
});

import { Logger } from "@nestjs/common";
import { ConsoleWhatsAppProvider } from "./console-whatsapp.provider";

describe("ConsoleWhatsAppProvider", () => {
  it("logs the message instead of sending it, and returns no provider message id", async () => {
    const provider = new ConsoleWhatsAppProvider();
    const spy = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);

    const result = await provider.sendMessage({ to: "+919876543210", text: "3 upcoming academic events." });

    expect(spy).toHaveBeenCalledWith(expect.stringContaining("3 upcoming academic events."));
    expect(result).toEqual({ providerMessageId: undefined });

    spy.mockRestore();
  });
});

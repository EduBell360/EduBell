import { AdminService } from "./admin.service";
import type { AggregateMetricsDto } from "../analytics/dto/aggregate-metrics.dto";
import type { AdminRoleDirectoryService } from "./admin-role-directory.service";

describe("AdminService", () => {
  it("delegates the dashboard to AnalyticsService.computeCurrentMetrics — same numbers, no separate query path", async () => {
    const metrics = { accounts: { total: 1, active: 1, deletedLast30Days: 0 } } as unknown as AggregateMetricsDto;
    const analyticsService = { computeCurrentMetrics: jest.fn().mockResolvedValue(metrics) };
    const roleDirectory = { getRoleLabel: jest.fn() };
    const service = new AdminService(analyticsService as never, roleDirectory as unknown as AdminRoleDirectoryService);

    const result = await service.getDashboardMetrics();

    expect(result).toBe(metrics);
    expect(analyticsService.computeCurrentMetrics).toHaveBeenCalledTimes(1);
  });

  it("getMe resolves the role via AdminRoleDirectoryService", () => {
    const analyticsService = { computeCurrentMetrics: jest.fn() };
    const roleDirectory = { getRoleLabel: jest.fn().mockReturnValue("Founder") };
    const service = new AdminService(analyticsService as never, roleDirectory as unknown as AdminRoleDirectoryService);

    const result = service.getMe("founder@edubell.com");

    expect(result).toEqual({ email: "founder@edubell.com", role: "Founder" });
    expect(roleDirectory.getRoleLabel).toHaveBeenCalledWith("founder@edubell.com");
  });
});

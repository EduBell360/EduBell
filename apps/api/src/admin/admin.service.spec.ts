import { AdminService } from "./admin.service";
import type { AggregateMetricsDto } from "../analytics/dto/aggregate-metrics.dto";

describe("AdminService", () => {
  it("delegates the dashboard to AnalyticsService.computeCurrentMetrics — same numbers, no separate query path", async () => {
    const metrics = { accounts: { total: 1, active: 1, deletedLast30Days: 0 } } as unknown as AggregateMetricsDto;
    const analyticsService = { computeCurrentMetrics: jest.fn().mockResolvedValue(metrics) };
    const service = new AdminService(analyticsService as never);

    const result = await service.getDashboardMetrics();

    expect(result).toBe(metrics);
    expect(analyticsService.computeCurrentMetrics).toHaveBeenCalledTimes(1);
  });
});

import { FakePrismaService } from "../database/test-prisma.helper";
import { SchoolsService } from "./schools.service";

function buildService() {
  const prisma = new FakePrismaService();
  const service = new SchoolsService(prisma as never);
  return { service, prisma };
}

describe("SchoolsService", () => {
  it("create() persists a school and never requires account scoping (shared reference data, spec §14)", async () => {
    const { service } = buildService();
    const school = await service.create({ name: "Delhi Public School", city: "New Delhi", board: "CBSE" });

    expect(school.name).toBe("Delhi Public School");
    expect(school.board).toBe("CBSE");
  });

  it("findAll() returns every school sorted by name, without any metadata field", async () => {
    const { service } = buildService();
    await service.create({ name: "St. Xavier's" });
    await service.create({ name: "Delhi Public School" });

    const result = await service.findAll();

    expect(result.map((s) => s.name)).toEqual(["Delhi Public School", "St. Xavier's"]);
    expect(result[0]).not.toHaveProperty("metadata");
  });
});

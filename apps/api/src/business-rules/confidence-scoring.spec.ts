import { ConfidenceOutcome } from "@edubell/shared-types";
import { routeConfidence, scoreCandidate } from "./confidence-scoring";

describe("scoreCandidate", () => {
  it("scores a strong candidate near 1.0 with no reasons", () => {
    const { overall, reasons } = scoreCandidate({
      ocrConfidence: 0.95,
      aiConfidence: 0.9,
      childMatchConfidence: 1,
      title: "Maths Exam",
      hasAnyDate: true,
      allProvidedDatesParse: true,
    });
    expect(overall).toBeGreaterThan(0.9);
    expect(reasons).toHaveLength(0);
  });

  it("penalizes a missing date and explains why", () => {
    const { overall, reasons } = scoreCandidate({
      ocrConfidence: 0.9,
      aiConfidence: 0.9,
      childMatchConfidence: 1,
      title: "Maths Exam",
      hasAnyDate: false,
      allProvidedDatesParse: true,
    });
    expect(overall).toBeLessThan(0.9);
    expect(reasons).toContain("no date or deadline was extracted");
  });

  it("penalizes an unparseable date and explains why", () => {
    const { reasons } = scoreCandidate({
      ocrConfidence: 0.9,
      aiConfidence: 0.9,
      childMatchConfidence: 1,
      title: "Maths Exam",
      hasAnyDate: true,
      allProvidedDatesParse: false,
    });
    expect(reasons).toContain("a date field could not be parsed");
  });

  it("flags low OCR/AI/child-match confidence individually", () => {
    const { reasons } = scoreCandidate({
      ocrConfidence: 0.2,
      aiConfidence: 0.3,
      childMatchConfidence: 0.4,
      title: "Maths Exam",
      hasAnyDate: true,
      allProvidedDatesParse: true,
    });
    expect(reasons).toEqual(
      expect.arrayContaining([
        "low OCR confidence on the source document",
        "low AI extraction confidence",
        "uncertain which child this event is for",
      ]),
    );
  });

  it("rounds the overall score to 3 decimals", () => {
    const { overall } = scoreCandidate({
      ocrConfidence: 1 / 3,
      aiConfidence: 1,
      childMatchConfidence: 1,
      title: "x",
      hasAnyDate: true,
      allProvidedDatesParse: true,
    });
    expect(Number.isInteger(overall * 1000)).toBe(true);
  });
});

describe("routeConfidence", () => {
  it("routes at/above the auto-accept cut to AUTO_ACCEPT", () => {
    expect(routeConfidence(0.8, 0.8, 0.4)).toBe(ConfidenceOutcome.AUTO_ACCEPT);
    expect(routeConfidence(0.95, 0.8, 0.4)).toBe(ConfidenceOutcome.AUTO_ACCEPT);
  });

  it("routes between the two cuts to REVIEW_REQUIRED", () => {
    expect(routeConfidence(0.4, 0.8, 0.4)).toBe(ConfidenceOutcome.REVIEW_REQUIRED);
    expect(routeConfidence(0.79, 0.8, 0.4)).toBe(ConfidenceOutcome.REVIEW_REQUIRED);
  });

  it("routes below the review cut to FAILED", () => {
    expect(routeConfidence(0.39, 0.8, 0.4)).toBe(ConfidenceOutcome.FAILED);
    expect(routeConfidence(0, 0.8, 0.4)).toBe(ConfidenceOutcome.FAILED);
  });
});

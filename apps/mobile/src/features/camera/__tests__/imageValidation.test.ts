import { validateLocalTableImage } from "@/features/camera/imageValidation";

describe("validateLocalTableImage", () => {
  it("accepts a sharp, well-lit HD table image", () => {
    const report = validateLocalTableImage({
      width: 1920,
      height: 1080,
      fileSizeBytes: 1_800_000,
      brightnessMean: 128,
      sharpnessScore: 140,
    });

    expect(report.isAcceptable).toBe(true);
    expect(report.issues).toHaveLength(0);
    expect(report.metrics.aspectRatio).toBeCloseTo(1.778, 2);
  });

  it("rejects low-resolution, blurry, and dark images with actionable Vietnamese guidance", () => {
    const report = validateLocalTableImage({
      width: 480,
      height: 320,
      fileSizeBytes: 20 * 1024 * 1024,
      brightnessMean: 20,
      sharpnessScore: 12,
    });

    expect(report.isAcceptable).toBe(false);
    const codes = report.issues.map((item) => item.code);
    expect(codes).toContain("LOW_RESOLUTION");
    expect(codes).toContain("FILE_TOO_LARGE");
    expect(codes).toContain("TOO_DARK");
    expect(codes).toContain("BLURRY");
    for (const issue of report.issues) {
      expect(issue.suggestion.length).toBeGreaterThan(10);
    }
  });
});

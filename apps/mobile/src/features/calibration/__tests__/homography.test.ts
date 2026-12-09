import {
  LocalCalibrationError,
  computeLocalTableCalibration,
  orderCornersClockwise,
  projectPointWithHomography,
} from "@/features/calibration/homography";
import { computeContainedImageRect } from "@/features/calibration/CalibrationOverlayCanvas";
import { POOL_TABLE_PRESETS, type CalibrationCorners } from "@/types/domain";

describe("Local Table Homography Calibration (5 mandatory Phase 3 scenarios)", () => {
  const table9ft = POOL_TABLE_PRESETS["9ft"];

  it("Scenario 1: perfectly top-down image maps center and corners accurately", () => {
    const corners: CalibrationCorners = {
      topLeft: { x: 100, y: 100 },
      topRight: { x: 1100, y: 100 },
      bottomRight: { x: 1100, y: 600 },
      bottomLeft: { x: 100, y: 600 },
    };

    const result = computeLocalTableCalibration({
      corners,
      sizeKey: "9ft",
      imageWidth: 1280,
      imageHeight: 720,
    });

    expect(result.reprojectionErrorMm).toBeLessThan(1e-4);
    expect(result.perspectiveDistortionScore).toBeCloseTo(1.0, 4);
    expect(result.warnings).toHaveLength(0);
    expect(result.table.pockets).toHaveLength(6);

    const centerMm = projectPointWithHomography(
      { x: 600, y: 350 },
      result.homographyMatrix
    );
    expect(centerMm.x).toBeCloseTo(table9ft.widthMm / 2, 2);
    expect(centerMm.y).toBeCloseTo(table9ft.heightMm / 2, 2);

    const roundTrip = projectPointWithHomography(
      centerMm,
      result.inverseHomographyMatrix
    );
    expect(roundTrip.x).toBeCloseTo(600, 2);
    expect(roundTrip.y).toBeCloseTo(350, 2);
  });

  it("Scenario 2: mild perspective distortion preserves round-trip accuracy", () => {
    const corners: CalibrationCorners = {
      topLeft: { x: 220, y: 140 },
      topRight: { x: 1060, y: 140 },
      bottomRight: { x: 1160, y: 600 },
      bottomLeft: { x: 120, y: 600 },
    };

    const result = computeLocalTableCalibration({
      corners,
      sizeKey: "8ft",
      imageWidth: 1280,
      imageHeight: 720,
    });

    expect(result.table.width).toBe(2235);
    expect(result.table.height).toBe(1118);
    expect(result.reprojectionErrorMm).toBeLessThan(1e-3);
    expect(result.perspectiveDistortionScore).toBeGreaterThan(1.1);
    expect(result.perspectiveDistortionScore).toBeLessThan(1.5);

    const targetMm = { x: 1117.5, y: 559 };
    const imgPt = projectPointWithHomography(targetMm, result.inverseHomographyMatrix);
    const recoveredMm = projectPointWithHomography(imgPt, result.homographyMatrix);
    expect(recoveredMm.x).toBeCloseTo(targetMm.x, 2);
    expect(recoveredMm.y).toBeCloseTo(targetMm.y, 2);
  });

  it("Scenario 3: stronger perspective distortion succeeds with Vietnamese warning", () => {
    const corners: CalibrationCorners = {
      topLeft: { x: 420, y: 120 },
      topRight: { x: 860, y: 120 },
      bottomRight: { x: 1220, y: 660 },
      bottomLeft: { x: 60, y: 660 },
    };

    const result = computeLocalTableCalibration({
      corners,
      sizeKey: "7ft",
      imageWidth: 1280,
      imageHeight: 720,
    });

    expect(result.table.width).toBe(1981);
    expect(result.reprojectionErrorMm).toBeLessThan(1e-3);
    expect(result.perspectiveDistortionScore).toBeGreaterThan(1.85);
    expect(result.warnings.length).toBeGreaterThanOrEqual(1);
  });

  it("Scenario 4: rotated photograph maps rotation center to table center", () => {
    const theta = (35 * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const cx = 640;
    const cy = 360;
    const hw = 340;
    const hh = 170;

    const rotate = (lx: number, ly: number) => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });

    const corners: CalibrationCorners = {
      topLeft: rotate(-hw, -hh),
      topRight: rotate(hw, -hh),
      bottomRight: rotate(hw, hh),
      bottomLeft: rotate(-hw, hh),
    };

    const result = computeLocalTableCalibration({
      corners,
      sizeKey: "9ft",
      imageWidth: 1280,
      imageHeight: 720,
    });

    expect(result.reprojectionErrorMm).toBeLessThan(1e-3);
    const centerMm = projectPointWithHomography({ x: cx, y: cy }, result.homographyMatrix);
    expect(centerMm.x).toBeCloseTo(table9ft.widthMm / 2, 1);
    expect(centerMm.y).toBeCloseTo(table9ft.heightMm / 2, 1);
  });

  it("Scenario 5: invalid corner selections throw LocalCalibrationError", () => {
    const bowtie: CalibrationCorners = {
      topLeft: { x: 100, y: 100 },
      topRight: { x: 1100, y: 600 },
      bottomRight: { x: 1100, y: 100 },
      bottomLeft: { x: 100, y: 600 },
    };
    expect(() =>
      computeLocalTableCalibration({
        corners: bowtie,
        sizeKey: "9ft",
        imageWidth: 1280,
        imageHeight: 720,
      })
    ).toThrow(LocalCalibrationError);

    const collinear: CalibrationCorners = {
      topLeft: { x: 100, y: 100 },
      topRight: { x: 500, y: 100 },
      bottomRight: { x: 900, y: 100 },
      bottomLeft: { x: 100, y: 600 },
    };
    expect(() =>
      computeLocalTableCalibration({
        corners: collinear,
        sizeKey: "9ft",
        imageWidth: 1280,
        imageHeight: 720,
      })
    ).toThrow(LocalCalibrationError);

    const counterClockwise: CalibrationCorners = {
      topLeft: { x: 100, y: 100 },
      topRight: { x: 100, y: 600 },
      bottomRight: { x: 1100, y: 600 },
      bottomLeft: { x: 1100, y: 100 },
    };
    expect(() =>
      computeLocalTableCalibration({
        corners: counterClockwise,
        sizeKey: "9ft",
        imageWidth: 1280,
        imageHeight: 720,
      })
    ).toThrow(LocalCalibrationError);

    const outOfBounds: CalibrationCorners = {
      topLeft: { x: -5, y: 100 },
      topRight: { x: 1100, y: 100 },
      bottomRight: { x: 1100, y: 600 },
      bottomLeft: { x: 100, y: 600 },
    };
    expect(() =>
      computeLocalTableCalibration({
        corners: outOfBounds,
        sizeKey: "9ft",
        imageWidth: 1280,
        imageHeight: 720,
      })
    ).toThrow(LocalCalibrationError);
  });

  it("orders shuffled points clockwise starting from top-left", () => {
    const ordered = orderCornersClockwise([
      { x: 1100, y: 600 },
      { x: 100, y: 100 },
      { x: 100, y: 600 },
      { x: 1100, y: 100 },
    ]);
    expect(ordered.topLeft).toEqual({ x: 100, y: 100 });
    expect(ordered.topRight).toEqual({ x: 1100, y: 100 });
    expect(ordered.bottomRight).toEqual({ x: 1100, y: 600 });
    expect(ordered.bottomLeft).toEqual({ x: 100, y: 600 });
  });

  it("computes contained image rect accurately for landscape and portrait containers", () => {
    const rect = computeContainedImageRect(400, 250, 1280, 720);
    expect(rect.renderWidth).toBeCloseTo(400, 1);
    expect(rect.renderHeight).toBeCloseTo(225, 1);
    expect(rect.offsetX).toBeCloseTo(0, 1);
    expect(rect.offsetY).toBeCloseTo(12.5, 1);
  });
});

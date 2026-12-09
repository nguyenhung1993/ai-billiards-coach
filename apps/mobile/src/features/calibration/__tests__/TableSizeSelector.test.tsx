import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { TableSizeSelector } from "@/features/calibration/TableSizeSelector";

describe("TableSizeSelector", () => {
  it("renders 7ft, 8ft, 9ft table presets and triggers callback on selection", async () => {
    const onSelect = jest.fn();
    const { getByTestId, getByText } = await render(
      <TableSizeSelector selectedSize="9ft" onSelect={onSelect} />
    );

    expect(getByText("Bàn 7 feet")).toBeTruthy();
    expect(getByText("Bàn 8 feet")).toBeTruthy();
    expect(getByText("Bàn 9 feet")).toBeTruthy();

    await fireEvent.press(getByTestId("table-size-7ft"));
    expect(onSelect).toHaveBeenCalledWith("7ft");

    await fireEvent.press(getByTestId("table-size-8ft"));
    expect(onSelect).toHaveBeenCalledWith("8ft");
  });
});

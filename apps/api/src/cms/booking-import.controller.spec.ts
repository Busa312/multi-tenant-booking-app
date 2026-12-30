import { StreamableFile } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ROLES_KEY } from "../auth/decorators/roles.decorator.js";
import type { BookingImportService } from "../booking-import/booking-import.service.js";
import { BookingImportController } from "./booking-import.controller.js";

// R720: R650's import, from the owner's own CMS
describe("BookingImportController", () => {
  const setup = () => {
    const service = {
      template: jest.fn().mockResolvedValue({ fileName: "bookings-demo.xlsx", file: Buffer.from("xlsx") }),
      run: jest.fn().mockResolvedValue({ committed: false, rows: [], counts: {} }),
    };
    return { service, controller: new BookingImportController(service as unknown as BookingImportService) };
  };

  it("is the owner's alone", () => {
    expect(new Reflector().get(ROLES_KEY, BookingImportController)).toEqual(["owner"]);
  });

  it("gives the template in Russian for a CMS in Russian, and in Georgian otherwise", async () => {
    const { controller, service } = setup();

    expect(await controller.template("ru")).toBeInstanceOf(StreamableFile);
    await controller.template("en");
    await controller.template(undefined);

    expect(service.template.mock.calls).toEqual([["ru"], ["ka"], ["ka"]]);
  });

  it("hands the file to the same import the platform admin uses", async () => {
    const { controller, service } = setup();
    const body = { fileName: "b.csv", data: "YQ==", commit: true, bookOverClashes: true };

    await controller.run(body);

    expect(service.run).toHaveBeenCalledWith(body);
  });
});

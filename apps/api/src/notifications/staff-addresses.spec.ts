import { adminPageUrl } from "./staff-addresses.js";

describe("adminPageUrl", () => {
  it("is the admin page on the API's own address", () => {
    expect(adminPageUrl("https://api.book-it.ge")).toBe("https://api.book-it.ge/admin");
    expect(adminPageUrl(" http://localhost:3001/ ")).toBe("http://localhost:3001/admin");
  });

  it.each([undefined, "", "api.book-it.ge", "localhost:3001", "https://"])("is left out, never an error, for %j", (value) => {
    expect(adminPageUrl(value)).toBeNull();
  });
});

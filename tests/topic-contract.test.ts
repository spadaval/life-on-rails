// Production validation is deliberately independent of every database/reset fixture.
import { expect, it } from "vitest";
import { topicDatabase } from "../scripts/topic-contract.js";
it("accepts an ordinary explicitly named socket database without connecting to it", () => {
  expect(topicDatabase("postgres:///wiki_catalog?host=/tmp/fictional-postgres")).toEqual({ database: "wiki_catalog", host: "/tmp/fictional-postgres", port: 5432 });
  expect(() => topicDatabase("postgres://localhost/wiki_catalog")).toThrow();
});

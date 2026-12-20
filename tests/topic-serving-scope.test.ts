import { expect, it } from "vitest";
import { possibleTopicMember } from "../scripts/topic-admission.js";
import { possibleTopicMember as browserCandidate } from "../src/shared/topicScope.js";
import { linkify } from "../src/components/Markdown.js";
const topicSlug="topics/airship",member="projects/observatory",neighbor="projects/neighbor",daySlug="days/2026-12-01";
it("keeps the browser candidate predicate equal to the shared publisher contract", () => {
  for (const slug of [topicSlug, member, neighbor, daySlug, "agent", "inbox", "inbox/capture", "generated/a", "drafts/one", "notes/with--dash", "Bad/a", "notes/", "a/" + "x".repeat(241), "a/" + "x/".repeat(1800)])
    expect(browserCandidate(slug), slug).toBe(possibleTopicMember(slug));
});

it("withholds unavailable wiki destinations in a healthy historical page", () => {
  expect(linkify("[[projects/observatory|Known label]] [[projects/neighbor]]", slug => slug === member))
    .toBe("Known label [projects/neighbor](/notes?slug=projects%2Fneighbor)");
});

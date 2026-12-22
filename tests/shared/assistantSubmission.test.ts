import { describe, expect, it } from "vitest";
import { z } from "zod";
import vectors from "../../android/fixtures/assistant-submission-v1.json";
import { appSubmissionRequestSchema, dashboardSubmissionRequestSchema, parseSubmissionResult, submissionRequestSchema } from "../../src/shared/assistantSubmission.js";

describe("assistant submission v1 shared web/Kotlin vectors", () => {
  it.each(vectors.valid_requests)("accepts $name and old Today refuses it", ({ request }) => {
    const parsed = submissionRequestSchema.parse(request);
    expect((parsed.submission.origin === "app" ? appSubmissionRequestSchema : dashboardSubmissionRequestSchema).safeParse(request).success).toBe(true);
    expect((parsed.submission.origin === "app" ? dashboardSubmissionRequestSchema : appSubmissionRequestSchema).safeParse(request).success).toBe(false);
    expect(z.object({ text: z.string().trim().min(1), about: z.string().nullish() }).safeParse(request).success).toBe(false);
  });
  it.each(vectors.invalid_requests)("refuses $name", ({ request }) => {
    expect(submissionRequestSchema.safeParse(request).success).toBe(false);
  });
  it.each(vectors.valid_results)("reads $name for the original operation", ({ result, expected_id }) => {
    expect(parseSubmissionResult(result, expected_id)).toEqual(result);
  });
  it.each(vectors.invalid_results)("treats $name as unreadable", ({ result, expected_id }) => {
    expect(parseSubmissionResult(result, expected_id)).toBeNull();
  });
  it.each(vectors.text_boundaries)("bounds both surfaces in UTF-16 units: $name", ({ unit, repeat, suffix, valid }) => {
    const text = unit.repeat(repeat) + suffix;
    for (const request of [vectors.valid_requests[0]!.request, vectors.valid_requests[2]!.request]) {
      expect(submissionRequestSchema.safeParse({ ...request, submission: { ...request.submission, text } }).success).toBe(valid);
    }
  });
  it.each(vectors.utf16_boundaries)("checks UTF-16 storage characters: $name", ({ units, valid }) => {
    // Numeric code units let the JSON tooling read deliberately unpaired surrogates.
    const text = String.fromCharCode(...units);
    for (const request of [vectors.valid_requests[0]!.request, vectors.valid_requests[2]!.request]) {
      expect(submissionRequestSchema.safeParse({ ...request, submission: { ...request.submission, text } }).success).toBe(valid);
    }
  });
});

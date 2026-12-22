// Version 1 is deliberately incompatible with the legacy top-level `text` send.
// Keep this protocol and android/fixtures/assistant-submission-v1.json in sync.
import { z } from "zod";

export const submissionIdSchema = z.string().uuid().regex(/^[0-9a-f-]+$/);
// Zod string max counts code points; Kotlin String.length and this wire limit
// count UTF-16 code units. Check length explicitly for astral characters.
// PostgreSQL jsonb cannot represent NUL or unpaired surrogates. In
// Unicode mode the expression still accepts a pair as one valid character.
const text = z.string().trim().min(1)
  .refine(value => value.length <= 16000, "message exceeds 16000 UTF-16 code units")
  .refine(value => !/[\u0000\uD800-\uDFFF]/u.test(value), "message contains an unsupported character");
const about = z.string().regex(/^Today, \d{4}-\d{2}-\d{2}$/).refine(value => {
  const day = value.slice(7);
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}, "a real Today date is required");
const dashboard = z.object({ id: submissionIdSchema, origin: z.literal("dashboard"), text, about }).strict();
const app = z.object({ id: submissionIdSchema, origin: z.literal("app"), text, reply_to: submissionIdSchema.nullable() }).strict();
export const submissionSchema = z.discriminatedUnion("origin", [dashboard, app]);
// `uncertain` means no answer yet: sending the same submission again is safe and cannot repeat it.
const action = z.literal("submission-submit");
export const submissionRequestSchema = z.object({ version: z.literal(1), action, submission: submissionSchema }).strict();
export const dashboardSubmissionRequestSchema = z.object({ version: z.literal(1), action, submission: dashboard }).strict();
export const appSubmissionRequestSchema = z.object({ version: z.literal(1), action, submission: app }).strict();
export type AssistantSubmission = z.infer<typeof submissionSchema>;
export type SubmissionRequest = z.infer<typeof submissionRequestSchema>;

const result = { version: z.literal(1), submission_id: submissionIdSchema };
export const submissionResultSchema = z.discriminatedUnion("outcome", [
  z.object({ ...result, outcome: z.literal("accepted"), observation_id: submissionIdSchema }).strict(),
  z.object({ ...result, outcome: z.literal("uncertain") }).strict(),
  z.object({ ...result, outcome: z.literal("conflict") }).strict(),
  z.object({ ...result, outcome: z.literal("refused"), phase: z.literal("preflight"),
    code: z.enum(["assistant-unavailable", "quote-missing"]) }).strict(),
]);
export type SubmissionResult = z.infer<typeof submissionResultSchema>;

/** Null for anything that is not a v1 answer about this submission. */
export function parseSubmissionResult(raw: unknown, expectedId: string): SubmissionResult | null {
  const parsed = submissionResultSchema.safeParse(raw);
  return parsed.success && parsed.data.submission_id === expectedId ? parsed.data : null;
}

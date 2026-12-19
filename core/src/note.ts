const fields = {
  goal: "Goal", criteria: "Acceptance criteria", constraints: "User constraints",
  corrections: "User corrections", decisions: "Decisions and rationale",
  completed: "Completed work", progress: "Progress since receipt", state: "Working state",
  next: "Next step", remaining: "Remaining work", failed: "Failed approaches",
  verification: "Verification", questions: "Open questions",
}
type Section = keyof typeof fields
export type Note = Record<Section, string[]>
const sections = Object.keys(fields) as Section[]
const preserved = ["goal", "criteria", "constraints", "corrections", "decisions"] as const
const required = new Set(["goal", "criteria", "completed", "progress", "state", "next", "verification"])

export const prepareSchema = {
  type: "object", additionalProperties: false, required: ["decision"],
  properties: {
    decision: { type: "string", enum: ["ready", "defer", "finishing", "blocked"] },
    note: {
      type: "object", additionalProperties: false, required: sections,
      properties: Object.fromEntries(sections.map(key => [key, {
        type: "array", items: { type: "string", minLength: 1 },
        minItems: required.has(key) ? 1 : 0, ...(key === "questions" ? { maxItems: 0 } : {}),
      }])),
    },
  },
}

export function render(input: unknown, prior?: Note) {
  if (!input || typeof input !== "object" || Object.keys(input).length !== sections.length)
    throw Error("Provide all note sections")
  const note = {} as Note
  for (const key of sections) {
    const list: unknown = Reflect.get(input, key)
    if (!Object.hasOwn(input, key) || !Array.isArray(list) || (required.has(key) && !list.length) ||
        list.some(item => typeof item !== "string" || !item.trim() || /[\u0000-\u001f\u007f\u2028\u2029]/.test(item)))
      throw Error("Invalid section: " + key)
    note[key] = list.map(item => item.trim())
  }
  if (note.questions.length) throw Error("Resolve questions before preparing")
  if (note.next.length !== 1) throw Error("Provide one next step")
  if (prior) {
    if (note.progress.every(item => prior.progress.includes(item)))
      throw Error("Record new progress since receipt or report blocked")
    for (const key of preserved)
      note[key] = [...new Set([...prior[key], ...note[key]])]
  }
  const size = (text: string) => new TextEncoder().encode(text).length
  const section = (key: Section) => "## " + fields[key] + "\n" +
    (note[key].map(item => "- " + item).join("\n") || "None.")
  const text = sections.map(section).join("\n\n") + "\n"
  const bytes = size(text)
  if (bytes > 12000) {
    if (size(preserved.map(section).join("\n\n")) > 12000) throw Error("Preserved instructions exceed the limit. Stop for user review.")
    throw Error("Note exceeds limit by " + (bytes - 12000) + (bytes === 12001 ? " byte" : " bytes"))
  }
  return { text, bytes, note }
}

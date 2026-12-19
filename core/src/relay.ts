import { initial, transition, type Chain } from "./state.ts"
import { measure, thresholds, type Reading, type Cycle, type Level } from "./monitor.ts"
import { render } from "./note.ts"

export const continuation = "Continue the existing task. Follow the handoff skill and current project instructions. Call handoff_read, verify the working state, then call handoff_accept before editing. If the note conflicts with the project or you cannot verify it, stop and explain the problem."

export interface Host {
  check(owner: string, idle: boolean): Promise<"ok" | "permission-wait" | "state-changed" |
    "remote" | "folder-changed" | "owner-changed" | "unexpected-activity">
  record(snapshot: string): Promise<void>
  save(owner: string, text: string): Promise<number>
  verify(owner: string, text: string): Promise<boolean>
  clear(): Promise<string | undefined>
  submit(text: string, wait: boolean): Promise<boolean>
  notice(message: string): void
}

type Entry = {
  ms: number, phase: Chain["phase"], action: string, owner: string, turn: string,
  edits: number, attempt: number, remaining: number, reading?: Reading,
  bytes?: number, noteVersion?: number, level?: Level
}
const ready = "Ready. End this turn now with a brief status."
const exhausted = "Recovery note saved. No allowance left. Keep this session and ask the user."
const staying = "No handoff. Keep this session."

export class Relay {
  private chain: Chain
  private cycle: Cycle = { step: -1 }
  private accepted = false
  private readonly start = Date.now()
  private readonly events: Entry[] = []
  private storage = Promise.resolve()
  private pending?: Level
  private prepared?: ReturnType<typeof render>
  private previous?: ReturnType<typeof render>
  private decision?: string
  private saving = false
  private accepting = false
  private readingNote?: Promise<string>
  edits = 0
  quiet = false

  constructor(private readonly host: Host, owner: string, private readonly cwd: string,
    private readonly calibrated = false) {
    this.chain = initial(owner)
  }

  get preparing() { return this.saving }
  get awaitingVerification() { return this.phase === "awaiting" || this.accepting }
  get inspectionAttempt() {
    return this.phase === "awaiting" && this.chain.attempt?.read && !this.readingNote ? this.attempt : undefined
  }
  get phase() { return this.chain.phase }
  get turn() { return this.chain.turn }
  get answered() { return this.chain.answered }
  get owner() { return this.chain.owner }
  get remaining() { return this.chain.remaining }
  get attempt() { return this.chain.attempt?.id ?? 0 }
  get reading() { return this.cycle.reading }
  get limits() {
    const start = this.accepted ? this.cycle.fresh : this.cycle.baseline
    return this.reading ? thresholds(this.reading.window, this.calibrated ? start : undefined) : null
  }
  status() {
    return JSON.stringify({ phase: this.phase, remaining: this.remaining,
      usage: this.reading ?? null, thresholds: this.limits, automatic: this.chain.automatic,
      suspended: !!this.cycle.suspended, level: this.phase === "requested" ? this.chain.attempt?.level : undefined })
  }

  private apply(event: Parameters<typeof transition>[1]) {
    const next = transition(this.chain, event)
    if (next === this.chain) return false
    this.chain = next
    return true
  }

  // A streamed tool and its step can overlap. Serialize snapshot writes and
  // ownership checks, leaving the queue closed after any failed operation.
  private enqueue<T>(operation: () => Promise<T>) {
    const result = this.storage.then(operation)
    this.storage = result.then(() => undefined)
    void this.storage.catch(() => {})
    return result
  }

  commit(action: string) {
    const a = this.chain.attempt
    this.events.push({ ms: Date.now() - this.start, phase: this.phase, action,
      owner: this.owner, turn: this.turn, attempt: this.attempt, remaining: this.remaining,
      edits: this.edits, reading: this.reading, level: a?.level,
      bytes: a?.note?.bytes, noteVersion: a?.note?.version })
    const snapshot = JSON.stringify({ version: 1, chainId: this.chain.lineage[0], cwd: this.cwd,
      createdAt: this.start, ...this.chain, cycle: this.cycle, events: this.events })
    return this.enqueue(() => this.host.record(snapshot))
  }

  check(owner: string, idle: boolean) {
    return this.enqueue(() => this.host.check(owner, idle))
  }

  stop(reason: string) {
    if (!this.apply({ type: "stop" })) return
    this.host.notice("Stopped (" + reason + "). Inspect this session and the private chain. No retry.")
    void this.commit(reason).catch(() => {})
  }

  async startTurn(turn: string, continuation: boolean) {
    if (!this.apply({ type: "start", turn, continuation })) return this.stop("unexpected-turn")
    this.cycle = { ...this.cycle, step: -1, finishing: false, blocked: false }
    this.quiet = false
    this.decision = undefined
    if (continuation) await this.commit("started")
  }

  async sample(turn: string, index: number, reading: Reading | undefined, active: boolean) {
    if (!turn || turn !== this.turn || this.answered || this.phase === "recovery") return
    const previous = this.cycle
    const { cycle, level } = measure(previous, index, reading, this.chain.lineage.length > 1,
      this.accepted, this.calibrated, active)
    if (cycle === previous) return
    this.cycle = cycle
    if (!cycle.reading) return
    if (!previous.baseline) await this.commit("baseline")
    if (!previous.fresh && cycle.fresh) await this.commit("fresh")
    if (this.cycle !== cycle || !level || this.saving ||
        !this.apply({ type: "request", mode: "automatic", level })) return
    this.decision = undefined
    cycle.deferredAt = undefined
    cycle.advisory = true
    if (level === "urgent") cycle.urgent = true
    this.pending = level
    await this.commit("request")
    await this.busy(true)
  }

  async busy(first = false): Promise<void> {
    if (!this.pending || this.phase !== "requested" || !this.reading) return
    const check = await this.check(this.owner, false)
    if (!this.pending || this.phase !== "requested" || !this.reading) return
    if (check === "permission-wait") {
      if (first) {
        await this.commit("permission-wait")
        return this.busy(false)
      }
      return
    }
    if (check !== "ok") return this.stop(check)
    const level = this.pending
    this.pending = undefined
    const { tokens, window } = this.reading
    const attempt = this.attempt
    this.host.notice(level + " at " + tokens + " tokens")
    const reminder = "Relay " + level + " at " + tokens + " of " + window + " tokens. " +
      (level === "urgent" ? "Prioritize a safe stopping point. " : "Finish this step. ") +
      (this.calibrated ? "Respect the low test budget. " : "") +
      "Consult the relay:handoff skill. Decide via handoff_prepare." +
      (this.remaining ? "" : " Recovery note only. No automatic allowance left.")
    // An injected reminder can finish after its turn. Never hold the turn open.
    const failed = () => {
      if (this.phase === "requested" && this.attempt === attempt) this.stop("reminder-dropped")
    }
    void this.host.submit(reminder, false).then(ok => { if (!ok) failed() }, failed)
  }

  async prepare(decision: unknown, input: unknown): Promise<string> {
    if (this.answered || this.phase === "recovery") return "Stopped"
    if (this.prepared && this.decision === "ready") {
      try {
        if (decision === "ready" && render(input, this.previous?.note).text === this.prepared.text) {
          await this.storage
          return this.chain.phase === "ready" ? ready : !this.remaining ? exhausted : "Stopped"
        }
      } catch { /* mismatched retry */ }
      this.stop("changed-preparation")
      return "Stopped"
    }
    if (this.phase !== "requested" || this.pending || this.saving) {
      if (this.decision !== decision || decision === undefined || input !== undefined) return "No active request"
      await this.storage
      return staying
    }
    if (decision !== "ready") {
      if (input !== undefined || (decision !== "defer" && decision !== "finishing" && decision !== "blocked"))
        return "Invalid decision"
      this.apply({ type: decision })
      this.decision = decision
      if (decision === "defer") this.cycle.deferredAt = this.reading?.tokens
      if (decision === "finishing" && this.chain.attempt?.level === "advisory")
        this.cycle.advisory = false
      if (decision === "finishing") this.cycle.finishing = true
      if (decision === "blocked") this.cycle.blocked = true
      await this.commit(decision)
      return staying
    }
    let prepared
    try { prepared = render(input, this.previous?.note) }
    catch (error) { return error instanceof Error ? error.message : "Invalid note" }
    this.saving = true
    try {
      return await this.publish(prepared)
    } catch (error) {
      this.stop("save-failed")
      throw error
    } finally {
      this.saving = false
    }
  }

  private async publish(prepared: ReturnType<typeof render>) {
    const owner = this.owner
    const version = await this.host.save(owner, prepared.text)
    if (!await this.host.verify(owner, prepared.text) || await this.check(owner, false) !== "ok" ||
        !this.apply({ type: "saved", version, bytes: prepared.bytes })) throw Error("Unverified save")
    this.prepared = prepared
    this.decision = "ready"
    await this.commit(this.remaining ? "saved" : "recovery-note")
    if (!this.remaining) return exhausted
    return this.chain.phase === "ready" ? ready : "Stopped"
  }

  async complete(turn: string, success: boolean) {
    if (turn !== this.turn || this.answered) return
    if (!success || this.saving) return this.stop("unsuccessful-turn")
    if (this.phase === "ready" && !this.quiet) return this.stop("unconfirmed-stop")
    if (!this.apply({ type: "answered" })) return this.stop("incomplete")
    this.pending = undefined
    if (this.phase !== "ready") await this.commit("finished")
  }

  async idle() {
    if (!this.quiet || !this.prepared || !this.apply({ type: "idle" })) return
    const old = this.owner
    await this.commit("clear-intent")
    if (!await this.host.verify(old, this.prepared.text) || await this.check(old, true) !== "ok" ||
        this.phase !== "clearing") return this.stop("unsafe-clear")
    const id = await this.host.clear()
    if (!id || !this.apply({ type: "replace", id })) return this.stop("no-replacement")
    this.previous = this.prepared
    this.prepared = undefined
    this.readingNote = undefined
    this.accepted = this.quiet = false
    this.cycle = { step: -1 }
    if (this.chain.phase !== "continuing") {
      await this.commit("replaced-while-stopping")
      return
    }
    await this.commit("replaced-submit-intent")
    if (await this.check(id, true) !== "ok" || this.chain.phase !== "continuing") return this.stop("unsafe-submit")
    if (!await this.host.submit(continuation, true) && this.chain.phase === "continuing") this.stop("prompt-dropped")
  }

  async retrieve(): Promise<string> {
    const a = this.chain.attempt
    if (this.phase !== "awaiting" || !this.previous || a?.successor !== this.owner) return "No authorized note"
    if (this.readingNote) return this.readingNote
    this.readingNote = this.readNote(a.predecessor, this.previous.text)
    try { return await this.readingNote } finally { this.readingNote = undefined }
  }

  private async readNote(predecessor: string, text: string) {
    if (!await this.host.verify(predecessor, text)) throw Error("Changed note")
    if (this.apply({ type: "read" })) await this.commit("read")
    if (await this.check(this.owner, false) !== "ok" || this.phase !== "awaiting") return "Stopped"
    return text
  }

  inspectedProject(attempt: number | undefined) {
    if (attempt !== undefined && attempt === this.inspectionAttempt) this.apply({ type: "inspect" })
  }

  async accept() {
    if (this.accepted && this.phase === "monitoring") {
      await this.storage
      return this.phase === "monitoring" ? "Accepted" : "Stopped"
    }
    if (!this.apply({ type: "accept" })) return "Read and verify the note first"
    // Set before awaiting the write. A simultaneous step establishes the
    // post-verification baseline, never a second request.
    this.accepted = this.accepting = true
    await this.commit("accepted")
    this.accepting = false
    if (this.phase !== "monitoring") return "Stopped"
    this.host.notice("Accepted. " + this.remaining + " automatic handoffs left.")
    return "Accepted"
  }
}

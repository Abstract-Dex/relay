import { defaults, type Settings } from "./settings.ts"
import { report } from "./report.ts"
import { lastAction, type Entry, type Snapshot, type StopReason } from "./recovery.ts"
import { initial, reopen, review, transition, type Chain } from "./state.ts"
import { measure, thresholds, type Reading, type Cycle, type Level } from "./monitor.ts"
import { decodeNote, render, NoteError } from "./note.ts"

export const continuation = "Continue the existing task. Follow the relay:prepare-handoff skill and current project instructions. Call handoff_read, verify the working state, then call handoff_accept before editing. If the note conflicts with the project or you cannot verify it, stop and explain the problem."

export interface Host {
  check(owner: string, idle: boolean, command?: boolean): Promise<"ok" | "permission-wait" | "state-changed" |
    "remote" | "folder-changed" | "owner-changed" | "unexpected-activity">
  record(snapshot: string): Promise<void>
  save(owner: string, text: string, draftVersion?: number): Promise<number>
  after?(ms: number, callback: () => void): { cancel(): void }
  directory?: string
  notePath?(owner: string): string
  verify(owner: string, text: string): Promise<boolean>
  clear(owner: string): Promise<string | undefined>
  submit(text: string, wait: boolean): Promise<boolean>
  indicator?(text: string | undefined): void
  confirm?(question: string, approve: string): Promise<boolean>
  notice(message: string): void
}

const ready = "Ready. End this turn now with a brief status."
const exhausted = "Recovery note saved. No allowance left. Keep this session and ask the user."
const staying = "No handoff. Keep this session."

export class Relay {
  private chain: Chain
  private cycle: Cycle = { step: -1 }
  private accepted = false
  private start = Date.now()
  private timer?: { cancel(): void }
  private timerId = 0
  private draftVersion?: number
  private compacting = false
  private epoch = 0
  private humanContinuation = false
  private readonly events: Entry[] = []
  private storage = Promise.resolve()
  private pending?: Level
  private prepared?: ReturnType<typeof render>
  private previous?: ReturnType<typeof render>
  private decision?: string
  private saving = false
  private acceptance?: Promise<string>
  private readingNote?: Promise<string>
  edits = 0
  quiet = false

  constructor(private readonly host: Host, owner: string, private readonly cwd: string,
    readonly calibrated = false, private readonly config: Settings = defaults,
    readonly chainId = owner) {
    this.chain = initial(owner, config.automatic, config.allowance)
  }

  private static retained(host: Host, saved: Snapshot, config: Settings) {
    const { owner, lineage, turn, answered, phase, automatic, remaining, attempt } = saved
    const run = new Relay(host, owner, saved.cwd, saved.calibrated, config, saved.chainId)
    run.chain = { owner, lineage, turn, answered, phase, automatic, remaining, attempt }
    run.events.push(...saved.events)
    run.start = saved.createdAt
    run.edits = saved.events.at(-1)!.edits
    run.cycle = { ...saved.cycle, reading: undefined, step: -1 }
    return run
  }

  // Persist a human preference without arming the paused runtime.
  static async configurePaused(host: Host, saved: Snapshot, config: Settings, action: "on" | "off" | "extend") {
    return Relay.retained(host, saved, config).control(action)
  }

  // Called only after an explicit local review. Never submit on restart.
  static async resume(host: Host, saved: Snapshot, owner: string,
    load: (id: string, note: { version: number, bytes: number }) => Promise<string>, config: Settings = defaults, command = false) {
    if (saved.owner !== owner) throw Error("Superseded session")
    const last = lastAction(saved.events)
    const run = Relay.retained(host, saved, config)
    run.chain = reopen(run.chain, last)
    run.humanContinuation = review(saved, last) === "verify"
    const predecessor = saved.lineage.at(-2)
    if (predecessor) {
      const received = saved.events.findLast(e => e.action === "saved" && e.owner === predecessor)
      if (!received?.bytes || !received.noteVersion) throw Error("Missing note binding")
      const text = await load(predecessor, { bytes: received.bytes, version: received.noteVersion })
      run.previous = decodeNote(text)
      run.accepted = !run.humanContinuation
    }
    const draft = saved.events.findLast(e => (e.action === "saved" || e.action === "recovery-note") && e.owner === owner)
    if (draft?.noteVersion && draft.bytes) {
      await load(owner, { bytes: draft.bytes, version: draft.noteVersion })
      run.draftVersion = draft.noteVersion
      run.cycle = { step: -1 }
    }
    if (await host.check(owner, true, command) !== "ok") throw Error("Unsafe resume")
    await run.commit("resumed")
    return run
  }

  describe() {
    const start = this.accepted ? this.cycle.fresh : this.cycle.baseline
    const summary = report(this.chain, this.events, this.reading, this.config, this.calibrated ? start : undefined)
    const reason = this.cycle.suspended ? "High baseline. Use /handoff for a manual transfer." :
      this.cycle.blocked ? "Preparation blocked. Resolve the issue before continuing." :
      this.phase === "requested" && this.pending ? "Waiting for the current operation or permission." : ""
    return reason ? summary + "\n" + reason : summary
  }

  async control(action: "on" | "off" | "extend" | "retire") {
    const grant = action === "extend" ? this.config.allowance : undefined
    if (!this.apply(action === "extend" ? { type: action, grant: this.config.allowance } : { type: action }))
      return false
    if (this.phase === "recovery") this.cancelTimer()
    await this.commit(action, grant)
    return true
  }

  async manual() {
    if (!this.apply({ type: "request", mode: "manual", level: "advisory" }))
      throw Error("No manual turn")
    this.pending = undefined
    this.decision = undefined
    await this.commit("request")
  }

  get expectsHumanContinuation() { return this.humanContinuation }
  get measurementEpoch() { return this.epoch }
  get preparing() { return this.saving }
  get awaitingVerification() {
    return this.phase === "awaiting" || !!this.acceptance ||
      (this.chain.attempt?.successor === this.owner && !this.accepted)
  }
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
    return this.reading ? thresholds(this.reading.window, this.calibrated ? start : undefined, this.config) : null
  }
  status() {
    return JSON.stringify({ phase: this.phase, remaining: this.remaining,
      usage: this.reading ?? null, thresholds: this.limits, automatic: this.chain.automatic,
      suspended: !!this.cycle.suspended || !!this.chain.attempt?.timedOut || this.phase === "recovery", level: this.phase === "requested" ? this.chain.attempt?.level : undefined })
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

  async flush() { await this.storage.catch(() => {}) }

  commit(action: string, grant?: number) {
    const a = this.chain.attempt
    if (this.config.indicator) this.host.indicator?.(this.phase === "retired" ? undefined :
      "Relay · " + this.phase + " · " + (this.chain.automatic ? this.remaining + " left" : "off"))
    this.events.push({ grant, enabled: action === "armed" ? this.chain.automatic : undefined, ms: Date.now() - this.start, phase: this.phase, action,
      owner: this.owner, turn: this.turn, attempt: this.attempt, remaining: this.remaining,
      edits: this.edits, reading: this.reading, mode: a?.mode, level: a?.level,
      bytes: a?.note?.bytes, noteVersion: a?.note?.version })
    // Inspection is transient until acceptance. A restart must verify again.
    const attempt = a && !a.accepted ? { ...a, inspected: undefined } : a
    const snapshot = JSON.stringify({ version: 3, calibrated: this.calibrated, chainId: this.chainId, cwd: this.cwd,
      createdAt: this.start, ...this.chain, attempt, cycle: this.cycle, events: this.events })
    return this.enqueue(() => this.host.record(snapshot)).catch(error => {
      if (this.apply({ type: "stop" })) {
        this.cancelTimer()
        this.host.notice("Storage conflict or incomplete write. Inspect the private chain. No retry.")
      }
      throw error
    })
  }

  check(owner: string, idle: boolean) {
    return this.enqueue(() => this.host.check(owner, idle))
  }

  stop(reason: StopReason) {
    if (!this.apply({ type: "stop" })) return
    this.cancelTimer()
    const a = this.chain.attempt
    const location = a?.note && this.host.directory
      ? " Predecessor " + a.predecessor + ". Note " + (this.host.notePath?.(a.predecessor) ?? this.host.directory + "/notes/" + a.predecessor + ".md") + "." : ""
    const started = a?.successor && this.turn && !this.answered ? " A successor turn began and may still be running." : ""
    this.host.notice("Automation stopped (" + reason + "). Inspect before /handoff retry." + started + location)
    void this.commit(reason).catch(() => {})
  }

  private cancelTimer() {
    this.timerId++
    this.timer?.cancel()
    this.timer = undefined
  }

  private watchAcceptance() {
    this.cancelTimer()
    const id = this.timerId
    this.timer = this.host.after?.(this.config.timeoutMinutes * 60000, () => {
      if (this.timerId !== id) return
      if (this.phase === "continuing") return this.stop("start-timeout")
      if (this.apply({ type: "timeout" })) {
        this.host.notice("No acknowledgment after " + this.config.timeoutMinutes + " min. Inspect before /handoff retry.")
        void this.commit("ack-timeout").catch(() => {})
      }
    })
  }

  beginCompaction() {
    if (this.compacting || this.saving || this.acceptance ||
        !["monitoring", "requested"].includes(this.phase)) return this.stop("compaction")
    this.compacting = true
    this.epoch++
  }

  async endCompaction(changed: boolean) {
    if (!this.compacting) return
    this.compacting = false
    this.epoch++
    if (!changed || this.phase === "recovery") return
    if (this.saving || !["monitoring", "requested"].includes(this.phase)) return this.stop("compaction")
    this.apply({ type: "compact" })
    this.pending = undefined
    this.decision = undefined
    this.cycle = { step: this.cycle.step }
    await this.commit("compacted")
  }

  async startTurn(turn: string, continuation: boolean) {
    if (this.humanContinuation && continuation) return this.stop("unexpected-turn")
    continuation = continuation || this.humanContinuation
    this.humanContinuation = false
    if (!this.apply({ type: "start", turn, continuation })) return this.stop("unexpected-turn")
    this.cycle = { ...this.cycle, step: -1, finishing: false, blocked: false }
    this.quiet = false
    this.prepared = undefined
    this.decision = undefined
    await this.commit(continuation ? "started" : "turn")
    if (continuation && this.phase === "awaiting" && !this.timer) this.watchAcceptance()
  }

  async sample(turn: string, index: number, reading: Reading | undefined, active: boolean, epoch = this.epoch) {
    // A streamed step can overlap verification. Do not count its input as
    // growth, or publish a successor request before acceptance is durable.
    if (this.acceptance) await this.acceptance
    if (this.compacting || epoch !== this.epoch) return
    if (!turn || turn !== this.turn || this.answered || this.phase === "recovery") return
    // Only copy the three approved usage fields, even if an adapter supplies more.
    if (reading) reading = { tokens: reading.tokens, window: reading.window, model: reading.model }
    const previous = this.cycle
    const { cycle, level } = measure(previous, index, reading, this.chain.lineage.length > 1,
      this.accepted, this.calibrated, active, this.config)
    if (cycle === previous) return
    this.cycle = cycle
    if (!cycle.reading) return
    if (!previous.baseline) await this.commit("baseline")
    if (!previous.suspended && cycle.suspended && this.chain.automatic)
      this.host.notice("High baseline. Automatic requests paused. Use /handoff for a manual transfer.")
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
    if (this.compacting || !this.pending || this.phase !== "requested" || !this.reading) return
    const check = await this.check(this.owner, false)
    if (this.compacting || !this.pending || this.phase !== "requested" || !this.reading) return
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
    this.host.notice((level === "urgent" ? "Urgent · Prepare a safe handoff now" : "Advisory · Finish the current step") +
      " · " + tokens + " of " + window)
    const reminder = "Relay " + level + " at " + tokens + " of " + window + " tokens. " +
      (level === "urgent" ? "Prioritize a safe stopping point. " : "Finish this step. ") +
      (this.calibrated ? "Respect the low test budget. " : "") +
      "Consult the relay:prepare-handoff skill. Decide via handoff_prepare." +
      (this.remaining ? "" : " Recovery note only. No automatic allowance left.")
    // An injected reminder can finish after its turn. Never hold the turn open.
    const failed = () => {
      if (this.phase === "requested" && this.attempt === attempt) this.stop("reminder-dropped")
    }
    void this.host.submit(reminder, false).then(ok => { if (!ok) failed() }, failed)
  }

  async prepare(decision: unknown, input: unknown): Promise<string> {
    if (this.compacting || this.answered || this.phase === "recovery") return "Stopped"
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
    catch (error) { return error instanceof NoteError ? error.message : "Invalid note" }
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
    if (await this.check(owner, false) !== "ok" || this.phase !== "requested") throw Error("Stale owner")
    const version = await this.host.save(owner, prepared.text, this.draftVersion)
    this.draftVersion = undefined
    if (!await this.host.verify(owner, prepared.text) || await this.check(owner, false) !== "ok" ||
        !this.apply({ type: "saved", version, bytes: prepared.bytes })) throw Error("Unverified save")
    this.prepared = prepared
    this.decision = "ready"
    const recoveryOnly = this.chain.attempt?.mode === "automatic" && !this.remaining
    await this.commit(recoveryOnly ? "recovery-note" : "saved")
    if (recoveryOnly) {
      this.host.notice("Automatic handoffs exhausted. Recovery note saved. Use /handoff extend or /handoff.")
      this.draftVersion = version
      return exhausted
    }
    if (this.chain.phase === "ready") this.host.notice("Note saved · Waiting for the turn to finish")
    return this.chain.phase === "ready" ? ready : "Stopped"
  }

  async complete(turn: string, success: boolean) {
    if (turn !== this.turn || this.answered) return
    if (!success || this.saving) return this.stop("unsuccessful-turn")
    if (this.phase === "ready" && !this.quiet) return this.stop("unconfirmed-stop")
    if (!this.apply({ type: "answered" })) return this.stop("incomplete")
    this.pending = undefined
    await this.commit(this.phase === "ready" ? "answered" : "finished")
  }

  async idle() {
    if (!this.quiet || !this.prepared || !this.apply({ type: "idle" })) return
    const old = this.owner
    await this.commit("clear-intent")
    if (!await this.host.verify(old, this.prepared.text) || await this.check(old, true) !== "ok" ||
        this.phase !== "clearing") return this.stop("unsafe-clear")
    let id
    try { id = await this.host.clear(old) }
    catch { return this.stop("clear-unknown") }
    if (!id || id === old) return this.stop("no-replacement")
    if (!this.apply({ type: "replace", id })) return this.stop("clear-unknown")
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
    this.watchAcceptance()
    try {
      if (!await this.host.submit(continuation, true) && this.chain.phase === "continuing") this.stop("prompt-dropped")
    } catch {
      if (this.chain.phase === "continuing") this.stop("submission-unknown")
    }
  }

  async retrieve(): Promise<string> {
    const a = this.chain.attempt
    if (this.phase !== "awaiting" || !this.previous || a?.successor !== this.owner) return "No authorized note"
    if (this.readingNote) return this.readingNote
    this.readingNote = this.readNote(a.predecessor, this.previous.text)
    try { return await this.readingNote } finally { this.readingNote = undefined }
  }

  private async readNote(predecessor: string, text: string) {
    if (!await this.host.verify(predecessor, text)) {
      this.stop("note-changed")
      return "Stopped"
    }
    if (this.apply({ type: "read" })) await this.commit("read")
    if (await this.check(this.owner, false) !== "ok" || this.phase !== "awaiting") {
      this.stop("unbound-read")
      return "Stopped"
    }
    return text
  }

  inspectedProject(attempt: number | undefined) {
    if (attempt !== undefined && attempt === this.inspectionAttempt) this.apply({ type: "inspect" })
  }

  async accept(): Promise<string> {
    if (this.acceptance) return this.acceptance
    if (this.accepted && this.phase === "monitoring") return "Accepted"
    const a = this.chain.attempt
    if (this.phase !== "awaiting" || !a?.inspected || !this.previous) return "Read and verify the note first"
    this.acceptance = this.confirm(a.predecessor, this.previous.text)
    try { return await this.acceptance } finally { this.acceptance = undefined }
  }

  private async confirm(predecessor: string, text: string) {
    if (!await this.host.verify(predecessor, text) || await this.check(this.owner, false) !== "ok" ||
        !this.apply({ type: "accept" })) {
      this.stop("unverified-acceptance")
      return "Stopped"
    }
    this.cancelTimer()
    this.accepted = true
    await this.commit("accepted")
    if (this.phase !== "monitoring") return "Stopped"
    this.host.notice((this.chain.attempt?.mode === "manual" ? "Manual handoff" : "Handoff " + (this.chain.lineage.length - 1)) + " accepted · " + this.remaining +
      " automatic handoffs left" + (!this.remaining ? " · /handoff extend or /handoff" : ""))
    return "Accepted"
  }
}

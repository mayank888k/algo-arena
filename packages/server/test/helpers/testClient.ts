import { PROTOCOL_VERSION, parseServerMessage } from "@algo-arena/shared";
import type { ClientMessageInput, ServerMessage, SessionMessage } from "@algo-arena/shared";
import { WebSocket } from "ws";

type MessageOf<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;

interface Waiter {
  predicate: (message: ServerMessage) => boolean;
  resolve: (message: ServerMessage) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  label: string;
  consume: boolean;
}

export interface TestClientOptions {
  origin?: string;
  headers?: Record<string, string>;
  connectTimeoutMs?: number;
}

/**
 * Simulated browser client over a real WebSocket. Validates every server frame
 * with the shared zod schema, so protocol drift fails tests immediately.
 */
export class TestClient {
  readonly messages: ServerMessage[] = [];
  private readonly protocolProblems: string[] = [];
  private readonly queue: ServerMessage[] = [];
  private readonly waiters = new Set<Waiter>();
  private readonly closeWaiters = new Set<() => void>();
  private closeInfo: { code: number; reason: string } | null = null;

  private constructor(readonly ws: WebSocket) {
    ws.on("message", (data) => {
      let value: unknown;
      try {
        value = JSON.parse(data.toString());
      } catch {
        this.protocolProblems.push("server sent non-JSON frame");
        return;
      }
      const parsed = parseServerMessage(value);
      if (!parsed.ok) {
        this.protocolProblems.push(parsed.details.join("; "));
        return;
      }
      this.messages.push(parsed.data);
      this.queue.push(parsed.data);
      this.flush();
    });

    ws.on("close", (code, reason) => {
      this.closeInfo = { code, reason: reason.toString() };
      const error = new Error(`socket closed (${code}) ${this.closeInfo.reason}`);
      for (const waiter of this.waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(error);
      }
      this.waiters.clear();
      for (const notify of this.closeWaiters) notify();
      this.closeWaiters.clear();
    });

    ws.on("error", () => {
      // Close always follows; waiters are rejected there with context.
    });
  }

  static connect(url: string, options: TestClientOptions = {}): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(
        url,
        options.origin || options.headers
          ? {
              ...(options.origin ? { origin: options.origin } : {}),
              ...(options.headers ? { headers: options.headers } : {}),
            }
          : undefined,
      );
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error(`Timed out connecting to ${url}`));
      }, options.connectTimeoutMs ?? 3_000);

      const onError = (error: Error) => {
        clearTimeout(timer);
        reject(error);
      };
      const onUnexpected = (_req: unknown, res: { statusCode?: number }) => {
        clearTimeout(timer);
        reject(new Error(`Upgrade rejected with HTTP ${res.statusCode ?? "unknown"}`));
      };

      ws.once("error", onError);
      ws.once("unexpected-response", onUnexpected);
      ws.once("open", () => {
        clearTimeout(timer);
        ws.off("error", onError);
        ws.off("unexpected-response", onUnexpected);
        resolve(new TestClient(ws));
      });
    });
  }

  get protocolErrors(): readonly string[] {
    return this.protocolProblems;
  }

  get closed(): boolean {
    return this.closeInfo !== null;
  }

  get closeCode(): number | null {
    return this.closeInfo?.code ?? null;
  }

  private flush(): void {
    for (const waiter of [...this.waiters]) {
      const index = this.queue.findIndex(waiter.predicate);
      if (index === -1) continue;
      const message = this.queue[index];
      if (message === undefined) continue;
      if (waiter.consume) this.queue.splice(index, 1);
      clearTimeout(waiter.timer);
      this.waiters.delete(waiter);
      waiter.resolve(message);
    }
  }

  private awaitMessage(
    predicate: (message: ServerMessage) => boolean,
    label: string,
    consume: boolean,
    timeoutMs: number,
  ): Promise<ServerMessage> {
    if (consume) {
      const index = this.queue.findIndex(predicate);
      if (index !== -1) {
        const [message] = this.queue.splice(index, 1);
        if (message) return Promise.resolve(message);
      }
    } else {
      const existing = this.messages.find(predicate);
      if (existing) return Promise.resolve(existing);
    }

    return new Promise<ServerMessage>((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        label,
        consume,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          const received = this.messages.map((message) => message.type).join(", ") || "none";
          reject(new Error(`Timed out waiting for ${label}. Received: ${received}`));
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    });
  }

  /** Consume the next message of a given type (from a FIFO per-type queue). */
  next<T extends ServerMessage["type"]>(type: T, timeoutMs = 3_000): Promise<MessageOf<T>> {
    return this.awaitMessage((message) => message.type === type, type, true, timeoutMs) as Promise<
      MessageOf<T>
    >;
  }

  /** Wait for a matching message without consuming it. */
  waitFor(
    predicate: (message: ServerMessage) => boolean,
    label = "matching message",
    timeoutMs = 3_000,
  ): Promise<ServerMessage> {
    return this.awaitMessage(predicate, label, false, timeoutMs);
  }

  /** Wait for a matching message that has not already been consumed. */
  waitForNext(
    predicate: (message: ServerMessage) => boolean,
    label = "matching message",
    timeoutMs = 3_000,
  ): Promise<ServerMessage> {
    return this.awaitMessage(predicate, label, true, timeoutMs);
  }

  messagesOfType<T extends ServerMessage["type"]>(type: T): MessageOf<T>[] {
    return this.messages.filter((message): message is MessageOf<T> => message.type === type);
  }

  lastRoomState() {
    const states = this.messagesOfType("roomState");
    return states.length > 0 ? states[states.length - 1]?.room : null;
  }

  clear(): void {
    this.messages.length = 0;
    this.queue.length = 0;
  }

  send(message: ClientMessageInput): void {
    if (this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("Cannot send on a closed test client");
    }
    this.ws.send(JSON.stringify(message));
  }

  sendRaw(text: string | Buffer): void {
    if (this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("Cannot send on a closed test client");
    }
    this.ws.send(text);
  }

  waitForClose(timeoutMs = 3_000): Promise<{ code: number; reason: string }> {
    if (this.closeInfo) return Promise.resolve(this.closeInfo);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.closeWaiters.delete(onClose);
        reject(new Error("Timed out waiting for socket close"));
      }, timeoutMs);
      const onClose = () => {
        clearTimeout(timer);
        this.closeWaiters.delete(onClose);
        resolve(this.closeInfo ?? { code: 0, reason: "" });
      };
      this.closeWaiters.add(onClose);
    });
  }

  close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    const closed = this.waitForClose(2_000).catch(() => undefined);
    this.ws.close();
    return closed.then(() => undefined);
  }

  terminate(): void {
    this.ws.terminate();
  }
}

export interface GuestClient {
  client: TestClient;
  session: SessionMessage;
  userId: string;
}

export async function connectGuest(
  url: string,
  name: string,
  options: TestClientOptions = {},
): Promise<GuestClient> {
  const client = await TestClient.connect(url, options);
  client.send({ v: PROTOCOL_VERSION, type: "auth", name });
  const session = await client.next("session");
  return { client, session, userId: session.user.id };
}

export { PROTOCOL_VERSION };

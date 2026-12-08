import { describe, expect, it, vi } from "vitest";

import { PROTOCOL_VERSION } from "@algo-arena/shared";
import type { ServerMessage } from "@algo-arena/shared";
import { WebSocket } from "ws";

import { DEFAULT_SERVER_CONFIG } from "../src/config.js";
import { Connection } from "../src/connection.js";

const MESSAGE: ServerMessage = {
  v: PROTOCOL_VERSION,
  type: "error",
  code: "internal",
  message: "test",
};

interface FakeSocket {
  readyState: number;
  bufferedAmount: number;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
}

function makeConnection(bufferedAmount: number, maxBufferedBytes: number) {
  const socket: FakeSocket = {
    readyState: WebSocket.OPEN,
    bufferedAmount,
    send: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
  };
  const onSlowConsumer = vi.fn();
  const connection = new Connection(socket as unknown as WebSocket, {
    ip: "203.0.113.7",
    rateLimits: DEFAULT_SERVER_CONFIG.rateLimits,
    maxBufferedBytes,
    onSlowConsumer,
  });
  return { socket, connection, onSlowConsumer };
}

describe("Connection backpressure", () => {
  it("sends normally while the outbound buffer is below the ceiling", () => {
    const { socket, connection, onSlowConsumer } = makeConnection(1_024, 4_096);

    expect(connection.send(MESSAGE)).toBe(true);
    expect(socket.send).toHaveBeenCalledWith(JSON.stringify(MESSAGE));
    expect(onSlowConsumer).not.toHaveBeenCalled();
  });

  it("terminates a slow consumer instead of queueing more data", () => {
    const { socket, connection, onSlowConsumer } = makeConnection(4_096, 4_096);

    expect(connection.send(MESSAGE)).toBe(false);
    expect(socket.send).not.toHaveBeenCalled();
    expect(socket.terminate).toHaveBeenCalledTimes(1);
    expect(onSlowConsumer).toHaveBeenCalledTimes(1);

    // Later broadcasts must not keep trying a socket that is already being torn down.
    expect(connection.send(MESSAGE)).toBe(false);
    expect(socket.terminate).toHaveBeenCalledTimes(1);
  });

  it("disables the ceiling when maxBufferedBytes is zero", () => {
    const { socket, connection, onSlowConsumer } = makeConnection(10_000_000, 0);

    expect(connection.send(MESSAGE)).toBe(true);
    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(onSlowConsumer).not.toHaveBeenCalled();
  });

  it("never writes to a closed socket", () => {
    const { socket, connection } = makeConnection(0, 4_096);
    socket.readyState = WebSocket.CLOSED;

    expect(connection.send(MESSAGE)).toBe(false);
    expect(socket.send).not.toHaveBeenCalled();
  });
});

import { setConsoleFunction } from "three";

/**
 * three r183 deprecated THREE.Clock, but @react-three/fiber v8 still creates one for every <Canvas>,
 * so the warning came back each time the 3D view opened. Nothing in our code uses Clock, so drop
 * that one message and pass every other three.js log through as usual.
 * Remove this once @react-three/fiber uses THREE.Timer.
 */
const IGNORED = ["THREE.Clock: This module has been deprecated"];

type StackTraceLike = { isStackTrace: true; getError: (message: string) => Error };
const isStackTrace = (x: unknown): x is StackTraceLike =>
  typeof x === "object" && x !== null && (x as { isStackTrace?: unknown }).isStackTrace === true;

setConsoleFunction((type, message, ...params) => {
  if (IGNORED.some((m) => message.startsWith(m))) return;
  // Same output three gives without a console function: errors with a stack trace print as an Error.
  if (isStackTrace(params[0])) console[type](params[0].getError(message));
  else console[type](message, ...params);
});

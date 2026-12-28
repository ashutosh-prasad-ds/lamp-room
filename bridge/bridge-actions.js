// What other sites' assistants may use: the two checks, which read no board and store
// nothing. The board, its names and its book are never shared.
import { SHARED_ACTIONS } from "../js/shared-actions.js";

export function registerActions(actions) {
  for (const action of SHARED_ACTIONS) {
    actions.register({ ...action, availability: "bridge", callerOrigins: ["*"] });
  }
}

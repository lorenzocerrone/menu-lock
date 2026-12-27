import { keyCache } from "./access";
import { type Env, handle } from "./handle";

export { Household } from "./household";

const fetchKeys = keyCache();

export default {
	fetch: (request: Request, env: Env) => handle(request, env, fetchKeys, Date.now()),
};
